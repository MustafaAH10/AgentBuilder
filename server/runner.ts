import { nanoid } from 'nanoid';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Annotation, END, MemorySaver, START, StateGraph } from '@langchain/langgraph';
import {
  type AgentStatus,
  type GraphNode,
  type MemoryWrite,
  type RunArtifact,
  type RunError,
  type RunEvent,
  type RunRecord,
  type Workspace,
} from '../shared/orchestration';
import { getRuntimeEnvironment } from './config';
import { getRun, getWorkspace, listMemoryEntries, saveRun, saveWorkspace } from './db';
import { captureAgentIntegrationContext, type CapturedIntegrationContext } from './mcpContext';
import { getAdapter, getDryRunAdapter, type ProviderRequest, type ProviderResult } from './providerAdapters';
import { runProviderToolLoop } from './providerToolLoop';

const cancelledRuns = new Set<string>();
const activeExecutions = new Map<string, string>();

const emptyIntegrationContext: CapturedIntegrationContext = {
  summaries: [],
  artifacts: [],
  limitations: [],
  toolResults: [],
};

const ExecutionState = Annotation.Root({
  runId: Annotation<string>(),
  completedNodeIds: Annotation<string[]>({
    reducer: (left, right) => [...left, ...right],
    default: () => [],
  }),
  levelIndex: Annotation<number>(),
});

type DynamicStateGraph = {
  addNode: (
    name: string,
    action: () => Promise<{ completedNodeIds: string[]; levelIndex: number }>,
  ) => DynamicStateGraph;
  addEdge: (from: string, to: string) => DynamicStateGraph;
  compile: (options: { checkpointer: MemorySaver }) => {
    invoke: (
      input: { runId: string; completedNodeIds: string[]; levelIndex: number },
      options: { configurable: { thread_id: string }; recursionLimit: number },
    ) => Promise<unknown>;
    getState: (options: { configurable: { thread_id: string } }) => Promise<{
      config?: { configurable?: { checkpoint_id?: unknown } };
    }>;
  };
};

type ExecutionLevel = {
  index: number;
  nodes: GraphNode[];
};

function event(
  runId: string,
  message: string,
  level: RunEvent['level'] = 'info',
  nodeId?: string,
  kind: RunEvent['kind'] = 'system',
  data?: Record<string, unknown>,
): RunEvent {
  return {
    id: nanoid(),
    runId,
    timestamp: new Date().toISOString(),
    level,
    kind,
    nodeId,
    message,
    data,
  };
}

function setNodeStatus(workspace: Workspace, nodeId: string, status: AgentStatus): Workspace {
  return {
    ...workspace,
    nodes: workspace.nodes.map((node) =>
      node.id === nodeId ? { ...node, data: { ...node.data, status } } : node,
    ),
  };
}

export function graphLevels(workspace: Workspace): GraphNode[][] {
  const indegree = new Map(workspace.nodes.map((node) => [node.id, 0]));
  const outgoing = new Map(workspace.nodes.map((node) => [node.id, [] as string[]]));

  for (const edge of workspace.edges) {
    indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
    outgoing.get(edge.source)?.push(edge.target);
  }

  const remaining = new Set(workspace.nodes.map((node) => node.id));
  const levels: GraphNode[][] = [];

  while (remaining.size > 0) {
    const ready = [...remaining].filter((id) => (indegree.get(id) ?? 0) === 0);
    const levelIds = ready.length > 0 ? ready : [remaining.values().next().value as string];
    levels.push(levelIds.map((id) => workspace.nodes.find((node) => node.id === id)).filter(Boolean) as GraphNode[]);

    for (const id of levelIds) {
      remaining.delete(id);
      for (const target of outgoing.get(id) ?? []) {
        indegree.set(target, Math.max(0, (indegree.get(target) ?? 0) - 1));
      }
    }
  }

  return levels;
}

