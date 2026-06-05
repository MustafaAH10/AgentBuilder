import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  applyWorkflowPresetToWorkspace,
  applyGuidedCanvasActionToWorkspace,
  applyMcpConnectionTemplateToWorkspace,
  applyMemoryStoreAccessToWorkspace,
  agentBlueprints,
  agentToolCatalog,
  createAgentFromBlueprint,
  createMcpConnectionFromTemplate,
  createSeedWorkspace,
  createWorkflowPresetGraph,
  defaultApprovedToolsForAgent,
  defaultProviders,
  getAgentActivitySnapshot,
  getAgentJobCard,
  getAgentJobCards,
  getAgentMcpRecommendations,
  getAgentWorkflowDirectory,
  getAgentWorkflowLens,
  getCanvasVisibilityLens,
  getConnectionHandoffCard,
  getConnectionHandoffCards,
  getGuidedCanvasActions,
  getModelCatalogOptions,
  getPlainWorkflowBrief,
  getRunOutputBundle,
  getSimpleWorkflowTimeline,
  getWorkflowPipelineGuide,
  getWorkflowPipelineGuides,
  getWorkspaceGuidance,
  getWorkspaceIntegrationDirectory,
  getWorkspaceMemoryDirectory,
  getWorkspaceMemoryRouting,
  getWorkspaceModelDirectory,
  getWorkspaceStorageDirectory,
  getWorkspaceTimelineDirectory,
  getWorkspaceVisibilityMap,
  getWorkspaceWorkflowMap,
  mcpConnectionSchema,
  mcpConnectionTemplates,
  memoryWriteSchema,
  removeMcpConnectionFromWorkspace,
  updateAgentInWorkspace,
  runRecordSchema,
  updateMcpConnectionInWorkspace,
  updateWorkspaceObjective,
  workspaceSchema,
  workflowTemplates,
} from '../shared/orchestration';
import { readRunArtifact } from '../server/artifacts';
import { createCodeSandboxArtifacts } from '../server/codeSandbox';
import { getRuntimeEnvironment, getSecretStatus, getSetupStatus, invalidateSetupStatusCache, isEditableSecretKey, saveRuntimeSettings, saveSecret } from '../server/config';
import { applyWorkflowSnapshot, createWorkflowSnapshot, getRun, getWorkflowSnapshot, listWorkflowSnapshots, saveRun } from '../server/db';
import { createImageCanvasArtifact } from '../server/imageCanvas';
import { listServiceStates } from '../server/localServices';
import { captureAgentIntegrationContext } from '../server/mcpContext';
import { getMcpConnectionStatuses } from '../server/mcpStatus';
import { getAdapter, getDryRunAdapter, type ProviderRequest, type ProviderResult } from '../server/providerAdapters';
import { runProviderToolLoop } from '../server/providerToolLoop';
import { buildAgentExecutionContext, graphLevels } from '../server/runner';
import { executeAgentToolRequests, extractAgentToolRequests } from '../server/toolLoop';
import { getWorkbenchSetupGuide } from '../server/workbenchSetupGuide';
import { getWorkbenchSummary } from '../server/workbenchSummary';
import { getWorkspaceDiagnostics } from '../server/workspaceDiagnostics';
import { getWorkspaceQuickstart } from '../server/workspaceQuickstart';
import { getWorkspaceWorkflowGuide } from '../server/workflowGuide';

test('graphLevels groups ready agents while preserving downstream dependencies', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const levels = graphLevels(workspace).map((level) => level.map((node) => node.id).sort());

  assert.deepEqual(levels, [
    ['agent-planner'],
    ['agent-builder', 'agent-research'],
    ['agent-review'],
  ]);
});

test('seed workspace prefers vLLM for the local builder and keeps MCP metadata inspectable', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const builder = workspace.nodes.find((node) => node.id === 'agent-builder');
  assert.ok(builder);

  assert.ok(workspace.providers.some((provider) => provider.id === 'vllm'));
  assert.equal(builder.data.modelProviderId, 'vllm');
  assert.equal(builder.data.modelMode, 'local-open-source');
  assert.ok(Array.isArray(builder.data.mcpConnections));
});

test('seed workspace is GUI-first and exposes selectable vLLM models', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const vllm = workspace.providers.find((provider) => provider.id === 'vllm');

  assert.ok(vllm);
  assert.ok(vllm.models.includes('Qwen/Qwen2.5-7B-Instruct'));
  assert.ok(workspace.guidedSuggestions.every((suggestion) => !suggestion.trim().startsWith('/')));
  assert.doesNotMatch(workspace.description, /command-driven/i);
});

test('default local runtime guidance is vLLM-only for local GPU execution', () => {
  const vllmIndex = defaultProviders.findIndex((provider) => provider.id === 'vllm');

  assert.ok(vllmIndex >= 0);
  assert.match(defaultProviders[vllmIndex]?.description ?? '', /GPU-backed/i);
  assert.equal(defaultProviders.some((provider) => provider.id === 'ollama'), false);

  for (const template of workflowTemplates) {
    const graph = createWorkflowPresetGraph(template.id);
    assert.ok(graph.nodes.some((node) => node.data.modelProviderId === 'vllm'));
  }
});

test('model catalog presents simple Qwen-first choices over raw provider plumbing', () => {
  const catalog = getModelCatalogOptions(defaultProviders);
  const localQwen = catalog.find((option) => option.label === 'Local Qwen Instruct');
  const qwenCoder = catalog.find((option) => option.label === 'Local Qwen Coder');
  const openai = catalog.find((option) => option.providerId === 'openai');

  assert.ok(localQwen);
  assert.equal(localQwen.providerId, 'vllm');
  assert.equal(localQwen.kind, 'local-gpu');
  assert.equal(localQwen.badge, 'Local GPU');
  assert.ok(localQwen.bestFor.some((item) => /local agents|private GPU/.test(item)));
  assert.ok(localQwen.limitations.some((item) => /served by vLLM/.test(item)));

  assert.ok(qwenCoder);
  assert.equal(qwenCoder.providerId, 'vllm');
  assert.ok(qwenCoder.bestFor.some((item) => /code changes|builder/.test(item)));

  assert.ok(openai);
  assert.equal(openai.kind, 'hosted-api');
  assert.equal(openai.requiresApiKey, true);
  assert.equal(openai.setup, 'needs-key');
  assert.equal(catalog.some((option) => (option.kind as string) === 'fallback-local'), false);
});

test('model directory exposes local Qwen and API choices without fallback runtime clutter', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const directory = getWorkspaceModelDirectory(workspace);

  assert.ok(directory.rows.some((row) => row.label === 'Local Qwen Instruct'));
  assert.ok(directory.rows.some((row) => /OpenAI/.test(row.label)));
  assert.ok(directory.counts.localGpu >= 1);
  assert.ok(directory.counts.apiBacked >= 1);
  assert.match(directory.summary, /Local Qwen/);
});

test('agent blueprints create sensible GUI starters with vLLM builder and optional MCP', () => {
  assert.deepEqual(agentBlueprints.map((blueprint) => blueprint.id), ['planner', 'builder', 'reviewer', 'researcher']);

  const builder = createAgentFromBlueprint('builder', 'agent-custom-builder', { x: 10, y: 20 });
  assert.equal(builder.data.label, 'Builder');
  assert.equal(builder.data.modelProviderId, 'vllm');
  assert.equal(builder.data.modelMode, 'local-open-source');
  assert.ok(builder.data.memoryAccess.includes('workspace-sqlite'));
  assert.ok(builder.data.memoryAccess.includes('scratchpad'));
  assert.ok(builder.data.mcpConnections.some((connection) => connection.name === 'Project Files' && connection.enabled === false));
  assert.equal(builder.data.subAgentPolicy.enabled, true);
  assert.equal(builder.data.subAgentPolicy.strategy, 'build');

  const reviewer = createAgentFromBlueprint('reviewer', 'agent-custom-reviewer', { x: 30, y: 40 });
  assert.equal(reviewer.data.label, 'Reviewer');
  assert.equal(reviewer.data.lifecycle, 'on-demand');
  assert.equal(reviewer.data.parallelism, 1);
  assert.equal(reviewer.data.subAgentPolicy.enabled, false);
  workspaceSchema.parse({
    ...createSeedWorkspace('2026-06-04T00:00:00.000Z'),
    nodes: [builder, reviewer],
  });
});

test('workspace schema supports GUI-editable provider models and memory stores', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const next = workspaceSchema.parse({
    ...workspace,
    providers: workspace.providers.map((provider) =>
      provider.id === 'vllm'
        ? { ...provider, baseUrl: 'http://127.0.0.1:8000/v1', models: ['Qwen/Qwen2.5-7B-Instruct', 'custom/local-model'] }
        : provider,
    ),
    memoryStores: [
      ...workspace.memoryStores,
      {
        id: 'memory-custom',
        name: 'Customer Notes',
        kind: 'sqlite',
        scope: 'project',
        description: 'Editable memory store created from the GUI.',
        permissions: ['read', 'write', 'summarize'],
        retention: 'Project scoped',
      },
    ],
  });

  assert.ok(next.providers.find((provider) => provider.id === 'vllm')?.models.includes('custom/local-model'));
  assert.ok(next.memoryStores.some((memory) => memory.id === 'memory-custom'));
});

test('workspace schema migrates legacy command suggestions into guided suggestions', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const legacy = {
    ...workspace,
    commandSuggestions: ['Use the GUI goal editor.', 'Connect agents with visible handoffs.'],
  };
  delete (legacy as Partial<typeof legacy>).guidedSuggestions;
  const parsed = workspaceSchema.parse(legacy);

  assert.deepEqual(parsed.guidedSuggestions, ['Use the GUI goal editor.', 'Connect agents with visible handoffs.']);
  assert.equal('commandSuggestions' in parsed, false);
});

test('agent tool approvals are explicit, role-aware, and backward compatible', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const builder = workspace.nodes.find((node) => node.id === 'agent-builder');
  const planner = workspace.nodes.find((node) => node.id === 'agent-planner');
  assert.ok(builder);
  assert.ok(planner);

  assert.ok(agentToolCatalog.some((tool) => tool.id === 'code.run' && tool.advanced));
  assert.ok(builder.data.approvedTools.includes('code.run'));
  assert.ok(builder.data.approvedTools.includes('output.canvas'));
  assert.ok(planner.data.approvedTools.includes('memory.recall'));
  assert.equal(planner.data.approvedTools.includes('code.run'), false);
  assert.deepEqual(defaultApprovedToolsForAgent('Reviewer', ['diff-reader'], ['remote-http']).sort(), ['mcp.call', 'memory.recall', 'output.note'].sort());

  const parsed = workspaceSchema.parse({
    ...workspace,
    nodes: [
      {
        ...planner,
        data: {
          ...planner.data,
          approvedTools: undefined,
        },
      },
    ],
  });
  assert.deepEqual(parsed.nodes[0]?.data.approvedTools, ['memory.recall', 'output.note']);
});

test('local memory stores are visible and attachable from the agent workflow map', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const map = getWorkspaceVisibilityMap(workspace);
  const routing = getWorkspaceMemoryRouting(workspace);

  assert.ok(workspace.memoryStores.every((memory) => memory.kind === 'sqlite' || memory.kind === 'vector' || memory.kind === 'ephemeral'));
  assert.ok(map.memoryStores.some((memory) => memory.id === 'workspace-sqlite' && memory.agentLabels.length >= 2));
  assert.ok(map.agents.every((agent) => Array.isArray(agent.memoryStoreIds)));
  assert.ok(map.agents.some((agent) => agent.memoryStoreIds.includes('workspace-sqlite')));
  assert.match(routing.summary, /local memory store/);
  assert.ok(routing.stores.some((memory) => memory.id === 'workspace-sqlite' && memory.readerLabels.includes('Builder') && memory.writerLabels.includes('Builder')));
  assert.equal(routing.counts.stores, workspace.memoryStores.length);
});

test('memory directory summarizes store locations, readers, writers, and saved writes', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const directory = getWorkspaceMemoryDirectory(workspace, [
    memoryWriteSchema.parse({
      id: 'memory-builder-note',
      runId: 'run-memory-directory',
      nodeId: 'agent-builder',
      storeId: 'workspace-sqlite',
      key: 'builder-note',
      summary: 'Builder saved implementation context.',
      createdAt: '2026-06-04T00:00:00.000Z',
    }),
  ]);
  const workspaceMemory = directory.rows.find((row) => row.id === 'workspace-sqlite');

  assert.equal(directory.counts.stores, workspace.memoryStores.length);
  assert.match(directory.summary, /local memory store/);
  assert.ok(workspaceMemory);
  assert.match(workspaceMemory.location, /sqlite/);
  assert.match(workspaceMemory.readers, /Builder|Planner|Reviewer/);
  assert.match(workspaceMemory.writers, /Builder|Planner|Reviewer/);
  assert.equal(workspaceMemory.savedWrites, 1);
  assert.equal(workspaceMemory.lastWrite, 'Builder saved implementation context.');
});

