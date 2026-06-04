import { nanoid } from 'nanoid';
import {
  type AgentStatus,
  type GraphNode,
  type RunEvent,
  type RunRecord,
  type Workspace,
} from '../shared/orchestration';
import { getRun, getWorkspace, saveRun, saveWorkspace } from './db';

function event(runId: string, message: string, level: RunEvent['level'] = 'info', nodeId?: string): RunEvent {
  return {
    id: nanoid(),
    runId,
    timestamp: new Date().toISOString(),
    level,
    nodeId,
    message,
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

function graphLevels(workspace: Workspace): GraphNode[][] {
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
  const run: RunRecord = {
    id: `run-${nanoid(8)}`,
    workspaceId,
    goal,
    status: 'queued',
    startedAt: new Date().toISOString(),
    events: [event('pending', `Queued run: ${goal}`)],
  };
  run.events[0] = { ...run.events[0], runId: run.id };
  saveRun(run);

  void simulateRun(run.id);
  return run;
}

async function simulateRun(runId: string) {
  let run = saveRun({
    ...getRunOrThrow(runId),
    status: 'running',
    events: [...getRunOrThrow(runId).events, event(runId, 'Run manager acquired the graph and prepared agent levels.')],
  });
  let workspace = getWorkspace(run.workspaceId);
  workspace = saveWorkspace({
    ...workspace,
    nodes: workspace.nodes.map((node) => ({ ...node, data: { ...node.data, status: 'queued' } })),
  });

  for (const level of graphLevels(workspace)) {
    run = append(run, `Starting parallel level: ${level.map((node) => node.data.label).join(', ')}`);
    workspace = getWorkspace(run.workspaceId);
    for (const node of level) {
      workspace = setNodeStatus(workspace, node.id, 'running');
      const provider = workspace.providers.find((item) => item.id === node.data.modelProviderId);
      const limitations = [
        provider?.requiresApiKey ? `${provider.envKey} not configured` : undefined,
        node.data.requiresGpu ? 'GPU unavailable on this machine' : undefined,
      ].filter(Boolean);
      run = append(
        run,
        `${node.data.label} running with ${provider?.name ?? node.data.modelProviderId} / ${node.data.modelName}${
          limitations.length ? ` in dry-run mode (${limitations.join(', ')})` : ''
        }.`,
        limitations.length ? 'warning' : 'info',
        node.id,
      );
    }
    saveWorkspace(workspace);
    await wait(900);

    workspace = getWorkspace(run.workspaceId);
    for (const node of level) {
      workspace = setNodeStatus(workspace, node.id, 'complete');
      run = append(
        run,
        `${node.data.label} completed simulated work and published ${node.data.contextPolicy.toLowerCase()}`,
        'success',
        node.id,
      );
    }
    saveWorkspace(workspace);
    await wait(450);
  }

  workspace = getWorkspace(run.workspaceId);
  saveWorkspace({
    ...workspace,
    nodes: workspace.nodes.map((node) => ({ ...node, data: { ...node.data, status: 'idle' } })),
  });
  saveRun({
    ...run,
    status: 'complete',
    finishedAt: new Date().toISOString(),
    events: [...run.events, event(run.id, 'Run complete. Replace the dry-run adapter with LangGraph execution when credentials are ready.', 'success')],
  });
}

function append(run: RunRecord, message: string, level: RunEvent['level'] = 'info', nodeId?: string): RunRecord {
  return saveRun({ ...run, events: [...run.events, event(run.id, message, level, nodeId)] });
}

function getRunOrThrow(runId: string): RunRecord {
  const run = getRun(runId);
  if (!run) {
    throw new Error(`Run ${runId} not found`);
  }
  return run;
}

function wait(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