export function startRun(workspaceId: string, goal: string): RunRecord {
  const env = getRuntimeEnvironment();
  const run: RunRecord = {
    id: `run-${nanoid(8)}`,
    workspaceId,
    goal,
    status: 'queued',
    executionMode: env.requestedExecutionMode,
    runtime: {
      engine: 'agentbuilder-langgraph-adapter-runner',
      requestedMode: env.requestedExecutionMode,
      checkpoints: 'memory-saver',
    },
    startedAt: new Date().toISOString(),
    events: [event('pending', `Queued run: ${goal}`)],
    artifacts: [],
    memoryWrites: [],
    errors: [],
  };
  run.events[0] = { ...run.events[0], runId: run.id };
  saveRun(run);

  cancelledRuns.delete(run.id);
  void executeRun(run.id, activateExecution(run.id));
  return run;
}

export function cancelRun(runId: string): RunRecord | undefined {
  const run = getRun(runId);
  if (!run || ['complete', 'failed', 'cancelled'].includes(run.status)) {
    return run;
  }
  cancelledRuns.add(runId);
  return saveRun({
    ...run,
    status: 'cancelled',
    finishedAt: new Date().toISOString(),
    events: [...run.events, event(runId, 'Cancellation requested. Active agents will stop at the next checkpoint.', 'warning')],
  });
}

export function resumeRun(runId: string): RunRecord | undefined {
  const run = getRun(runId);
  if (!run || run.status === 'complete' || run.status === 'running' || run.status === 'queued') {
    return run;
  }

  const resumed = saveRun({
    ...run,
    status: 'queued',
    finishedAt: undefined,
    events: [
      ...run.events,
      event(runId, 'Resume requested. LangGraph will continue from the next incomplete execution level.', 'info', undefined, 'system', {
        completedNodeIds: run.runtime?.completedNodeIds ?? [],
        levelIndex: run.runtime?.levelIndex ?? 0,
      }),
    ],
  });
  cancelledRuns.delete(runId);
  void executeRun(runId, activateExecution(runId));
  return resumed;
}

async function executeRun(runId: string, executionId: string) {
  try {
    if (!isActiveExecution(runId, executionId)) {
      return;
    }
    let run = saveRun({
      ...getRunOrThrow(runId),
      status: 'running',
      events: [
        ...getRunOrThrow(runId).events,
        event(runId, 'LangGraph run manager acquired the graph and prepared execution levels.', 'info', undefined, 'system', {
          langGraph: await detectLangGraph(),
        }),
      ],
    });
    let workspace = getWorkspace(run.workspaceId);
    workspace = saveWorkspace({
      ...workspace,
      nodes: workspace.nodes.map((node) => ({ ...node, data: { ...node.data, status: 'queued' } })),
    });

    const completedNodeIds = new Set(run.runtime?.completedNodeIds ?? []);
    const levels = graphLevels(workspace)
      .map((nodes, index) => ({ index, nodes }))
      .filter((level) => level.nodes.some((node) => !completedNodeIds.has(node.id)));
    await executeLangGraphLevels(runId, levels, executionId);

    if (!isActiveExecution(runId, executionId)) {
      return;
    }
    run = getRunOrThrow(runId);
    workspace = getWorkspace(run.workspaceId);
    saveWorkspace({
      ...workspace,
      nodes: workspace.nodes.map((node) => ({ ...node, data: { ...node.data, status: 'idle' } })),
    });
    saveRun({
      ...run,
      executionMode: run.artifacts.some((artifact) => artifact.metadata?.mode === 'real') ? 'real' : 'dry-run',
      status: 'complete',
      finishedAt: new Date().toISOString(),
      events: [
        ...run.events,
        event(run.id, 'Run complete. Outputs, artifacts, memory writes, and errors are persisted for inspection.', 'success'),
      ],
    });
    activeExecutions.delete(runId);
  } catch (error) {
    if (isActiveExecution(runId, executionId)) {
      failRun(runId, error as Error);
      activeExecutions.delete(runId);
    }
  }
}