test('storage directory explains local SQLite and artifact locations', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const memoryWrite = memoryWriteSchema.parse({
    id: 'memory-storage-note',
    runId: 'run-storage-directory',
    nodeId: 'agent-builder',
    storeId: 'workspace-sqlite',
    key: 'storage-note',
    summary: 'Builder saved local storage context.',
    createdAt: '2026-06-04T00:00:00.000Z',
  });
  const run = runRecordSchema.parse({
    id: 'run-storage-directory',
    workspaceId: workspace.id,
    goal: workspace.objective,
    status: 'complete',
    executionMode: 'dry-run',
    startedAt: '2026-06-04T00:00:00.000Z',
    finishedAt: '2026-06-04T00:01:00.000Z',
    events: [],
    artifacts: [
      {
        id: 'artifact-storage',
        runId: 'run-storage-directory',
        nodeId: 'agent-builder',
        kind: 'model-output',
        name: 'Storage output',
        summary: 'Persisted local artifact.',
        createdAt: '2026-06-04T00:00:30.000Z',
      },
    ],
    memoryWrites: [memoryWrite],
    errors: [],
  });

  const directory = getWorkspaceStorageDirectory(workspace, [run], [memoryWrite], 2);

  assert.equal(directory.counts.runs, 1);
  assert.equal(directory.counts.memoryWrites, 1);
  assert.equal(directory.counts.artifacts, 1);
  assert.equal(directory.counts.workflowSnapshots, 2);
  assert.ok(directory.rows.some((row) => row.location === 'data/agentbuilder.sqlite'));
  assert.ok(directory.rows.some((row) => row.location === 'data/artifacts/<run-id>/'));
  assert.ok(directory.rows.some((row) => row.id === 'memory-entries' && /memory/.test(row.contains)));
});

test('memory access helper persists attach and detach while preserving fallback memory', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const detached = applyMemoryStoreAccessToWorkspace(workspace, 'agent-builder', 'scratchpad', 'detach');
  const detachedBuilder = detached.workspace.nodes.find((node) => node.id === 'agent-builder');

  assert.equal(detached.attached, false);
  assert.ok(detachedBuilder);
  assert.equal(detachedBuilder.data.memoryAccess.includes('scratchpad'), false);
  assert.ok(detachedBuilder.data.memoryAccess.length);
  assert.match(detached.message, /no longer uses/);

  const attached = applyMemoryStoreAccessToWorkspace(detached.workspace, 'agent-builder', 'scratchpad', 'attach');
  const attachedBuilder = attached.workspace.nodes.find((node) => node.id === 'agent-builder');
  assert.equal(attached.attached, true);
  assert.ok(attachedBuilder?.data.memoryAccess.includes('scratchpad'));
  assert.match(attached.message, /can now use/);
});

test('workspace objective helper updates the project goal without changing the graph', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const updated = updateWorkspaceObjective(workspace, '  Build a local-first Qwen workflow.  ');

  assert.equal(updated.objective, 'Build a local-first Qwen workflow.');
  assert.equal(updated.workspace.objective, 'Build a local-first Qwen workflow.');
  assert.deepEqual(updated.workspace.nodes, workspace.nodes);
  assert.deepEqual(updated.workspace.edges, workspace.edges);
});

test('agent update helper saves one agent contract without changing topology', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const updated = updateAgentInWorkspace(workspace, 'agent-builder', {
    label: 'Local Qwen Builder',
    modelProviderId: 'vllm',
    modelName: 'Qwen/Qwen2.5-Coder-7B-Instruct',
    modelMode: 'local-open-source',
    requiresGpu: true,
    parallelism: 3,
  });
  const builder = updated.workspace.nodes.find((node) => node.id === 'agent-builder');

  assert.equal(updated.agent.label, 'Local Qwen Builder');
  assert.equal(builder?.data.modelName, 'Qwen/Qwen2.5-Coder-7B-Instruct');
  assert.equal(builder?.data.parallelism, 3);
  assert.deepEqual(updated.workspace.edges, workspace.edges);
  assert.deepEqual(
    updated.workspace.nodes.map((node) => ({ id: node.id, position: node.position })),
    workspace.nodes.map((node) => ({ id: node.id, position: node.position })),
  );
});

test('plain workflow brief translates the canvas into nontechnical workflow language', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const brief = getPlainWorkflowBrief(workspace);

  assert.match(brief.agents, /Final Output/);
  assert.match(brief.context, /shares/);
  assert.match(brief.memory, /Workspace Memory|Scratchpad|Research Notes/);
  assert.match(brief.integrations, /Project Files|GitHub/);
});

test('guided canvas actions recommend the next useful graph edits', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const readyActions = getGuidedCanvasActions(workspace);

  assert.equal(readyActions.find((action) => action.id === 'connect-agents')?.status, 'done');
  assert.equal(readyActions.find((action) => action.id === 'add-memory')?.status, 'done');
  assert.equal(readyActions.find((action) => action.id === 'add-integration')?.status, 'available');

  const sparseWorkspace = workspaceSchema.parse({
    ...workspace,
    nodes: [workspace.nodes[0]],
    edges: [],
    memoryStores: workspace.memoryStores,
  });
  const sparseActions = getGuidedCanvasActions(sparseWorkspace);

  assert.equal(sparseActions.find((action) => action.id === 'add-agent')?.status, 'recommended');
  assert.equal(sparseActions.find((action) => action.id === 'connect-agents')?.status, 'recommended');
});

test('guided canvas actions apply GUI-first workspace edits through direct actions', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const sparseWorkspace = workspaceSchema.parse({
    ...workspace,
    nodes: [workspace.nodes[0]],
    edges: [],
    memoryStores: workspace.memoryStores,
  });

  const addedAgent = applyGuidedCanvasActionToWorkspace(sparseWorkspace, 'add-agent');
  assert.equal(addedAgent.workspace.nodes.length, 2);
  assert.ok(addedAgent.selectedNodeId);
  assert.doesNotMatch(addedAgent.message, /\//);

  const connected = applyGuidedCanvasActionToWorkspace(addedAgent.workspace, 'connect-agents');
  assert.equal(connected.workspace.edges.length, 1);
  assert.equal(connected.workspace.edges[0]?.data.channel, 'context');
  assert.ok(connected.selectedEdgeId);

  const remembered = applyGuidedCanvasActionToWorkspace(connected.workspace, 'add-memory', { nodeId: connected.selectedNodeId });
  assert.equal(remembered.workspace.memoryStores.length, connected.workspace.memoryStores.length + 1);
  assert.ok(remembered.workspace.nodes.some((node) => node.data.memoryAccess.some((id) => id.startsWith('memory-local'))));

  const integrated = applyGuidedCanvasActionToWorkspace(remembered.workspace, 'add-integration', {
    nodeId: remembered.selectedNodeId,
    templateId: 'project-files',
  });
  const selected = integrated.workspace.nodes.find((node) => node.id === integrated.selectedNodeId);
  assert.ok(selected?.data.mcpConnections.some((connection) => connection.templateId === 'project-files'));
  workspaceSchema.parse(integrated.workspace);
});

test('workspace guidance bundles map, plain brief, and next canvas actions', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const guidance = getWorkspaceGuidance(workspace);

  assert.equal(guidance.visibilityMap.agents.length, workspace.nodes.length);
  assert.match(guidance.plainBrief.agents, /Final Output/);
  assert.ok(guidance.guidedActions.some((action) => action.id === 'connect-agents'));
  assert.equal(guidance.guidedActions.find((action) => action.id === 'add-memory')?.status, 'done');
  assert.equal(guidance.canvasLens.counts.context, workspace.edges.length);
  assert.equal(guidance.canvasLens.counts.memory, workspace.memoryStores.length);
  assert.ok(guidance.canvasLens.integrations.some((integration) => integration.agentLabel === 'Planner'));
  assert.equal(guidance.workflowMap.counts.agents, workspace.nodes.length);
  assert.match(guidance.workflowMap.headline, /Final Output/);
});

test('workspace workflow map gives a single nontechnical canvas summary', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const map = getWorkspaceWorkflowMap(workspace);
  const builder = map.path.find((step) => step.label === 'Builder');

  assert.equal(map.goal.set, true);
  assert.match(map.headline, /visible context channel/);
  assert.equal(map.path[0]?.label, 'Planner');
  assert.ok(builder);
  assert.equal(builder.provider, 'Local Qwen');
  assert.match(builder.action, /runnable|artifact/i);
  assert.ok(builder.tools.includes('Run code sandbox'));
  assert.ok(builder.reads.includes('Planner'));
  assert.ok(builder.writes.includes('Reviewer'));
  assert.ok(builder.memory.some((name) => /Workspace Memory|Scratchpad/.test(name)));
  assert.ok(builder.integrations.some((name) => /Project Files|Local Tool/.test(name)));
  assert.deepEqual(builder.enabledIntegrations, []);
  assert.match(builder.helpers, /helpers/);
  assert.match(builder.timeline.detail, /Waits for Planner|Starts from/);
  assert.equal(builder.timeline.artifactCount, 0);
  assert.equal(map.finalOutput.label, 'Final Output');
  assert.equal(map.finalOutput.ready, false);
  assert.ok(map.finalOutput.surfaces.includes('memory'));
});

test('canvas visibility lens exposes inspectable context, memory, and integration links', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const lens = getCanvasVisibilityLens(workspace);

  assert.equal(lens.counts.context, lens.context.length);
  assert.equal(lens.counts.memory, lens.memory.length);
  assert.equal(lens.counts.integrations, lens.integrations.length);
  assert.ok(lens.context.some((channel) => channel.sourceLabel === 'Planner' && channel.targetLabel === 'Builder'));
  assert.ok(lens.memory.some((memory) => memory.name === 'Workspace Memory' && memory.agentLabels.includes('Builder')));
  assert.ok(lens.integrations.some((integration) => integration.name === 'Project Files' && integration.agentLabel === 'Planner'));
});

test('connection handoff cards explain channel direction, payload, and guard plainly', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const cards = getConnectionHandoffCards(workspace);
  const builderHandoff = getConnectionHandoffCard(workspace, 'edge-planner-builder');

  assert.equal(cards.length, workspace.edges.length);
  assert.ok(builderHandoff);
  assert.equal(builderHandoff.directionLabel, 'Planner -> Builder');
  assert.equal(builderHandoff.channelLabel, 'Handoff');
  assert.match(builderHandoff.title, /Planner hands work to Builder/);
  assert.match(builderHandoff.summary, /Implementation plan, files, constraints/);
  assert.match(builderHandoff.summary, /Guard:/);
  assert.equal(builderHandoff.isFinalOutput, false);
  assert.equal(getConnectionHandoffCard(workspace, 'missing-edge'), undefined);
});

test('agent workflow lens exposes acts, reads, writes, memory, and integrations before a run', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const lens = getAgentWorkflowLens(workspace, 'agent-builder');

  assert.ok(lens);
  assert.equal(lens.agentLabel, 'Builder');
  assert.equal(lens.acts.providerId, 'vllm');
  assert.equal(lens.acts.modelMode, 'local-open-source');
  assert.match(lens.summary.acts, /Builder/);
  assert.match(lens.summary.reads, /Planner/);
  assert.match(lens.summary.writes, /Reviewer/);
  assert.match(lens.summary.memory, /Workspace Memory/);
  assert.match(lens.summary.integrations, /integrations enabled/);
  assert.match(lens.summary.helpers, /helper agents|off/);
  assert.ok(lens.context.readsFrom.some((channel) => channel.sourceLabel === 'Planner'));
  assert.ok(lens.context.writesTo.some((channel) => channel.targetLabel === 'Reviewer'));
  assert.ok(lens.memory.stores.some((memory) => memory.name === 'Workspace Memory'));
  assert.ok(lens.integrations.connections.some((connection) => connection.name === 'Local Tool Bridge'));
});