async function executeLangGraphLevels(runId: string, levels: ExecutionLevel[], executionId: string) {
  if (!isActiveExecution(runId, executionId)) {
    return;
  }
  if (cancelledRuns.has(runId)) {
    finishCancelled(runId);
    return;
  }

  if (levels.length === 0) {
    const run = append(getRunOrThrow(runId), 'No incomplete graph levels remain; resume resolved without additional provider work.', 'success');
    saveRun({
      ...run,
      runtime: {
        engine: run.runtime?.engine ?? 'langgraph-stategraph',
        requestedMode: run.runtime?.requestedMode ?? getRuntimeEnvironment().requestedExecutionMode,
        fallbackReason: run.runtime?.fallbackReason,
        checkpoints: run.runtime?.checkpoints,
        lastCheckpoint: run.runtime?.lastCheckpoint,
        completedNodeIds: run.runtime?.completedNodeIds,
        levelIndex: run.runtime?.levelIndex,
      },
    });
    return;
  }

  let graph = new StateGraph(ExecutionState) as unknown as DynamicStateGraph;
  for (const level of levels) {
    const nodeName = `level-${level.index}`;
    graph = graph.addNode(nodeName, async () => {
      await executeLevel(runId, level.nodes, level.index, executionId);
      return { completedNodeIds: level.nodes.map((node) => node.id), levelIndex: level.index + 1 };
    });
  }

  for (let sequenceIndex = 0; sequenceIndex < levels.length; sequenceIndex += 1) {
    const current = `level-${levels[sequenceIndex].index}`;
    const next = sequenceIndex === levels.length - 1 ? END : `level-${levels[sequenceIndex + 1].index}`;
    graph = sequenceIndex === 0 ? graph.addEdge(START, current) : graph;
    graph = graph.addEdge(current, next);
  }

  const checkpointer = new MemorySaver();
  const compiled = graph.compile({ checkpointer });
  await compiled.invoke(
    { runId, completedNodeIds: [], levelIndex: 0 },
    { configurable: { thread_id: runId }, recursionLimit: Math.max(25, levels.length + 5) },
  );

  if (!isActiveExecution(runId, executionId)) {
    return;
  }
  const snapshot = await compiled.getState({ configurable: { thread_id: runId } });
  const run = getRunOrThrow(runId);
  saveRun({
    ...run,
    runtime: {
      engine: 'langgraph-stategraph',
      requestedMode: run.runtime?.requestedMode ?? getRuntimeEnvironment().requestedExecutionMode,
      fallbackReason: run.runtime?.fallbackReason,
      checkpoints: 'memory-saver',
      lastCheckpoint:
        typeof snapshot.config?.configurable?.checkpoint_id === 'string'
          ? snapshot.config.configurable.checkpoint_id
          : undefined,
      completedNodeIds: Array.from(
        new Set([...(run.runtime?.completedNodeIds ?? []), ...levels.flatMap((level) => level.nodes.map((node) => node.id))]),
      ),
      levelIndex: levels.at(-1) ? levels.at(-1)!.index + 1 : run.runtime?.levelIndex,
    },
  });
}

async function executeLevel(runId: string, level: GraphNode[], levelIndex: number, executionId: string) {
  if (!isActiveExecution(runId, executionId)) {
    return;
  }
  if (cancelledRuns.has(runId)) {
    finishCancelled(runId);
    return;
  }

  let run = append(getRunOrThrow(runId), `Starting LangGraph level ${levelIndex + 1}: ${level.map((node) => node.data.label).join(', ')}`, 'info', undefined, 'system', {
    nodes: level.map((node) => node.id),
    levelIndex,
  });
  let workspace = getWorkspace(run.workspaceId);
  for (const node of level) {
    workspace = setNodeStatus(workspace, node.id, 'running');
    const provider = workspace.providers.find((item) => item.id === node.data.modelProviderId);
    const executionContext = buildAgentExecutionContext(workspace, node);
    run = append(
      run,
      `${node.data.label} running with ${provider?.name ?? node.data.modelProviderId} / ${node.data.modelName}.`,
      'info',
      node.id,
      'agent-status',
      {
        providerId: provider?.id,
        model: node.data.modelName,
        levelIndex,
        memorySummaries: executionContext.memorySummaries,
        integrationSummaries: executionContext.integrationSummaries,
      },
    );
    run = append(
      run,
      `${node.data.label} can use ${executionContext.memoryStoreIds.length} local memor${executionContext.memoryStoreIds.length === 1 ? 'y' : 'ies'} and ${executionContext.enabledIntegrationCount} enabled integration${executionContext.enabledIntegrationCount === 1 ? '' : 's'}.`,
      'info',
      node.id,
      'handoff',
      {
        levelIndex,
        memoryStoreIds: executionContext.memoryStoreIds,
        recalledMemoryWriteIds: executionContext.recalledMemoryWriteIds,
        enabledIntegrations: executionContext.enabledIntegrationIds,
        disabledIntegrations: executionContext.disabledIntegrationIds,
      },
    );
    const plannedSubAgents = planSubAgents(node);
    if (plannedSubAgents.length) {
      run = append(
        run,
        `${node.data.label} planned ${plannedSubAgents.length} temporary sub-agent${plannedSubAgents.length === 1 ? '' : 's'} for separable work.`,
        'info',
        node.id,
        'handoff',
        {
          levelIndex,
          subAgentPolicy: node.data.subAgentPolicy,
          spawnedSubAgents: plannedSubAgents,
        },
      );
    }
  }
  saveWorkspace(workspace);

  const results = await Promise.all(level.map((node) => runNode(runId, workspace, node)));
  if (!isActiveExecution(runId, executionId)) {
    return;
  }
  workspace = getWorkspace(run.workspaceId);
  for (const { node, result } of results) {
    if (!isActiveExecution(runId, executionId)) {
      return;
    }
    if (cancelledRuns.has(runId)) {
      finishCancelled(runId);
      return;
    }
    run = getRunOrThrow(runId);
    workspace = setNodeStatus(workspace, node.id, 'complete');
    const artifact = writeModelArtifact(runId, node.id, node.data.label, result);
    const toolArtifacts = result.artifacts ?? [];
    const memoryWrite = createMemoryWrite(runId, node, result, { artifactIds: [artifact.id, ...toolArtifacts.map((item) => item.id)] });
    run = append(
      run,
      `${node.data.label} completed ${result.mode === 'real' ? 'real provider' : 'dry-run'} work and published ${node.data.contextPolicy.toLowerCase()}`,
      'success',
      node.id,
      'model-output',
      { mode: result.mode, limitations: result.limitations, artifactId: artifact.id, toolResults: result.toolResults ?? [], levelIndex },
      {
        artifacts: [...run.artifacts, ...toolArtifacts, artifact],
        memoryWrites: [...run.memoryWrites, memoryWrite],
      },
    );
    if (result.limitations.length) {
      run = append(
        run,
        `${node.data.label} limitations: ${result.limitations.join('; ')}`,
        'warning',
        node.id,
        'provider',
        { limitations: result.limitations, levelIndex },
      );
    }
    const plannedSubAgents = planSubAgents(node);
    if (plannedSubAgents.length) {
      run = await executeSubAgents(run.id, workspace, node, plannedSubAgents, levelIndex);
    }
  }
  saveWorkspace(workspace);
  run = getRunOrThrow(runId);
  saveRun({
    ...run,
    runtime: {
      engine: run.runtime?.engine ?? 'langgraph-stategraph',
      requestedMode: run.runtime?.requestedMode ?? getRuntimeEnvironment().requestedExecutionMode,
      fallbackReason: run.runtime?.fallbackReason,
      checkpoints: run.runtime?.checkpoints ?? 'memory-saver',
      lastCheckpoint: run.runtime?.lastCheckpoint,
      completedNodeIds: Array.from(new Set([...(run.runtime?.completedNodeIds ?? []), ...level.map((node) => node.id)])),
      levelIndex: levelIndex + 1,
    },
  });
}

function activateExecution(runId: string) {
  const executionId = nanoid();
  activeExecutions.set(runId, executionId);
  return executionId;
}

function isActiveExecution(runId: string, executionId: string) {
  return activeExecutions.get(runId) === executionId;
}

async function runNode(runId: string, workspace: Workspace, node: GraphNode): Promise<{ node: GraphNode; result: ProviderResult }> {
  const capturedContext = await captureAgentIntegrationContext(runId, node);
  if (capturedContext.artifacts.length || capturedContext.limitations.length) {
    const run = getRunOrThrow(runId);
    append(
      run,
      `${node.data.label} ran ${capturedContext.toolResults.length} integration tool${capturedContext.toolResults.length === 1 ? '' : 's'} and captured ${capturedContext.artifacts.length} context artifact${capturedContext.artifacts.length === 1 ? '' : 's'} before model execution.`,
      capturedContext.limitations.length ? 'warning' : 'info',
      node.id,
      'artifact',
      {
        artifactIds: capturedContext.artifacts.map((artifact) => artifact.id),
        toolResults: capturedContext.toolResults,
        limitations: capturedContext.limitations,
      },
      { artifacts: [...run.artifacts, ...capturedContext.artifacts] },
    );
  }
  return {
    node,
    result: await invokeAgent(
      runId,
      workspace,
      node,
      node.data,
      [...upstreamSummaries(workspace, node.id), ...capturedContext.summaries],
      capturedContext,
    ),
  };
}