test('agent job cards provide compact inspectable cards for the GUI and API', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const run = runRecordSchema.parse({
    id: 'run-job-card',
    workspaceId: workspace.id,
    goal: workspace.objective,
    status: 'complete',
    executionMode: 'dry-run',
    startedAt: '2026-06-04T00:00:00.000Z',
    finishedAt: '2026-06-04T00:01:00.000Z',
    events: [],
    artifacts: [
      {
        id: 'artifact-builder',
        runId: 'run-job-card',
        nodeId: 'agent-builder',
        kind: 'text',
        name: 'Builder output',
        summary: 'Runnable implementation notes',
        createdAt: '2026-06-04T00:00:30.000Z',
        metadata: { surface: 'code' },
      },
    ],
    memoryWrites: [
      {
        id: 'memory-builder',
        runId: 'run-job-card',
        nodeId: 'agent-builder',
        storeId: 'workspace-sqlite',
        key: 'builder-output',
        summary: 'Implementation decision saved',
        createdAt: '2026-06-04T00:00:40.000Z',
      },
    ],
    errors: [],
  });
  const cards = getAgentJobCards(workspace, run);
  const builder = getAgentJobCard(workspace, 'agent-builder', run);

  assert.equal(cards.length, workspace.nodes.length);
  assert.ok(builder);
  assert.equal(builder.label, 'Builder');
  assert.equal(builder.provider, 'Local Qwen');
  assert.ok(builder.reads.labels.includes('Planner'));
  assert.ok(builder.writes.labels.includes('Reviewer'));
  assert.ok(builder.memory.stores.some((memory) => memory.name === 'Workspace Memory'));
  assert.ok(builder.integrations.connections.some((connection) => connection.name === 'Local Tool Bridge'));
  assert.ok(builder.tools.approved.includes('code.run'));
  assert.ok(builder.tools.labels.includes('Run code sandbox'));
  assert.equal(builder.helpers.enabled, true);
  assert.equal(builder.counts.outputs, 1);
  assert.equal(builder.counts.memoryWrites, 1);
  assert.match(builder.outputs.summary, /saved output/);
  assert.equal(getAgentJobCard(workspace, 'missing-agent'), undefined);
});

test('agent workflow directory summarizes every agent act, read, write, memory, and integration', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const directory = getAgentWorkflowDirectory(workspace);
  const builder = directory.rows.find((row) => row.nodeId === 'agent-builder');

  assert.equal(directory.counts.agents, workspace.nodes.length);
  assert.ok(directory.counts.withMemory >= 1);
  assert.match(directory.summary, /what the agent does/i);
  assert.ok(builder);
  assert.match(builder.act, /Builder/);
  assert.match(builder.reads, /Planner/);
  assert.match(builder.writes, /Reviewer/);
  assert.match(builder.memory, /Workspace Memory|Scratchpad/);
  assert.match(builder.integrations, /enabled|No integrations/);
  assert.match(builder.tools, /Run code sandbox|Create visual canvas/);
  assert.match(builder.outputs, /Waiting for a run/);
});

test('simple workflow timeline summarizes draft and run stages', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const draft = getSimpleWorkflowTimeline(workspace);

  assert.equal(draft.status, 'draft');
  assert.equal(draft.counts.agents, workspace.nodes.length);
  assert.ok(draft.stages.find((stage) => stage.nodeId === 'agent-builder')?.contextLabel.includes('reads'));

  const run = runRecordSchema.parse({
    id: 'run-timeline',
    workspaceId: workspace.id,
    goal: workspace.objective,
    status: 'complete',
    executionMode: 'dry-run',
    startedAt: '2026-06-04T00:00:00.000Z',
    finishedAt: '2026-06-04T00:01:00.000Z',
    events: [
      {
        id: 'event-builder-output',
        runId: 'run-timeline',
        timestamp: '2026-06-04T00:00:30.000Z',
        level: 'success',
        kind: 'model-output',
        nodeId: 'agent-builder',
        message: 'Builder published output.',
      },
    ],
    artifacts: [
      {
        id: 'artifact-builder',
        runId: 'run-timeline',
        nodeId: 'agent-builder',
        kind: 'model-output',
        name: 'Builder output',
        summary: 'Runnable output from Builder.',
        createdAt: '2026-06-04T00:00:31.000Z',
      },
    ],
    memoryWrites: [],
    errors: [],
  });
  const timeline = getSimpleWorkflowTimeline(workspace, run);
  const builder = timeline.stages.find((stage) => stage.nodeId === 'agent-builder');

  assert.equal(timeline.status, 'complete');
  assert.equal(timeline.counts.artifacts, 1);
  assert.equal(builder?.status, 'complete');
  assert.equal(builder?.badge, 'outputs');
  assert.equal(builder?.artifactCount, 1);
});

test('timeline directory summarizes draft/run stages and final output', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const run = runRecordSchema.parse({
    id: 'run-timeline-directory',
    workspaceId: workspace.id,
    goal: workspace.objective,
    status: 'complete',
    executionMode: 'dry-run',
    startedAt: '2026-06-04T00:00:00.000Z',
    finishedAt: '2026-06-04T00:01:00.000Z',
    events: [
      {
        id: 'event-builder-output',
        runId: 'run-timeline-directory',
        timestamp: '2026-06-04T00:00:30.000Z',
        level: 'success',
        kind: 'model-output',
        nodeId: 'agent-builder',
        message: 'Builder published output.',
      },
    ],
    artifacts: [
      {
        id: 'artifact-builder',
        runId: 'run-timeline-directory',
        nodeId: 'agent-builder',
        kind: 'model-output',
        name: 'Builder output',
        summary: 'Runnable output from Builder.',
        createdAt: '2026-06-04T00:00:31.000Z',
      },
    ],
    memoryWrites: [
      memoryWriteSchema.parse({
        id: 'memory-builder',
        runId: 'run-timeline-directory',
        nodeId: 'agent-builder',
        storeId: 'workspace-sqlite',
        key: 'builder-decision',
        summary: 'Builder saved implementation context.',
        content: 'Implementation decision saved.',
        createdAt: '2026-06-04T00:00:32.000Z',
      }),
    ],
    errors: [],
  });

  const directory = getWorkspaceTimelineDirectory(workspace, run);
  const builder = directory.rows.find((row) => row.nodeId === 'agent-builder');

  assert.equal(directory.headline, 'complete workflow timeline');
  assert.equal(directory.counts.artifacts, 1);
  assert.equal(builder?.outputs, '1 output');
  assert.equal(builder?.memory, '1 memory write');
  assert.equal(directory.finalOutput.status, 'ready');
  assert.ok(directory.finalOutput.surfaces.includes('memory'));
});

test('shared workflow templates create non-technical starter graphs with vLLM builders', () => {
  assert.deepEqual(workflowTemplates.map((template) => template.id), ['build-review', 'research-build-review', 'memory-research']);
  for (const template of workflowTemplates) {
    assert.ok(template.exampleGoal.length > 20);
    assert.ok(template.integrations.length >= 3);
    assert.ok(template.memoryPlan.length > 20);
    assert.ok(template.outputSurfaces.includes('memory'));
  }

  const build = createWorkflowPresetGraph('build-review');
  assert.equal(build.template.shortLabel, 'Build');
  const builder = build.nodes.find((node) => node.id === 'agent-builder');
  const planner = build.nodes.find((node) => node.id === 'agent-planner');
  const reviewer = build.nodes.find((node) => node.id === 'agent-review');
  assert.ok(builder);
  assert.ok(planner);
  assert.ok(reviewer);
  assert.equal(builder.data.modelProviderId, 'vllm');
  assert.ok(planner.data.mcpConnections.some((connection) => connection.templateId === 'project-files'));
  assert.ok(builder.data.mcpConnections.some((connection) => connection.templateId === 'project-files'));
  assert.ok(reviewer.data.mcpConnections.some((connection) => connection.templateId === 'github'));
  assert.ok(build.edges.some((edge) => edge.data.channel === 'artifact'));
  workspaceSchema.parse({
    ...createSeedWorkspace('2026-06-04T00:00:00.000Z'),
    nodes: build.nodes,
    edges: build.edges,
  });

  const research = createWorkflowPresetGraph('research-build-review');
  const researcher = research.nodes.find((node) => node.id === 'agent-research');
  assert.ok(researcher);
  assert.ok(researcher.data.mcpConnections.some((connection) => connection.templateId === 'browser-automation'));

  const memory = createWorkflowPresetGraph('memory-research');
  const memoryResearcher = memory.nodes.find((node) => node.id === 'agent-research');
  const memoryReviewer = memory.nodes.find((node) => node.id === 'agent-review');
  assert.ok(memoryResearcher);
  assert.ok(memoryReviewer);
  assert.ok(memory.nodes.some((node) => node.id === 'agent-synthesizer'));
  assert.ok(memory.nodes.some((node) => node.data.memoryAccess.includes('retrieval-vault')));
  assert.ok(memoryResearcher.data.mcpConnections.some((connection) => connection.templateId === 'postgres'));
  assert.ok(memoryReviewer.data.mcpConnections.some((connection) => connection.templateId === 'slack'));
});

test('workflow pipeline guides explain complete multi-agent outcomes', () => {
  const guides = getWorkflowPipelineGuides();
  assert.deepEqual(guides.map((guide) => guide.id), ['build-review', 'research-build-review', 'memory-research']);

  for (const guide of guides) {
    assert.ok(guide.headline.includes('->'));
    assert.ok(guide.steps.length >= 3);
    assert.ok(guide.integrations.length >= 3);
    assert.ok(guide.memoryPlan.length > 20);
    assert.ok(guide.outputSurfaces.includes('memory'));
    assert.match(guide.finalCanvas, /Final canvas/);
    assert.ok(guide.steps.some((step) => step.provider === 'Local Qwen'));
    assert.ok(guide.steps.some((step) => step.helpers.includes('temporary helpers')));
    assert.ok(guide.steps.every((step) => step.reads.length > 10 && step.writes.length > 10));
  }

  const build = getWorkflowPipelineGuide('build-review');
  assert.equal(build.steps[0]?.agent, 'Planner');
  assert.equal(build.steps[1]?.agent, 'Builder');
  assert.ok(build.steps[1]?.integrations.includes('Project files'));
});

test('workflow template application preserves project metadata while replacing graph', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const applied = applyWorkflowPresetToWorkspace(
    {
      ...workspace,
      name: 'Customer workspace',
      objective: 'Build a customer support automation workflow.',
      description: 'Important local notes.',
    },
    'build-review',
  );

  assert.equal(applied.name, 'Customer workspace');
  assert.equal(applied.objective, 'Build a customer support automation workflow.');
  assert.equal(applied.description, 'Important local notes.');
  assert.deepEqual(applied.nodes.map((node) => node.id).sort(), ['agent-builder', 'agent-planner', 'agent-review']);
  assert.equal(applied.nodes.find((node) => node.id === 'agent-builder')?.data.modelProviderId, 'vllm');
  assert.equal(applied.edges.length, 3);
});

test('workflow snapshots persist reusable canvas designs in local storage', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const snapshot = createWorkflowSnapshot(
    {
      ...workspace,
      name: `Snapshot ${Date.now()}`,
      objective: 'Reusable local workflow snapshot.',
    },
    `Saved workflow ${Date.now()}`,
  );

  const saved = getWorkflowSnapshot(snapshot.id);
  assert.ok(saved);
  assert.equal(saved.objective, 'Reusable local workflow snapshot.');
  assert.equal(saved.nodeCount, workspace.nodes.length);
  assert.equal(saved.edgeCount, workspace.edges.length);
  assert.ok(listWorkflowSnapshots().some((item) => item.id === snapshot.id));

  const opened = applyWorkflowSnapshot(snapshot.id);
  assert.ok(opened);
  assert.equal(opened.id, 'local');
  assert.equal(opened.objective, 'Reusable local workflow snapshot.');
});

test('workspace visibility map exposes context channels, memory sharing, and MCP links', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const map = getWorkspaceVisibilityMap(workspace);

  assert.ok(map.channels.some((channel) => channel.sourceLabel === 'Planner' && channel.targetLabel === 'Builder'));
  assert.ok(map.channels.every((channel) => channel.payload && channel.guard));
  assert.ok(map.channels.every((channel) => ['context', 'handoff', 'artifact', 'critique', 'approval'].includes(channel.channel)));
  assert.ok(map.agents.every((agent) => Array.isArray(agent.readsFrom) && Array.isArray(agent.writesTo)));

  const workspaceMemory = map.memoryStores.find((memory) => memory.id === 'workspace-sqlite');
  assert.ok(workspaceMemory);
  assert.ok(workspaceMemory.agentLabels.includes('Planner'));
  assert.ok(workspaceMemory.agentLabels.includes('Builder'));

  const planner = map.agents.find((agent) => agent.id === 'agent-planner');
  assert.ok(planner);
  assert.ok(planner.writesTo.includes('agent-builder'));
  assert.ok(planner.mcpConnectionIds.length > 0);
});