export function buildAgentExecutionContext(
  workspace: Workspace,
  node: GraphNode,
  memoryWrites: MemoryWrite[] = listMemoryEntries(workspace.id, 80),
  capturedContext: CapturedIntegrationContext = emptyIntegrationContext,
) {
  const memoryStores = workspace.memoryStores.filter((memory) => node.data.memoryAccess.includes(memory.id));
  const enabledIntegrations = node.data.mcpConnections.filter((connection) => connection.enabled);
  const disabledIntegrations = node.data.mcpConnections.filter((connection) => !connection.enabled);
  const readableStoreIds = new Set(memoryStores.filter((memory) => memory.permissions.includes('read')).map((memory) => memory.id));
  const recentMemoryWrites = memoryWrites
    .filter((write) => readableStoreIds.has(write.storeId))
    .slice(0, 8);

  return {
    memoryStoreIds: memoryStores.map((memory) => memory.id),
    recalledMemoryWriteIds: recentMemoryWrites.map((write) => write.id),
    enabledIntegrationIds: enabledIntegrations.map((connection) => connection.id),
    disabledIntegrationIds: disabledIntegrations.map((connection) => connection.id),
    enabledIntegrationCount: enabledIntegrations.length,
    memorySummaries: [
      ...memoryStores.map((memory) =>
        `${memory.name}: ${memory.kind} ${memory.scope} memory; permissions ${memory.permissions.join(', ')}; retention ${memory.retention}. ${memory.description}`,
      ),
      ...recentMemoryWrites.map((write) => {
        const store = memoryStores.find((memory) => memory.id === write.storeId);
        return `Recall from ${store?.name ?? write.storeId}: ${write.summary}`;
      }),
    ],
    integrationSummaries: [
      ...enabledIntegrations.map((connection) =>
        `${connection.name}: ${connection.category} ${connection.kind} integration; permissions ${connection.permissions.join(', ')}. ${connection.description}`,
      ),
      ...capturedContext.summaries,
      ...capturedContext.toolResults.map((result) =>
        `Integration tool ${result.toolName} ${result.status}: ${result.summary}${result.artifactIds.length ? ` Artifacts: ${result.artifactIds.join(', ')}` : ''}`,
      ),
      ...capturedContext.limitations.map((limitation) => `Limitation: ${limitation}`),
    ],
  };
}

async function invokeAgent(
  runId: string,
  workspace: Workspace,
  node: GraphNode,
  agent: GraphNode['data'],
  upstream: string[],
  capturedContext: CapturedIntegrationContext = emptyIntegrationContext,
): Promise<ProviderResult> {
  const provider = workspace.providers.find((item) => item.id === node.data.modelProviderId);
  const requestedMode = getRuntimeEnvironment().requestedExecutionMode;
  const request: ProviderRequest = {
    goal: getRunOrThrow(runId).goal,
    agent,
    provider,
    upstreamSummaries: upstream,
    ...buildAgentExecutionContext(workspace, node, undefined, capturedContext),
  };
  const adapter = requestedMode === 'real' ? getAdapter(provider?.id) : getDryRunAdapter();
  const readiness = await adapter.canRun(request);
  if (!readiness.ok) {
    const fallback = await getDryRunAdapter().invoke(request);
    return {
      ...fallback,
      limitations: [readiness.reason, ...fallback.limitations],
    };
  }

  try {
    return await runProviderToolLoop({
      runId,
      nodeId: node.id,
      agent,
      request,
      mcpConnections: node.data.mcpConnections.filter((connection) => connection.enabled),
      invoke: (nextRequest) => adapter.invoke(nextRequest),
    });
  } catch (error) {
    const fallback = await getDryRunAdapter().invoke(request);
    return {
      ...fallback,
      limitations: [`Provider call failed: ${(error as Error).message}`, ...fallback.limitations],
    };
  }
}

async function executeSubAgents(
  runId: string,
  workspace: Workspace,
  parent: GraphNode,
  plannedSubAgents: ReturnType<typeof planSubAgents>,
  levelIndex: number,
) {
  let run = getRunOrThrow(runId);
  const completedSubAgents = await Promise.all(plannedSubAgents.map(async (subAgent) => {
    const childAgent: GraphNode['data'] = {
      ...parent.data,
      label: `${parent.data.label} / ${subAgent.label}`,
      role: 'Temporary helper',
      purpose: subAgent.purpose,
      goal: subAgent.purpose,
      lifecycle: 'ephemeral',
      parallelism: 1,
      subAgentPolicy: {
        enabled: false,
        strategy: 'off',
        maxSubAgents: 0,
        spawnWhen: 'Temporary helpers do not spawn nested helpers.',
        inheritMemory: parent.data.subAgentPolicy.inheritMemory,
      },
    };
    const result = await invokeAgent(
      runId,
      workspace,
      parent,
      childAgent,
      [
        `${parent.data.label} delegated temporary helper task: ${subAgent.label}.`,
        ...upstreamSummaries(workspace, parent.id),
      ],
    );
    const artifact = writeModelArtifact(runId, parent.id, `${parent.data.label} ${subAgent.label}`, result, {
      subAgentId: subAgent.id,
      subAgentLabel: subAgent.label,
      surface: 'text',
    });
    const memoryWrite = createMemoryWrite(runId, parent, result, {
      artifactIds: [artifact.id],
      subAgentId: subAgent.id,
      subAgentLabel: subAgent.label,
    });
    return {
      ...subAgent,
      status: 'complete' as const,
      artifact,
      memoryWrite,
      limitations: result.limitations,
    };
  }));

  run = getRunOrThrow(runId);
  const artifacts = completedSubAgents.map((subAgent) => subAgent.artifact);
  const memoryWrites = completedSubAgents.map((subAgent) => subAgent.memoryWrite);
  return append(
    run,
    `${parent.data.label} completed ${completedSubAgents.length} temporary helper task${completedSubAgents.length === 1 ? '' : 's'}.`,
    'success',
    parent.id,
    'handoff',
    {
      levelIndex,
      spawnedSubAgents: completedSubAgents.map((subAgent) => ({
        id: subAgent.id,
        label: subAgent.label,
        purpose: subAgent.purpose,
        status: subAgent.status,
        artifactIds: [subAgent.artifact.id],
        memoryWriteIds: [subAgent.memoryWrite.id],
        limitations: subAgent.limitations,
      })),
    },
    {
      artifacts: [...run.artifacts, ...artifacts],
      memoryWrites: [...run.memoryWrites, ...memoryWrites],
    },
  );
}

function upstreamSummaries(workspace: Workspace, nodeId: string): string[] {
  const sourceIds = workspace.edges.filter((edge) => edge.target === nodeId).map((edge) => edge.source);
  return sourceIds
    .map((sourceId) => workspace.nodes.find((node) => node.id === sourceId))
    .filter(Boolean)
    .map((node) => `${node?.data.label}: ${node?.data.contextPolicy}`);
}

function planSubAgents(node: GraphNode) {
  const policy = node.data.subAgentPolicy;
  if (!policy.enabled || policy.maxSubAgents < 1) {
    return [];
  }
  const labelsByStrategy: Record<typeof policy.strategy, string[]> = {
    off: [],
    auto: ['Context mapper', 'Risk checker', 'Acceptance checker', 'Handoff packager'],
    research: ['Source finder', 'Evidence extractor', 'Contradiction checker', 'Citation packager'],
    build: ['Implementation helper', 'Test helper', 'Artifact packager', 'Limitations checker'],
    review: ['Correctness reviewer', 'Safety reviewer', 'Completeness reviewer', 'Regression reviewer'],
  };
  return labelsByStrategy[policy.strategy].slice(0, policy.maxSubAgents).map((label, index) => ({
    id: `${node.id}-sub-${index + 1}`,
    label,
    purpose: policy.spawnWhen,
    status: 'planned' as const,
  }));
}