test('MCP templates create disabled inspectable agent connections', () => {
  assert.ok(mcpConnectionTemplates.length >= 7);
  assert.ok(mcpConnectionTemplates.some((template) => template.id === 'project-files'));
  assert.ok(mcpConnectionTemplates.some((template) => template.id === 'github' && template.requiredEnvKeys.includes('GITHUB_PERSONAL_ACCESS_TOKEN')));
  assert.ok(mcpConnectionTemplates.every((template) => template.category && template.setupHint));
  assert.ok(mcpConnectionTemplates.every((template) => !/stdio|sse|env/i.test(template.summary)));

  const connection = mcpConnectionSchema.parse(createMcpConnectionFromTemplate('remote-http', 'mcp-test'));
  assert.equal(connection.id, 'mcp-test');
  assert.equal(connection.enabled, false);
  assert.equal(connection.kind, 'http');
  assert.ok(connection.url?.startsWith('http://127.0.0.1'));
  assert.ok(connection.permissions.includes('read'));
  assert.equal(connection.category, 'remote');
});

test('enabled Project Files integration captures local context as a run artifact', async () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const builder = workspace.nodes.find((node) => node.id === 'agent-builder');
  assert.ok(builder);
  builder.data.mcpConnections = [
    ...builder.data.mcpConnections.filter((connection) => connection.templateId !== 'project-files'),
    { ...createMcpConnectionFromTemplate('project-files', 'mcp-project-files-test'), enabled: true },
  ];

  const context = await captureAgentIntegrationContext('run-integration-context-test', builder);
  assert.ok(context.summaries.some((summary) => /Project Files/.test(summary)));
  assert.equal(context.artifacts.length, 1);
  assert.equal(context.toolResults.length, 1);
  assert.equal(context.toolResults[0]?.toolName, 'project.files.index');
  assert.equal(context.toolResults[0]?.status, 'complete');
  assert.deepEqual(context.toolResults[0]?.artifactIds, [context.artifacts[0]?.id]);
  const content = readFileSync(context.artifacts[0]!.path!, 'utf8');
  assert.match(content, /# Project Files context/);
  assert.match(content, /AGENTS\.md|README\.md|package\.json/);
  rmSync(context.artifacts[0]!.path!, { force: true });
});