function writeModelArtifact(
  runId: string,
  nodeId: string,
  label: string,
  result: ProviderResult,
  metadata: Record<string, unknown> = {},
): RunArtifact {
  const createdAt = new Date().toISOString();
  const dir = join(process.cwd(), 'data', 'artifacts', runId);
  mkdirSync(dir, { recursive: true });
  const fileSuffix = typeof metadata.subAgentId === 'string' ? metadata.subAgentId : `model-${nanoid(6)}`;
  const fileName = `${nodeId}-${fileSuffix}-output.md`;
  const path = join(dir, fileName);
  writeFileSync(path, result.text, 'utf8');
  return {
    id: `artifact-${nanoid(8)}`,
    runId,
    nodeId,
    kind: 'model-output',
    name: `${label} model output`,
    path,
    mimeType: 'text/markdown',
    summary: result.text.slice(0, 240),
    createdAt,
    metadata: { ...result.metadata, ...metadata, mode: result.mode, limitations: result.limitations },
  };
}

function createMemoryWrite(
  runId: string,
  node: GraphNode,
  result: ProviderResult,
  options: Record<string, unknown> & { artifactIds?: string[]; sourceEventIds?: string[] } = {},
): MemoryWrite {
  const { artifactIds = [], sourceEventIds = [], ...metadata } = options;
  return {
    id: `memory-${nanoid(8)}`,
    runId,
    nodeId: node.id,
    storeId: node.data.memoryAccess[0] ?? 'scratchpad',
    key: `${node.id}:${Date.now()}`,
    summary: result.text.slice(0, 240),
    content: result.text,
    artifactIds,
    sourceEventIds,
    createdAt: new Date().toISOString(),
    metadata: {
      mode: result.mode,
      providerId: node.data.modelProviderId,
      model: node.data.modelName,
      characterCount: result.text.length,
      ...metadata,
    },
  };
}

function append(
  run: RunRecord,
  message: string,
  level: RunEvent['level'] = 'info',
  nodeId?: string,
  kind: RunEvent['kind'] = 'system',
  data?: Record<string, unknown>,
  patch?: Partial<Pick<RunRecord, 'artifacts' | 'memoryWrites' | 'errors'>>,
): RunRecord {
  return saveRun({ ...run, ...patch, events: [...run.events, event(run.id, message, level, nodeId, kind, data)] });
}

function finishCancelled(runId: string) {
  const run = getRunOrThrow(runId);
  const workspace = getWorkspace(run.workspaceId);
  saveWorkspace({
    ...workspace,
    nodes: workspace.nodes.map((node) => ({ ...node, data: { ...node.data, status: 'idle' } })),
  });
  cancelledRuns.delete(runId);
  return saveRun({
    ...run,
    status: 'cancelled',
    finishedAt: new Date().toISOString(),
    events: [...run.events, event(run.id, 'Run cancelled and agent statuses reset.', 'warning')],
  });
}

function failRun(runId: string, error: Error) {
  const run = getRun(runId);
  if (!run || ['complete', 'failed', 'cancelled'].includes(run.status)) {
    return run;
  }
  const runError: RunError = {
    id: `error-${nanoid(8)}`,
    runId,
    message: error.message,
    createdAt: new Date().toISOString(),
    recoverable: false,
    metadata: { stack: error.stack },
  };
  const workspace = getWorkspace(run.workspaceId);
  saveWorkspace({
    ...workspace,
    nodes: workspace.nodes.map((node) => ({ ...node, data: { ...node.data, status: 'idle' } })),
  });
  return saveRun({
    ...run,
    status: 'failed',
    finishedAt: new Date().toISOString(),
    errors: [...run.errors, runError],
    events: [...run.events, event(run.id, `Run failed: ${error.message}`, 'error', undefined, 'system', { errorId: runError.id })],
  });
}

function getRunOrThrow(runId: string): RunRecord {
  const run = getRun(runId);
  if (!run) {
    throw new Error(`Run ${runId} not found`);
  }
  return run;
}

async function detectLangGraph() {
  try {
    const module = await import('@langchain/langgraph');
    return {
      available: true,
      exports: Object.keys(module).filter((name) => ['StateGraph', 'START', 'END', 'Annotation'].includes(name)),
    };
  } catch (error) {
    return { available: false, reason: (error as Error).message };
  }
}