test('enabled remote HTTP MCP integrations discover tools and persist a run artifact', async () => {
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => {
      body += String(chunk);
    });
    request.on('end', () => {
      const payload = JSON.parse(body || '{}') as { id?: string; method?: string; params?: { name?: string } };
      response.setHeader('Content-Type', 'application/json');
      response.setHeader('Mcp-Session-Id', 'session-test');
      if (payload.method === 'initialize') {
        response.end(JSON.stringify({
          jsonrpc: '2.0',
          id: payload.id,
          result: {
            protocolVersion: '2024-11-05',
            serverInfo: { name: 'Test MCP Server', version: '1.0.0' },
            capabilities: { tools: {} },
          },
        }));
        return;
      }
      if (payload.method === 'notifications/initialized') {
        response.end(JSON.stringify({ jsonrpc: '2.0', result: {} }));
        return;
      }
      if (payload.method === 'tools/list') {
        response.end(JSON.stringify({
          jsonrpc: '2.0',
          id: payload.id,
          result: {
            tools: [
              {
                name: 'workspace_summary',
                description: 'Return approved workspace context.',
                inputSchema: { type: 'object', properties: {} },
              },
              {
                name: 'search_docs',
                description: 'Search approved local documentation when a query is provided.',
                inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
              },
            ],
          },
        }));
        return;
      }
      if (payload.method === 'tools/call' && payload.params?.name === 'workspace_summary') {
        response.end(JSON.stringify({
          jsonrpc: '2.0',
          id: payload.id,
          result: {
            content: [
              {
                type: 'text',
                text: 'Workspace has a Planner, Builder, Reviewer, and local memory store.',
              },
            ],
          },
        }));
        return;
      }
      response.statusCode = 404;
      response.end(JSON.stringify({ error: { message: 'Unknown method' } }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');

  try {
    const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
    const reviewer = workspace.nodes.find((node) => node.id === 'agent-review');
    assert.ok(reviewer);
    reviewer.data.mcpConnections = [
      {
        ...createMcpConnectionFromTemplate('remote-http', 'mcp-http-test'),
        enabled: true,
        url: `http://127.0.0.1:${address.port}`,
      },
    ];

    const context = await captureAgentIntegrationContext('run-integration-http-test', reviewer);

    assert.equal(context.limitations.length, 0);
    assert.equal(context.artifacts.length, 2);
    assert.equal(context.toolResults.length, 2);
    assert.equal(context.toolResults[0]?.toolName, 'mcp.tools.list');
    assert.equal(context.toolResults[0]?.status, 'complete');
    assert.equal(context.toolResults[1]?.toolName, 'mcp.tools.call:workspace_summary');
    assert.equal(context.toolResults[1]?.status, 'complete');
    assert.match(context.summaries[0] ?? '', /discovered 2 remote MCP tools/);
    assert.match(context.summaries[1] ?? '', /Planner, Builder, Reviewer/);
    const content = JSON.parse(readFileSync(context.artifacts[0]!.path!, 'utf8')) as {
      serverName?: string;
      tools?: Array<{ name?: string }>;
    };
    assert.equal(content.serverName, 'Test MCP Server');
    assert.equal(content.tools?.[0]?.name, 'workspace_summary');
    const callContent = JSON.parse(readFileSync(context.artifacts[1]!.path!, 'utf8')) as {
      summary?: string;
      tool?: { name?: string };
    };
    assert.equal(callContent.tool?.name, 'workspace_summary');
    assert.match(callContent.summary ?? '', /local memory store/);
    rmSync(context.artifacts[0]!.path!, { force: true });
    rmSync(context.artifacts[1]!.path!, { force: true });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test('enabled remote SSE MCP integrations discover and call approved read tools', async () => {
  const sse = (payload: unknown) => `event: message\ndata: ${JSON.stringify(payload)}\n\n`;
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => {
      body += String(chunk);
    });
    request.on('end', () => {
      const payload = JSON.parse(body || '{}') as { id?: string; method?: string; params?: { name?: string } };
      response.setHeader('Content-Type', 'text/event-stream');
      response.setHeader('Mcp-Session-Id', 'session-sse-test');
      if (payload.method === 'initialize') {
        response.end(sse({
          jsonrpc: '2.0',
          id: payload.id,
          result: {
            protocolVersion: '2024-11-05',
            serverInfo: { name: 'SSE MCP Server', version: '1.0.0' },
            capabilities: { tools: {} },
          },
        }));
        return;
      }
      if (payload.method === 'notifications/initialized') {
        response.end(sse({ jsonrpc: '2.0', result: {} }));
        return;
      }
      if (payload.method === 'tools/list') {
        response.end(sse({
          jsonrpc: '2.0',
          id: payload.id,
          result: {
            tools: [
              {
                name: 'approved_status',
                description: 'Return approved integration status.',
                inputSchema: { type: 'object', properties: {} },
              },
            ],
          },
        }));
        return;
      }
      if (payload.method === 'tools/call' && payload.params?.name === 'approved_status') {
        response.end(sse({
          jsonrpc: '2.0',
          id: payload.id,
          result: {
            content: [
              {
                type: 'text',
                text: 'SSE integration can read approved workflow status.',
              },
            ],
          },
        }));
        return;
      }
      response.statusCode = 404;
      response.end(sse({ error: { message: 'Unknown method' } }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');

  try {
    const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
    const reviewer = workspace.nodes.find((node) => node.id === 'agent-review');
    assert.ok(reviewer);
    reviewer.data.mcpConnections = [
      {
        ...createMcpConnectionFromTemplate('remote-sse', 'mcp-sse-test'),
        enabled: true,
        url: `http://127.0.0.1:${address.port}/sse`,
      },
    ];

    const context = await captureAgentIntegrationContext('run-integration-sse-test', reviewer);

    assert.equal(context.limitations.length, 0);
    assert.equal(context.artifacts.length, 2);
    assert.equal(context.toolResults[0]?.toolName, 'mcp.tools.list');
    assert.equal(context.toolResults[1]?.toolName, 'mcp.tools.call:approved_status');
    assert.match(context.summaries.join('\n'), /SSE integration can read approved workflow status/);
    const content = JSON.parse(readFileSync(context.artifacts[0]!.path!, 'utf8')) as {
      connection?: { kind?: string };
      serverName?: string;
    };
    assert.equal(content.connection?.kind, 'sse');
    assert.equal(content.serverName, 'SSE MCP Server');
    rmSync(context.artifacts[0]!.path!, { force: true });
    rmSync(context.artifacts[1]!.path!, { force: true });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test('enabled read-only stdio MCP integrations discover and call approved local tools', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agentbuilder-mcp-stdio-'));
  const script = join(dir, 'server.cjs');
  writeFileSync(script, `
process.stdin.setEncoding('utf8');
let buffer = '';
function send(message) {
  process.stdout.write(JSON.stringify(message) + '\\n');
}
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let index;
  while ((index = buffer.indexOf('\\n')) >= 0) {
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    if (!line) continue;
    const payload = JSON.parse(line);
    if (payload.method === 'initialize') {
      send({
        jsonrpc: '2.0',
        id: payload.id,
        result: {
          protocolVersion: '2024-11-05',
          serverInfo: { name: 'Local Stdio MCP', version: '1.0.0' },
          capabilities: { tools: {} }
        }
      });
      continue;
    }
    if (payload.method === 'notifications/initialized') {
      continue;
    }
    if (payload.method === 'tools/list') {
      send({
        jsonrpc: '2.0',
        id: payload.id,
        result: {
          tools: [
            { name: 'local_summary', description: 'Return local approved context.', inputSchema: { type: 'object', properties: {} } },
            { name: 'local_search', description: 'Search local context.', inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } }
          ]
        }
      });
      continue;
    }
    if (payload.method === 'tools/call' && payload.params?.name === 'local_summary') {
      send({
        jsonrpc: '2.0',
        id: payload.id,
        result: {
          content: [
            { type: 'text', text: 'Local stdio MCP can read approved workspace context.' }
          ]
        }
      });
      continue;
    }
    send({ jsonrpc: '2.0', id: payload.id, error: { message: 'Unknown method' } });
  }
});
`, 'utf8');

  try {
    const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
    const reviewer = workspace.nodes.find((node) => node.id === 'agent-review');
    assert.ok(reviewer);
    reviewer.data.mcpConnections = [
      {
        ...createMcpConnectionFromTemplate('postgres', 'mcp-stdio-test'),
        name: 'Local Stdio Docs',
        command: `${process.execPath} ${script}`,
        enabled: true,
        requiredEnvKeys: [],
        permissions: ['read', 'search'],
      },
    ];

    const context = await captureAgentIntegrationContext('run-integration-stdio-test', reviewer);

    assert.equal(context.limitations.length, 0);
    assert.equal(context.artifacts.length, 2);
    assert.equal(context.toolResults[0]?.toolName, 'mcp.tools.list');
    assert.equal(context.toolResults[1]?.toolName, 'mcp.tools.call:local_summary');
    assert.match(context.summaries.join('\n'), /Local stdio MCP can read approved workspace context/);
    const content = JSON.parse(readFileSync(context.artifacts[0]!.path!, 'utf8')) as {
      connection?: { kind?: string };
      serverName?: string;
      tools?: Array<{ name?: string }>;
    };
    assert.equal(content.connection?.kind, 'stdio');
    assert.equal(content.serverName, 'Local Stdio MCP');
    assert.equal(content.tools?.[0]?.name, 'local_summary');
    rmSync(context.artifacts[0]!.path!, { force: true });
    rmSync(context.artifacts[1]!.path!, { force: true });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('enabled non-built-in MCP integrations record skipped tool results and limitations', async () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const reviewer = workspace.nodes.find((node) => node.id === 'agent-review');
  assert.ok(reviewer);
  reviewer.data.mcpConnections = [
    { ...createMcpConnectionFromTemplate('slack', 'mcp-slack-test'), enabled: true },
  ];

  const context = await captureAgentIntegrationContext('run-integration-skipped-test', reviewer);

  assert.equal(context.artifacts.length, 0);
  assert.equal(context.toolResults.length, 1);
  assert.equal(context.toolResults[0]?.status, 'skipped');
  assert.match(context.toolResults[0]?.toolName ?? '', /comms\.mcp\.pending/);
  assert.ok(context.limitations.some((limitation) => /read\/search-only|approval layer/.test(limitation)));
});

test('agent tool loop parses approved model requests and persists local tool artifacts', async () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const builder = workspace.nodes.find((node) => node.id === 'agent-builder');
  assert.ok(builder);
  const providerText = [
    'I need local context before finalizing.',
    '```json',
    JSON.stringify({
      agentbuilderToolRequests: [
        { tool: 'memory.recall', arguments: { query: 'workspace' } },
        { tool: 'output.note', arguments: { title: 'Build note', content: 'Create a compact final artifact canvas.' } },
        {
          tool: 'code.run',
          arguments: {
            label: 'Metrics table',
            input: { agents: 3, memoryStores: 2 },
            code: "const total = input.agents + input.memoryStores; console.log('total', total); writeJson('workflow-metrics', { total }); total;",
          },
        },
        {
          tool: 'output.canvas',
          arguments: {
            title: 'Final workflow canvas',
            prompt: 'Show a compact Planner to Builder to Reviewer workflow with local memory and final artifact output.',
          },
        },
        { tool: 'shell.exec', arguments: { command: 'rm -rf /' } },
      ],
    }),
    '```',
  ].join('\n');

  const requests = extractAgentToolRequests(providerText);
  assert.deepEqual(requests.map((request) => request.tool), ['memory.recall', 'output.note', 'code.run', 'output.canvas']);

  const result = await executeAgentToolRequests({
    runId: 'run-tool-loop-test',
    nodeId: builder.id,
    agent: builder.data,
    goal: workspace.objective,
    providerText,
    memorySummaries: [
      'Workspace Memory: sqlite workspace memory; permissions read, write.',
      'Scratchpad: ephemeral run memory; permissions read, write.',
    ],
  });

  assert.equal(result.requests.length, 4);
  assert.equal(result.artifacts.length, 5);
  assert.equal(result.toolResults.length, 4);
  assert.match(result.observations.join('\n'), /Workspace Memory/);
  assert.equal(result.toolResults[0]?.toolName, 'memory.recall');
  assert.equal(result.toolResults[1]?.toolName, 'output.note');
  assert.equal(result.toolResults[2]?.toolName, 'code.run');
  assert.equal(result.toolResults[3]?.toolName, 'output.canvas');
  const note = JSON.parse(readFileSync(result.artifacts[1]!.path!, 'utf8')) as { note?: { title?: string; content?: string } };
  assert.equal(note.note?.title, 'Build note');
  assert.match(note.note?.content ?? '', /artifact canvas/);
  const metrics = JSON.parse(readFileSync(result.artifacts[2]!.path!, 'utf8')) as { total?: number };
  assert.equal(metrics.total, 5);
  const canvas = readFileSync(result.artifacts[4]!.path!, 'utf8');
  assert.match(canvas, /Final workflow canvas/);
  assert.equal(result.artifacts[4]?.mimeType, 'image/svg+xml');
  for (const artifact of result.artifacts) {
    rmSync(artifact.path!, { force: true });
  }
});

test('agent tool loop refuses model-requested tools that are not approved for the agent', async () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const planner = workspace.nodes.find((node) => node.id === 'agent-planner');
  assert.ok(planner);
  const providerText = JSON.stringify({
    agentbuilderToolRequests: [
      {
        tool: 'code.run',
        arguments: {
          label: 'Unapproved calculation',
          code: "writeJson('blocked', { ok: true });",
        },
      },
    ],
  });

  const result = await executeAgentToolRequests({
    runId: 'run-tool-approval-test',
    nodeId: planner.id,
    agent: { ...planner.data, approvedTools: ['memory.recall', 'output.note'] },
    goal: workspace.objective,
    providerText,
    memorySummaries: [],
  });

  assert.equal(result.requests.length, 1);
  assert.equal(result.artifacts.length, 0);
  assert.equal(result.toolResults.length, 1);
  assert.equal(result.toolResults[0]?.status, 'failed');
  assert.match(result.limitations[0] ?? '', /code\.run is not approved/);
});

test('agent tool loop can call an approved HTTP MCP tool selected by the model', async () => {
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => {
      body += String(chunk);
    });
    request.on('end', () => {
      const payload = JSON.parse(body || '{}') as {
        id?: string;
        method?: string;
        params?: { name?: string; arguments?: { query?: string } };
      };
      response.setHeader('Content-Type', 'application/json');
      response.setHeader('Mcp-Session-Id', 'session-tool-loop');
      if (payload.method === 'initialize') {
        response.end(JSON.stringify({
          jsonrpc: '2.0',
          id: payload.id,
          result: {
            protocolVersion: '2024-11-05',
            serverInfo: { name: 'Tool Loop MCP', version: '1.0.0' },
            capabilities: { tools: {} },
          },
        }));
        return;
      }
      if (payload.method === 'notifications/initialized') {
        response.end(JSON.stringify({ jsonrpc: '2.0', result: {} }));
        return;
      }
      if (payload.method === 'tools/list') {
        response.end(JSON.stringify({
          jsonrpc: '2.0',
          id: payload.id,
          result: {
            tools: [
              {
                name: 'search_docs',
                description: 'Search approved docs.',
                inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
              },
            ],
          },
        }));
        return;
      }
      if (payload.method === 'tools/call' && payload.params?.name === 'search_docs') {
        response.end(JSON.stringify({
          jsonrpc: '2.0',
          id: payload.id,
          result: {
            content: [
              {
                type: 'text',
                text: `Found docs for ${payload.params.arguments?.query}: local memory and final output canvas.`,
              },
            ],
          },
        }));
        return;
      }
      response.statusCode = 404;
      response.end(JSON.stringify({ error: { message: 'Unknown method' } }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');

  try {
    const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
    const reviewer = workspace.nodes.find((node) => node.id === 'agent-review');
    assert.ok(reviewer);
    const connection = {
      ...createMcpConnectionFromTemplate('remote-http', 'mcp-tool-loop-http'),
      enabled: true,
      name: 'Review Docs',
      url: `http://127.0.0.1:${address.port}`,
      permissions: ['read', 'search'] as const,
    };
    const providerText = [
      'Need external review docs.',
      '```json',
      JSON.stringify({
        agentbuilderToolRequests: [
          {
            tool: 'mcp.call',
            arguments: {
              connectionId: connection.id,
              toolName: 'search_docs',
              arguments: { query: 'memory' },
            },
          },
        ],
      }),
      '```',
    ].join('\n');

    const result = await executeAgentToolRequests({
      runId: 'run-tool-loop-mcp-test',
      nodeId: reviewer.id,
      agent: { ...reviewer.data, approvedTools: ['memory.recall', 'output.note', 'mcp.call'] },
      goal: workspace.objective,
      providerText,
      memorySummaries: [],
      mcpConnections: [connection],
    });

    assert.equal(result.requests.length, 1);
    assert.equal(result.artifacts.length, 1);
    assert.equal(result.toolResults.length, 1);
    assert.equal(result.toolResults[0]?.connectionName, 'Review Docs');
    assert.equal(result.toolResults[0]?.toolName, 'mcp.call');
    assert.match(result.observations[0] ?? '', /local memory and final output canvas/);
    const content = JSON.parse(readFileSync(result.artifacts[0]!.path!, 'utf8')) as {
      connection?: { name?: string };
      tool?: { name?: string };
      summary?: string;
    };
    assert.equal(content.connection?.name, 'Review Docs');
    assert.equal(content.tool?.name, 'search_docs');
    assert.match(content.summary ?? '', /final output canvas/);
    rmSync(result.artifacts[0]!.path!, { force: true });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test('agent tool loop can call an approved stdio MCP tool selected by the model', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agentbuilder-tool-loop-stdio-'));
  const script = join(dir, 'server.cjs');
  writeFileSync(script, `
process.stdin.setEncoding('utf8');
let buffer = '';
function send(message) {
  process.stdout.write(JSON.stringify(message) + '\\n');
}
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let index;
  while ((index = buffer.indexOf('\\n')) >= 0) {
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    if (!line) continue;
    const payload = JSON.parse(line);
    if (payload.method === 'initialize') {
      send({
        jsonrpc: '2.0',
        id: payload.id,
        result: {
          protocolVersion: '2024-11-05',
          serverInfo: { name: 'Tool Loop Stdio MCP', version: '1.0.0' },
          capabilities: { tools: {} }
        }
      });
      continue;
    }
    if (payload.method === 'notifications/initialized') continue;
    if (payload.method === 'tools/list') {
      send({
        jsonrpc: '2.0',
        id: payload.id,
        result: {
          tools: [
            { name: 'search_local', description: 'Search local docs.', inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } }
          ]
        }
      });
      continue;
    }
    if (payload.method === 'tools/call' && payload.params?.name === 'search_local') {
      send({
        jsonrpc: '2.0',
        id: payload.id,
        result: {
          content: [
            { type: 'text', text: 'Found local stdio docs for ' + payload.params.arguments.query + ': agent memory routing.' }
          ]
        }
      });
      continue;
    }
    send({ jsonrpc: '2.0', id: payload.id, error: { message: 'Unknown method' } });
  }
});
`, 'utf8');

  try {
    const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
    const reviewer = workspace.nodes.find((node) => node.id === 'agent-review');
    assert.ok(reviewer);
    const connection = {
      ...createMcpConnectionFromTemplate('postgres', 'mcp-tool-loop-stdio'),
      enabled: true,
      name: 'Local Stdio Search',
      command: `${process.execPath} ${script}`,
      requiredEnvKeys: [],
      permissions: ['read', 'search'] as const,
    };
    const providerText = [
      'Need local integration evidence.',
      '```json',
      JSON.stringify({
        agentbuilderToolRequests: [
          {
            tool: 'mcp.call',
            arguments: {
              connectionId: connection.id,
              toolName: 'search_local',
              arguments: { query: 'memory' },
            },
          },
        ],
      }),
      '```',
    ].join('\n');

    const result = await executeAgentToolRequests({
      runId: 'run-tool-loop-stdio-test',
      nodeId: reviewer.id,
      agent: { ...reviewer.data, approvedTools: ['memory.recall', 'output.note', 'mcp.call'] },
      goal: workspace.objective,
      providerText,
      memorySummaries: [],
      mcpConnections: [connection],
    });

    assert.equal(result.requests.length, 1);
    assert.equal(result.artifacts.length, 1);
    assert.equal(result.toolResults[0]?.connectionName, 'Local Stdio Search');
    assert.match(result.observations[0] ?? '', /agent memory routing/);
    const content = JSON.parse(readFileSync(result.artifacts[0]!.path!, 'utf8')) as {
      connection?: { kind?: string };
      tool?: { name?: string };
      summary?: string;
    };
    assert.equal(content.connection?.kind, 'stdio');
    assert.equal(content.tool?.name, 'search_local');
    assert.match(content.summary ?? '', /agent memory routing/);
    rmSync(result.artifacts[0]!.path!, { force: true });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('provider tool loop iterates across multiple approved tool rounds before final output', async () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const builder = workspace.nodes.find((node) => node.id === 'agent-builder');
  assert.ok(builder);

  const request: ProviderRequest = {
    goal: workspace.objective,
    agent: builder.data,
    provider: workspace.providers.find((provider) => provider.id === builder.data.modelProviderId),
    upstreamSummaries: [],
    memorySummaries: ['Workspace Memory: sqlite workspace memory; permissions read, write.'],
    integrationSummaries: [],
  };
  const responses = [
    JSON.stringify({ agentbuilderToolRequests: [{ tool: 'memory.recall', arguments: { query: 'workspace' } }] }),
    JSON.stringify({ agentbuilderToolRequests: [{ tool: 'output.note', arguments: { title: 'Decision note', content: 'Use local memory before final canvas.' } }] }),
    'Final answer uses recalled memory and the decision note.',
  ];
  const calls: ProviderRequest[] = [];
  const invoke = async (nextRequest: ProviderRequest): Promise<ProviderResult> => {
    calls.push(nextRequest);
    return {
      mode: 'real',
      text: responses[Math.min(calls.length - 1, responses.length - 1)]!,
      limitations: [],
      metadata: { pass: calls.length },
    };
  };

  const result = await runProviderToolLoop({
    runId: 'run-provider-tool-loop-test',
    nodeId: builder.id,
    agent: builder.data,
    request,
    invoke,
    maxToolRounds: 3,
  });

  assert.equal(calls.length, 3);
  assert.equal(result.text, 'Final answer uses recalled memory and the decision note.');
  assert.equal(result.artifacts?.length, 2);
  assert.equal(result.toolResults?.length, 2);
  assert.deepEqual(result.toolResults?.map((toolResult) => toolResult.toolName), ['memory.recall', 'output.note']);
  assert.match(calls[1]?.upstreamSummaries.join('\n') ?? '', /Memory recall/);
  assert.match(calls[2]?.upstreamSummaries.join('\n') ?? '', /Decision note/);
  const metadata = result.metadata.toolLoop as { rounds?: Array<{ requestCount?: number; artifactIds?: string[] }> } | undefined;
  assert.equal(metadata?.rounds?.length, 2);
  assert.equal(metadata?.rounds?.[0]?.requestCount, 1);
  for (const artifact of result.artifacts ?? []) {
    rmSync(artifact.path!, { force: true });
  }
});

test('agent MCP recommendations prioritize useful integrations per selected agent', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const builderRecommendations = getAgentMcpRecommendations(workspace, 'agent-builder');
  const plannerRecommendations = getAgentMcpRecommendations(workspace, 'agent-planner');

  assert.ok(builderRecommendations.length);
  assert.equal(builderRecommendations[0]?.status, 'attached');
  assert.ok(builderRecommendations.some((recommendation) => recommendation.templateId === 'local-tools'));
  assert.ok(plannerRecommendations.some((recommendation) => recommendation.templateId === 'project-files'));
  assert.ok(builderRecommendations.every((recommendation) => recommendation.reason && recommendation.summary));
});

test('integration directory summarizes MCP ownership, status, permissions, and setup', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const builderConnection = workspace.nodes.find((node) => node.id === 'agent-builder')?.data.mcpConnections[0];
  assert.ok(builderConnection);
  const directory = getWorkspaceIntegrationDirectory(workspace, [
    {
      agentId: 'agent-builder',
      connectionId: builderConnection.id,
      status: 'configured',
      detail: 'Local command is configured.',
    },
  ]);
  const builderProjectFiles = directory.rows.find((row) => row.agentId === 'agent-builder' && row.id === builderConnection.id);

  assert.ok(directory.counts.connections >= 1);
  assert.match(directory.summary, /which agent owns the integration/i);
  assert.ok(builderProjectFiles);
  assert.equal(builderProjectFiles.status, 'configured');
  assert.match(builderProjectFiles.permissions, /read|search/);
  assert.match(builderProjectFiles.setup, /No credentials|required|Review/i);
});

test('MCP store attach helper persists one template connection per agent', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const attached = applyMcpConnectionTemplateToWorkspace(workspace, 'agent-review', 'slack');
  const reviewer = attached.workspace.nodes.find((node) => node.id === 'agent-review');

  assert.equal(attached.alreadyAttached, false);
  assert.equal(attached.connection.templateId, 'slack');
  assert.ok(reviewer?.data.mcpConnections.some((connection) => connection.templateId === 'slack'));
  assert.match(attached.message, /Added Slack/);

  const duplicate = applyMcpConnectionTemplateToWorkspace(attached.workspace, 'agent-review', 'slack');
  const duplicateReviewer = duplicate.workspace.nodes.find((node) => node.id === 'agent-review');
  assert.equal(duplicate.alreadyAttached, true);
  assert.equal(duplicateReviewer?.data.mcpConnections.filter((connection) => connection.templateId === 'slack').length, 1);
});

test('MCP connection update and removal helpers persist GUI edits', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const attached = applyMcpConnectionTemplateToWorkspace(workspace, 'agent-review', 'slack');
  const connectionId = attached.connection.id;

  const updated = updateMcpConnectionInWorkspace(attached.workspace, 'agent-review', connectionId, {
    enabled: true,
    name: 'Review Slack',
  });
  assert.equal(updated.connection.enabled, true);
  assert.equal(updated.connection.name, 'Review Slack');
  assert.ok(updated.workspace.nodes.find((node) => node.id === 'agent-review')?.data.mcpConnections.some((connection) => connection.enabled));

  const removed = removeMcpConnectionFromWorkspace(updated.workspace, 'agent-review', connectionId);
  assert.equal(removed.connectionId, connectionId);
  assert.equal(
    removed.workspace.nodes.find((node) => node.id === 'agent-review')?.data.mcpConnections.some((connection) => connection.id === connectionId),
    false,
  );
});

test('runRecordSchema keeps old persisted run rows readable with new defaults', () => {
  const parsed = runRecordSchema.parse({
    id: 'run-old',
    workspaceId: 'local',
    goal: 'old row',
    status: 'complete',
    startedAt: '2026-06-04T00:00:00.000Z',
    events: [],
  });

  assert.equal(parsed.executionMode, 'dry-run');
  assert.deepEqual(parsed.artifacts, []);
  assert.deepEqual(parsed.memoryWrites, []);
  assert.deepEqual(parsed.errors, []);
});

test('agent schema defaults old rows to disabled sub-agent policy', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const node = workspace.nodes[0];
  const parsed = workspaceSchema.parse({
    ...workspace,
    nodes: [
      {
        ...node,
        data: {
          ...node.data,
          subAgentPolicy: undefined,
        },
      },
    ],
  });

  assert.equal(parsed.nodes[0]?.data.subAgentPolicy.enabled, false);
  assert.equal(parsed.nodes[0]?.data.subAgentPolicy.strategy, 'off');
});

test('saveRun persists run artifacts and memory writes to SQLite', () => {
  const run = runRecordSchema.parse({
    id: `run-persist-${Date.now()}`,
    workspaceId: 'local',
    goal: 'persist run payload',
    status: 'complete',
    executionMode: 'dry-run',
    startedAt: '2026-06-04T00:00:00.000Z',
    events: [],
    artifacts: [
      {
        id: 'artifact-persist',
        runId: 'run-persist',
        kind: 'text',
        name: 'Persisted artifact',
        summary: 'Artifact persisted.',
        createdAt: '2026-06-04T00:00:01.000Z',
        metadata: { surface: 'code' },
      },
    ],
    memoryWrites: [
      {
        id: 'memory-persist',
        runId: 'run-persist',
        nodeId: 'agent-builder',
        storeId: 'workspace-sqlite',
        key: 'persist:test',
        summary: 'Memory persisted.',
        content: 'Full memory payload persisted.',
        artifactIds: ['artifact-persist'],
        sourceEventIds: ['event-persist'],
        createdAt: '2026-06-04T00:00:02.000Z',
        metadata: { characterCount: 30 },
      },
    ],
  });

  saveRun(run);
  const saved = getRun(run.id);
  assert.ok(saved);
  assert.equal(saved.artifacts.length, 1);
  assert.equal(saved.memoryWrites.length, 1);
  assert.equal(saved.artifacts[0]?.metadata?.surface, 'code');
  assert.equal(saved.memoryWrites[0]?.content, 'Full memory payload persisted.');
  assert.deepEqual(saved.memoryWrites[0]?.artifactIds, ['artifact-persist']);
  assert.deepEqual(saved.memoryWrites[0]?.sourceEventIds, ['event-persist']);
});

test('memory write schema captures local store entries for inspection', () => {
  const write = memoryWriteSchema.parse({
    id: 'memory-test',
    runId: 'run-test',
    nodeId: 'agent-builder',
    storeId: 'workspace-sqlite',
    key: 'agent-builder:last-output',
    summary: 'Builder wrote a local memory entry.',
    content: 'Full builder output that can be inspected later.',
    artifactIds: ['artifact-builder-output'],
    createdAt: '2026-06-04T00:00:00.000Z',
    metadata: { providerId: 'vllm', mode: 'real', characterCount: 48 },
  });

  assert.equal(write.storeId, 'workspace-sqlite');
  assert.equal(write.content, 'Full builder output that can be inspected later.');
  assert.deepEqual(write.artifactIds, ['artifact-builder-output']);
  assert.deepEqual(write.sourceEventIds, []);
  assert.equal(write.metadata?.providerId, 'vllm');
});

test('agent execution context recalls recent local memory writes for attached stores', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const builder = workspace.nodes.find((node) => node.id === 'agent-builder');
  assert.ok(builder);

  const context = buildAgentExecutionContext(workspace, builder, [
    {
      id: 'memory-recall',
      runId: 'run-previous',
      nodeId: 'agent-planner',
      storeId: 'workspace-sqlite',
      key: 'agent-planner:previous',
      summary: 'Planner found the user prefers local vLLM and a sparse GUI.',
      createdAt: '2026-06-04T00:00:03.000Z',
    },
    {
      id: 'memory-ignored',
      runId: 'run-previous',
      nodeId: 'agent-review',
      storeId: 'unattached-store',
      key: 'agent-review:previous',
      summary: 'This should not be recalled.',
      createdAt: '2026-06-04T00:00:04.000Z',
    },
  ]);

  assert.ok(context.recalledMemoryWriteIds.includes('memory-recall'));
  assert.equal(context.recalledMemoryWriteIds.includes('memory-ignored'), false);
  assert.ok(context.memorySummaries.some((summary) => /prefers local vLLM/.test(summary)));
  assert.equal(context.memorySummaries.some((summary) => /This should not be recalled/.test(summary)), false);
});

test('agent activity snapshot groups workflow, context, outputs, and memory for one agent', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const run = runRecordSchema.parse({
    id: 'run-activity',
    workspaceId: 'local',
    goal: 'inspect builder activity',
    status: 'complete',
    executionMode: 'real',
    startedAt: '2026-06-04T00:00:00.000Z',
    events: [
      {
        id: 'event-builder-status',
        runId: 'run-activity',
        timestamp: '2026-06-04T00:00:01.000Z',
        level: 'info',
        kind: 'agent-status',
        nodeId: 'agent-builder',
        message: 'Builder running.',
      },
      {
        id: 'event-builder-output',
        runId: 'run-activity',
        timestamp: '2026-06-04T00:00:02.000Z',
        level: 'success',
        kind: 'model-output',
        nodeId: 'agent-builder',
        message: 'Builder produced output.',
      },
      {
        id: 'event-builder-integration-tool',
        runId: 'run-activity',
        timestamp: '2026-06-04T00:00:03.000Z',
        level: 'info',
        kind: 'artifact',
        nodeId: 'agent-builder',
        message: 'Builder ran an integration tool.',
        data: {
          toolResults: [
            {
              id: 'integration-tool-builder',
              connectionId: 'mcp-project-files',
              templateId: 'project-files',
              connectionName: 'Project Files',
              toolName: 'project.files.index',
              status: 'complete',
              summary: 'Project Files indexed the workspace.',
              detail: 'Captured file context.',
              artifactIds: ['artifact-builder'],
            },
          ],
        },
      },
    ],
    artifacts: [
      {
        id: 'artifact-builder',
        runId: 'run-activity',
        nodeId: 'agent-builder',
        kind: 'model-output',
        name: 'Builder output',
        summary: 'A generated artifact.',
        createdAt: '2026-06-04T00:00:02.000Z',
      },
    ],
    memoryWrites: [
      {
        id: 'memory-builder',
        runId: 'run-activity',
        nodeId: 'agent-builder',
        storeId: 'workspace-sqlite',
        key: 'agent-builder:last-output',
        summary: 'Builder wrote memory.',
        createdAt: '2026-06-04T00:00:02.000Z',
      },
    ],
  });

  const snapshot = getAgentActivitySnapshot(workspace, run, 'agent-builder');
  assert.ok(snapshot);
  assert.equal(snapshot.agentLabel, 'Builder');
  assert.equal(snapshot.workflow.providerId, 'vllm');
  assert.ok(snapshot.context.readsFrom.some((channel) => channel.sourceId === 'agent-planner'));
  assert.ok(snapshot.context.writesTo.some((channel) => channel.targetId === 'agent-review'));
  assert.equal(snapshot.context.integrationToolResults[0]?.toolName, 'project.files.index');
  assert.equal(snapshot.context.integrationToolResults[0]?.artifactIds[0], 'artifact-builder');
  assert.equal(snapshot.outputs.artifacts.length, 1);
  assert.equal(snapshot.outputs.modelEvents.length, 1);
  assert.ok(snapshot.memory.stores.some((store) => store.id === 'workspace-sqlite'));
  assert.equal(snapshot.memory.writes[0]?.summary, 'Builder wrote memory.');
});

test('run output bundle exposes final canvas surfaces and per-agent stages', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const run = runRecordSchema.parse({
    id: 'run-output-bundle',
    workspaceId: 'local',
    goal: 'create a final deliverable',
    status: 'complete',
    executionMode: 'real',
    startedAt: '2026-06-04T00:00:00.000Z',
    artifacts: [
      {
        id: 'artifact-builder-output',
        runId: 'run-output-bundle',
        nodeId: 'agent-builder',
        kind: 'model-output',
        name: 'Builder output',
        summary: 'Runnable artifact',
        createdAt: '2026-06-04T00:00:01.000Z',
        metadata: { surface: 'code' },
      },
    ],
    memoryWrites: [
      {
        id: 'memory-builder-output',
        runId: 'run-output-bundle',
        nodeId: 'agent-builder',
        storeId: 'workspace-sqlite',
        key: 'builder:last-output',
        summary: 'Stored implementation summary.',
        createdAt: '2026-06-04T00:00:02.000Z',
      },
    ],
    errors: [],
    events: [
      {
        id: 'event-builder-output',
        runId: 'run-output-bundle',
        timestamp: '2026-06-04T00:00:03.000Z',
        level: 'success',
        kind: 'model-output',
        nodeId: 'agent-builder',
        message: 'Builder completed work.',
      },
      {
        id: 'event-builder-subagents',
        runId: 'run-output-bundle',
        timestamp: '2026-06-04T00:00:04.000Z',
        level: 'info',
        kind: 'handoff',
        nodeId: 'agent-builder',
        message: 'Builder planned temporary sub-agents.',
        data: {
          spawnedSubAgents: [
            {
              id: 'agent-builder-sub-1',
              label: 'Test helper',
              purpose: 'Check the build.',
              status: 'planned',
            },
          ],
        },
      },
    ],
  });

  const bundle = getRunOutputBundle(workspace, run);
  assert.equal(bundle.finalNode.id, 'final-output');
  assert.equal(bundle.finalNode.ready, true);
  assert.ok(bundle.finalNode.surfaces.includes('code'));
  assert.ok(bundle.finalNode.surfaces.includes('memory'));
  assert.match(bundle.finalCanvas.headline, /ready/);
  assert.ok(bundle.finalCanvas.cards.some((card) =>
    card.id === 'final-artifacts' &&
    card.status === 'ready' &&
    card.artifactIds.includes('artifact-builder-output'),
  ));
  assert.ok(bundle.finalCanvas.cards.some((card) =>
    card.id === 'final-memory' &&
    card.memoryWriteIds.includes('memory-builder-output'),
  ));
  assert.ok(bundle.finalCanvas.cards.some((card) =>
    card.id === 'final-workflow' &&
    /Planner -> Researcher -> Builder -> Reviewer/.test(card.detail),
  ));
  assert.ok(bundle.sandbox.enabled);
  assert.equal(bundle.sandbox.root, 'data/artifacts/run-output-bundle');
  assert.ok(bundle.sandbox.surfaces.some((surface) => surface.kind === 'code' && surface.ready));
  assert.ok(bundle.stages.some((stage) =>
    stage.nodeId === 'agent-builder' &&
    stage.artifactIds.includes('artifact-builder-output') &&
    stage.readsFrom.includes('agent-planner') &&
    stage.writesTo.includes('agent-review') &&
    stage.memoryWriteIds.includes('memory-builder-output') &&
    stage.spawnedSubAgents.some((subAgent) => subAgent.label === 'Test helper'),
  ));
});

test('artifact reader only exposes files inside the run artifact directory', () => {
  const originalCwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'agentbuilder-artifacts-'));
  try {
    process.chdir(dir);
    mkdirSync(join(dir, 'data', 'artifacts', 'run-test'), { recursive: true });
    writeFileSync(join(dir, 'data', 'artifacts', 'run-test', 'agent-output.md'), 'hello artifact', 'utf8');
    writeFileSync(join(dir, 'outside.md'), 'nope', 'utf8');
    const run = runRecordSchema.parse({
      id: 'run-test',
      workspaceId: 'local',
      goal: 'artifact test',
      status: 'complete',
      startedAt: '2026-06-04T00:00:00.000Z',
      events: [],
      artifacts: [
        {
          id: 'safe',
          runId: 'run-test',
          nodeId: 'agent-builder',
          kind: 'model-output',
          name: 'Safe output',
          path: join(dir, 'data', 'artifacts', 'run-test', 'agent-output.md'),
          summary: 'safe',
          createdAt: '2026-06-04T00:00:00.000Z',
        },
        {
          id: 'outside',
          runId: 'run-test',
          nodeId: 'agent-builder',
          kind: 'model-output',
          name: 'Outside output',
          path: join(dir, 'outside.md'),
          summary: 'outside',
          createdAt: '2026-06-04T00:00:00.000Z',
        },
      ],
    });

    assert.equal(readRunArtifact(run, 'safe')?.content, 'hello artifact');
    assert.equal(readRunArtifact(run, 'outside'), undefined);
  } finally {
    process.chdir(originalCwd);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('artifact reader returns data URLs for image artifacts', () => {
  const originalCwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'agentbuilder-image-read-'));
  try {
    process.chdir(dir);
    mkdirSync(join(dir, 'data', 'artifacts', 'run-image'), { recursive: true });
    const imagePath = join(dir, 'data', 'artifacts', 'run-image', 'preview.svg');
    writeFileSync(imagePath, '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>', 'utf8');
    const run = runRecordSchema.parse({
      id: 'run-image',
      workspaceId: 'local',
      goal: 'image read',
      status: 'complete',
      startedAt: '2026-06-04T00:00:00.000Z',
      events: [],
      artifacts: [
        {
          id: 'image-preview',
          runId: 'run-image',
          kind: 'file',
          name: 'Preview',
          path: imagePath,
          mimeType: 'image/svg+xml',
          summary: 'preview',
          createdAt: '2026-06-04T00:00:00.000Z',
          metadata: { surface: 'image' },
        },
      ],
    });

    const content = readRunArtifact(run, 'image-preview');
    assert.equal(content?.encoding, 'base64');
    assert.ok(content?.dataUrl?.startsWith('data:image/svg+xml;base64,'));
  } finally {
    process.chdir(originalCwd);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('image canvas artifact marks the final output image surface ready', () => {
  const originalCwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'agentbuilder-image-canvas-'));
  try {
    process.chdir(dir);
    const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
    const run = runRecordSchema.parse({
      id: 'run-image-canvas',
      workspaceId: 'local',
      goal: 'make a visual workflow summary',
      status: 'complete',
      startedAt: '2026-06-04T00:00:00.000Z',
      events: [],
    });
    const artifact = createImageCanvasArtifact(run, {
      title: 'Workflow image canvas',
      prompt: 'Show the final output, local memory, and agent handoffs.',
    });
    const bundle = getRunOutputBundle(workspace, { ...run, artifacts: [artifact] });

    assert.equal(artifact.mimeType, 'image/svg+xml');
    assert.equal(artifact.metadata?.surface, 'image');
    assert.ok(bundle.finalNode.surfaces.includes('image'));
    assert.ok(bundle.sandbox.surfaces.some((surface) => surface.kind === 'image' && surface.ready));
    assert.ok(readRunArtifact({ ...run, artifacts: [artifact] }, artifact.id)?.dataUrl?.startsWith('data:image/svg+xml;base64,'));
  } finally {
    process.chdir(originalCwd);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('code sandbox writes constrained artifacts into the run artifact folder', () => {
  const originalCwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'agentbuilder-sandbox-'));
  try {
    process.chdir(dir);
    const run = runRecordSchema.parse({
      id: 'run-sandbox',
      workspaceId: 'local',
      goal: 'sandbox test',
      status: 'complete',
      startedAt: '2026-06-04T00:00:00.000Z',
      events: [],
      artifacts: [],
      memoryWrites: [],
      errors: [],
    });
    const result = createCodeSandboxArtifacts(run, {
      code: "console.log('hello'); writeJson('analysis', { total: input.values.length }); ({ ok: true })",
      input: { values: [1, 2, 3] },
      label: 'Analysis',
    });

    assert.equal(result.logs[0], 'hello');
    assert.equal(result.artifacts.length, 2);
    assert.ok(result.artifacts.every((artifact) => artifact.metadata?.sandbox === 'code-interpreter'));
    assert.ok(result.artifacts.every((artifact) => artifact.path?.includes(join('data', 'artifacts', 'run-sandbox', 'sandbox'))));
    assert.match(readRunArtifact({ ...run, artifacts: result.artifacts }, result.artifacts[0].id)?.content ?? '', /"total": 3/);
  } finally {
    process.chdir(originalCwd);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('code sandbox blocks obvious host escape capabilities', () => {
  const run = runRecordSchema.parse({
    id: 'run-sandbox-blocked',
    workspaceId: 'local',
    goal: 'sandbox block test',
    status: 'complete',
    startedAt: '2026-06-04T00:00:00.000Z',
    events: [],
  });

  assert.throws(
    () => createCodeSandboxArtifacts(run, { code: "require('node:fs').readFileSync('/etc/passwd', 'utf8')" }),
    /blocked capability/i,
  );
});

test('dry-run adapter reports provider and hardware limitations without throwing', async () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const builder = workspace.nodes.find((node) => node.id === 'agent-builder');
  assert.ok(builder);

  const result = await getDryRunAdapter().invoke({
    goal: 'exercise dry-run fallback',
    agent: builder.data,
    provider: workspace.providers.find((provider) => provider.id === builder.data.modelProviderId),
    upstreamSummaries: [],
    memorySummaries: ['Workspace Memory: sqlite workspace memory; permissions read, write.'],
    integrationSummaries: ['Project Files: files integration; permissions read, search.'],
  });

  assert.equal(result.mode, 'dry-run');
  assert.match(result.text, /Builder/);
  assert.ok(result.limitations.some((item) => item.includes('real local runtime')));
  assert.deepEqual(result.metadata.memorySummaries, ['Workspace Memory: sqlite workspace memory; permissions read, write.']);
  assert.deepEqual(result.metadata.integrationSummaries, ['Project Files: files integration; permissions read, search.']);
});

test('vLLM adapter validates that the requested agent model is served', async () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const builder = workspace.nodes.find((node) => node.id === 'agent-builder');
  assert.ok(builder);
  const originalFetch = globalThis.fetch;
  const originalBaseUrl = process.env.VLLM_BASE_URL;
  process.env.VLLM_BASE_URL = 'http://127.0.0.1:65530/v1';
  invalidateSetupStatusCache();

  try {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ data: [{ id: 'Qwen/Qwen2.5-7B-Instruct' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    const ready = await getAdapter('vllm').canRun({
      goal: 'validate vllm readiness',
      agent: builder.data,
      provider: workspace.providers.find((provider) => provider.id === 'vllm'),
      upstreamSummaries: [],
      memorySummaries: [],
      integrationSummaries: [],
    });

    assert.deepEqual(ready, { ok: true });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalBaseUrl === undefined) {
      delete process.env.VLLM_BASE_URL;
    } else {
      process.env.VLLM_BASE_URL = originalBaseUrl;
    }
    invalidateSetupStatusCache();
  }
});

test('vLLM adapter explains model mismatch before falling back', async () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const builder = workspace.nodes.find((node) => node.id === 'agent-builder');
  assert.ok(builder);
  const originalFetch = globalThis.fetch;
  const originalBaseUrl = process.env.VLLM_BASE_URL;
  process.env.VLLM_BASE_URL = 'http://127.0.0.1:65531/v1';
  invalidateSetupStatusCache();

  try {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ data: [{ id: 'different/local-model' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    const ready = await getAdapter('vllm').canRun({
      goal: 'validate vllm mismatch',
      agent: builder.data,
      provider: workspace.providers.find((provider) => provider.id === 'vllm'),
      upstreamSummaries: [],
      memorySummaries: [],
      integrationSummaries: [],
    });

    assert.equal(ready.ok, false);
    assert.match(ready.ok ? '' : ready.reason, /requested model Qwen\/Qwen2\.5-7B-Instruct is not served/);
    assert.match(ready.ok ? '' : ready.reason, /different\/local-model/);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalBaseUrl === undefined) {
      delete process.env.VLLM_BASE_URL;
    } else {
      process.env.VLLM_BASE_URL = originalBaseUrl;
    }
    invalidateSetupStatusCache();
  }
});

test('setup status exposes human-readable readiness and next actions', () => {
  invalidateSetupStatusCache();
  const status = getSetupStatus();

  assert.equal(typeof status.summary, 'string');
  assert.match(status.access.remoteTunnelCommand, /-L 5173:127\.0\.0\.1:5173/);
  assert.equal(status.access.remoteBrowserUrl, 'http://localhost:5173');
  assert.ok(status.checks.some((check) => check.id === 'vllm'));
  assert.ok(status.checks.some((check) => check.id === 'gpu'));
  assert.ok(Array.isArray(status.nextActions));
  assert.ok(status.commands.some((item) => item.command === 'npm run setup:vllm'));
});

test('setup status reuses short-lived checks until explicitly invalidated', () => {
  invalidateSetupStatusCache();
  const first = getSetupStatus();
  const second = getSetupStatus();
  assert.strictEqual(second, first);

  invalidateSetupStatusCache();
  const third = getSetupStatus();
  assert.notStrictEqual(third, first);
});

test('managed setup services expose only whitelisted local actions', () => {
  const states = listServiceStates();

  assert.deepEqual(states.map((state) => state.id).sort(), ['install-vllm', 'serve-vllm']);
  assert.ok(states.every((state) => ['idle', 'complete', 'running'].includes(state.status)));
  assert.ok(states.some((state) => state.command === 'npm run serve:vllm'));
});

test('secret config exposes status without returning secret values', () => {
  const originalCwd = process.cwd();
  const originalKey = process.env.OPENROUTER_API_KEY;
  const originalGithubKey = process.env.GITHUB_PERSONAL_ACCESS_TOKEN;
  const dir = mkdtempSync(join(tmpdir(), 'agentbuilder-secrets-'));
  try {
    process.chdir(dir);
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.GITHUB_PERSONAL_ACCESS_TOKEN;
    assert.ok(isEditableSecretKey('OPENROUTER_API_KEY'));
    assert.ok(isEditableSecretKey('GITHUB_PERSONAL_ACCESS_TOKEN'));

    const before = getSecretStatus();
    assert.equal(before.keys.find((item) => item.key === 'OPENROUTER_API_KEY')?.configured, false);
    assert.equal(before.keys.find((item) => item.key === 'GITHUB_PERSONAL_ACCESS_TOKEN')?.configured, false);

    const after = saveSecret('OPENROUTER_API_KEY', 'test-secret-value');
    assert.equal(after.keys.find((item) => item.key === 'OPENROUTER_API_KEY')?.configured, true);
    assert.equal(JSON.stringify(after).includes('test-secret-value'), false);

    const mcpAfter = saveSecret('GITHUB_PERSONAL_ACCESS_TOKEN', 'github-secret-value');
    assert.equal(mcpAfter.keys.find((item) => item.key === 'GITHUB_PERSONAL_ACCESS_TOKEN')?.configured, true);
    assert.equal(JSON.stringify(mcpAfter).includes('github-secret-value'), false);
  } finally {
    if (originalKey === undefined) {
      delete process.env.OPENROUTER_API_KEY;
    } else {
      process.env.OPENROUTER_API_KEY = originalKey;
    }
    if (originalGithubKey === undefined) {
      delete process.env.GITHUB_PERSONAL_ACCESS_TOKEN;
    } else {
      process.env.GITHUB_PERSONAL_ACCESS_TOKEN = originalGithubKey;
    }
    process.chdir(originalCwd);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('runtime settings save non-secret local execution values to env', () => {
  const originalCwd = process.cwd();
  const originalMode = process.env.AGENTBUILDER_EXECUTION_MODE;
  const originalBaseUrl = process.env.VLLM_BASE_URL;
  const originalModel = process.env.VLLM_MODEL;
  const dir = mkdtempSync(join(tmpdir(), 'agentbuilder-runtime-'));
  try {
    process.chdir(dir);
    const saved = saveRuntimeSettings({
      executionMode: 'real',
      vllmBaseUrl: 'http://127.0.0.1:8000/v1/',
      vllmModel: 'Qwen/Qwen2.5-7B-Instruct',
    });
    assert.equal(saved.requestedExecutionMode, 'real');
    assert.equal(saved.vllmBaseUrl, 'http://127.0.0.1:8000/v1');
    assert.equal(saved.vllmModel, 'Qwen/Qwen2.5-7B-Instruct');
    assert.equal(getRuntimeEnvironment().requestedExecutionMode, 'real');
  } finally {
    if (originalMode === undefined) {
      delete process.env.AGENTBUILDER_EXECUTION_MODE;
    } else {
      process.env.AGENTBUILDER_EXECUTION_MODE = originalMode;
    }
    if (originalBaseUrl === undefined) {
      delete process.env.VLLM_BASE_URL;
    } else {
      process.env.VLLM_BASE_URL = originalBaseUrl;
    }
    if (originalModel === undefined) {
      delete process.env.VLLM_MODEL;
    } else {
      process.env.VLLM_MODEL = originalModel;
    }
    process.chdir(originalCwd);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('mcp status checks do not launch stdio commands and report safe states', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const planner = workspace.nodes.find((node) => node.id === 'agent-planner');
  assert.ok(planner);
  planner.data.mcpConnections = [
    {
      id: 'stdio-configured',
      name: 'Local Files',
      category: 'files',
      kind: 'stdio',
      command: 'npx -y @modelcontextprotocol/server-filesystem .',
      enabled: true,
      description: 'Configured local MCP command.',
      permissions: ['read'],
      requiredEnvKeys: [],
    },
    {
      id: 'remote-missing',
      name: 'Remote MCP',
      category: 'remote',
      kind: 'http',
      enabled: true,
      description: 'Missing URL.',
      permissions: ['read'],
      requiredEnvKeys: [],
    },
    {
      id: 'disabled',
      name: 'Disabled MCP',
      category: 'custom',
      kind: 'stdio',
      command: 'echo should-not-run',
      enabled: false,
      description: 'Disabled connection.',
      permissions: ['read'],
      requiredEnvKeys: [],
    },
    {
      id: 'github-missing',
      name: 'GitHub',
      category: 'code',
      kind: 'stdio',
      command: 'npx -y @modelcontextprotocol/server-github',
      enabled: true,
      description: 'GitHub connection.',
      permissions: ['read'],
      requiredEnvKeys: ['AGENTBUILDER_TEST_MISSING_GITHUB_TOKEN'],
    },
  ];

  const statuses = getMcpConnectionStatuses(workspace);
  assert.equal(statuses.find((status) => status.connectionId === 'stdio-configured')?.status, 'configured');
  assert.equal(statuses.find((status) => status.connectionId === 'remote-missing')?.status, 'missing-config');
  assert.equal(statuses.find((status) => status.connectionId === 'disabled')?.status, 'disabled');
  assert.equal(statuses.find((status) => status.connectionId === 'github-missing')?.status, 'missing-config');
  assert.match(statuses.find((status) => status.connectionId === 'github-missing')?.detail ?? '', /AGENTBUILDER_TEST_MISSING_GITHUB_TOKEN/);
});

test('workspace diagnostics summarize run readiness for GUI users', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const diagnostics = getWorkspaceDiagnostics(workspace, getMcpConnectionStatuses(workspace));
  assert.equal(diagnostics.ready, true);
  assert.ok(diagnostics.checks.some((check) => check.id === 'goal' && check.status === 'ready'));

  const blocked = getWorkspaceDiagnostics({ ...workspace, objective: '' }, getMcpConnectionStatuses(workspace));
  assert.equal(blocked.ready, false);
  assert.ok(blocked.checks.some((check) => check.id === 'goal' && check.status === 'blocked'));
});

test('workspace workflow guide turns setup and diagnostics into direct next actions', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const diagnostics = getWorkspaceDiagnostics(workspace, getMcpConnectionStatuses(workspace));
  const setup = getSetupStatus();
  const workflowGuide = getWorkspaceWorkflowGuide(workspace, setup, diagnostics);

  assert.equal(workflowGuide.steps.length, 5);
  assert.ok(workflowGuide.steps.some((step) => step.id === 'goal' && step.status === 'done'));
  assert.equal(workflowGuide.steps.at(-1)?.id, 'run');
  assert.ok(workflowGuide.steps.every((step) => step.target !== 'setup' && step.target !== 'runtime'));
  assert.equal(workflowGuide.steps.find((step) => step.id === 'runtime')?.target, 'profile');
  assert.equal(workflowGuide.steps.find((step) => step.id === 'runtime')?.label, 'Optional real execution');
  assert.equal(workflowGuide.steps.find((step) => step.id === 'runtime')?.actionLabel, undefined);
  assert.equal(workflowGuide.steps.find((step) => step.id === 'runtime')?.status, 'done');
  assert.equal(workflowGuide.steps.find((step) => step.id === 'run')?.status, 'current');
  assert.deepEqual(getWorkspaceQuickstart(workspace, setup, diagnostics), workflowGuide);

  const sparse = workspaceSchema.parse({ ...workspace, nodes: [workspace.nodes[0]], edges: [] });
  const sparseWorkflowGuide = getWorkspaceWorkflowGuide(sparse, setup, getWorkspaceDiagnostics(sparse, getMcpConnectionStatuses(sparse)));
  assert.equal(sparseWorkflowGuide.steps.find((step) => step.id === 'template')?.actionLabel, 'Build canvas');
  assert.match(sparseWorkflowGuide.steps.find((step) => step.id === 'template')?.detail ?? '', /Add an agent|connect/i);

  const blocked = getWorkspaceWorkflowGuide({ ...workspace, objective: '' }, setup, getWorkspaceDiagnostics({ ...workspace, objective: '' }, getMcpConnectionStatuses(workspace)));
  assert.equal(blocked.readyToRun, false);
  assert.equal(blocked.steps[0]?.status, 'current');
  assert.equal(blocked.steps[0]?.target, 'project');
});

test('workbench setup guide presents simple execution choices without runtime plumbing', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const runtime = getRuntimeEnvironment();
  const setup = getSetupStatus();
  const secrets = getSecretStatus();
  const guide = getWorkbenchSetupGuide(workspace, runtime, setup, secrets);

  assert.equal(guide.options.length, 3);
  assert.deepEqual(guide.options.map((option) => option.id), ['preview', 'local-qwen', 'api-keys']);
  assert.ok(guide.options.some((option) => option.id === guide.recommendedOptionId && option.primary));
  assert.ok(guide.options.find((option) => option.id === 'preview')?.status === 'ready');
  assert.ok(guide.notes.every((note) => !/ollama/i.test(note)));
});

test('workbench summary gives the dashboard a plain readiness contract', () => {
  const workspace = createSeedWorkspace('2026-06-04T00:00:00.000Z');
  const setup = getSetupStatus();
  const diagnostics = getWorkspaceDiagnostics(workspace, getMcpConnectionStatuses(workspace));
  const workflowGuide = getWorkspaceWorkflowGuide(workspace, setup, diagnostics);
  const visibility = getWorkspaceVisibilityMap(workspace);
  const run = runRecordSchema.parse({
    id: 'run-summary-contract',
    workspaceId: 'local',
    goal: workspace.objective,
    status: 'complete',
    startedAt: '2026-06-04T00:00:00.000Z',
    artifacts: [
      {
        id: 'artifact-summary',
        runId: 'run-summary-contract',
        nodeId: 'agent-builder',
        kind: 'model-output',
        name: 'Builder output',
        summary: 'Summary artifact.',
        createdAt: '2026-06-04T00:00:01.000Z',
      },
    ],
    memoryWrites: [
      {
        id: 'memory-summary',
        runId: 'run-summary-contract',
        nodeId: 'agent-builder',
        storeId: 'workspace-sqlite',
        key: 'builder:summary',
        summary: 'Stored summary.',
        createdAt: '2026-06-04T00:00:02.000Z',
      },
    ],
    events: [],
  });

  const summary = getWorkbenchSummary(workspace, visibility, setup, diagnostics, workflowGuide, run);

  assert.equal(summary.cards.length, 6);
  assert.doesNotMatch(summary.detail, /slash|command|setup tab|runtime tab/i);
  assert.equal(summary.counts.agents, workspace.nodes.length);
  assert.equal(summary.counts.channels, visibility.channels.length);
  assert.equal(summary.counts.artifacts, 1);
  assert.equal(summary.counts.memoryWrites, 1);
  assert.equal(summary.cards.find((card) => card.id === 'goal')?.status, 'ready');
  assert.equal(summary.cards.find((card) => card.id === 'runtime')?.actionTarget, 'profile');
  assert.match(summary.cards.find((card) => card.id === 'integrations')?.detail ?? '', /integration/i);
  assert.equal(summary.cards.find((card) => card.id === 'outputs')?.actionTarget, 'outputs');
});
