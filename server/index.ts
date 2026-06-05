import cors from '@fastify/cors';
import Fastify from 'fastify';
import { z } from 'zod';
import { agentDataSchema, applyGuidedCanvasActionToWorkspace, applyMcpConnectionTemplateToWorkspace, applyMemoryStoreAccessToWorkspace, applyWorkflowPresetToWorkspace, createWorkflowPresetGraph, getAgentActivitySnapshot, getAgentJobCard, getAgentJobCards, getAgentMcpRecommendations, getAgentWorkflowDirectory, getAgentWorkflowLens, getCanvasVisibilityLens, getConnectionHandoffCard, getConnectionHandoffCards, getGuidedCanvasActions, getPlainWorkflowBrief, getRunOutputBundle, getSimpleWorkflowTimeline, getWorkflowPipelineGuide, getWorkflowPipelineGuides, getWorkspaceGuidance, getWorkspaceIntegrationDirectory, getWorkspaceMemoryDirectory, getWorkspaceMemoryRouting, getWorkspaceModelDirectory, getWorkspaceStorageDirectory, getWorkspaceTimelineDirectory, getWorkspaceVisibilityMap, getWorkspaceWorkflowMap, mcpConnectionSchema, mcpConnectionTemplates, removeMcpConnectionFromWorkspace, updateAgentInWorkspace, updateMcpConnectionInWorkspace, updateWorkspaceObjective, workflowPresetIds, workflowTemplates, workspaceSchema } from '../shared/orchestration';
import { readRunArtifact } from './artifacts';
import { applyRuntimeProviderStatus, getRuntimeEnvironment, getSecretStatus, getSetupStatus, isEditableSecretKey, saveRuntimeSettings, saveSecret } from './config';
import { executeCodeSandbox } from './codeSandbox';
import { applyWorkflowSnapshot, createWorkflowSnapshot, getRun, getWorkspace, getWorkflowSnapshot, listMemoryEntries, listRuns, listWorkflowSnapshots, saveWorkspace } from './db';
import { createImageCanvas } from './imageCanvas';
import { getServiceState, listServiceStates, startService, stopService } from './localServices';
import { getMcpConnectionStatuses } from './mcpStatus';
import { cancelRun, resumeRun, startRun } from './runner';
import { getWorkbenchSetupGuide } from './workbenchSetupGuide';
import { getWorkbenchSummary } from './workbenchSummary';
import { getWorkspaceDiagnostics } from './workspaceDiagnostics';
import { getWorkspaceWorkflowGuide } from './workflowGuide';

const server = Fastify({ logger: false });

await server.register(cors, {
  origin: true,
});

server.get('/api/health', async () => ({ ok: true, service: 'agentbuilder-local-api' }));

server.get('/api/config/runtime', async () => getRuntimeEnvironment());

server.put('/api/config/runtime', async (request) => {
  const body = z
    .object({
      executionMode: z.enum(['dry-run', 'real']),
      vllmBaseUrl: z.string(),
      vllmModel: z.string(),
    })
    .parse(request.body);
  return saveRuntimeSettings(body);
});

server.get('/api/config/setup', async () => getSetupStatus());

server.get('/api/config/secrets', async () => getSecretStatus());

server.put('/api/config/secrets/:key', async (request, reply) => {
  const params = z.object({ key: z.string() }).parse(request.params);
  if (!isEditableSecretKey(params.key)) {
    return reply.code(400).send({ error: 'Unsupported secret key' });
  }
  const body = z.object({ value: z.string() }).parse(request.body);
  return saveSecret(params.key, body.value);
});

server.get('/api/services', async () => listServiceStates());

server.get('/api/services/:id', async (request, reply) => {
  const params = z.object({ id: z.enum(['install-vllm', 'serve-vllm']) }).parse(request.params);
  return reply.send(getServiceState(params.id));
});

server.post('/api/services/:id/start', async (request, reply) => {
  const params = z.object({ id: z.enum(['install-vllm', 'serve-vllm']) }).parse(request.params);
  return reply.send(startService(params.id));
});

server.post('/api/services/:id/stop', async (request, reply) => {
  const params = z.object({ id: z.enum(['install-vllm', 'serve-vllm']) }).parse(request.params);
  return reply.send(stopService(params.id));
});

server.get('/api/templates/workflows', async () => workflowTemplates);

server.get('/api/templates/workflows/guides', async () => {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return getWorkflowPipelineGuides(workspace.providers);
});

server.get('/api/templates/workflows/:id/guide', async (request, reply) => {
  const params = z.object({ id: z.enum(workflowPresetIds) }).safeParse(request.params);
  if (!params.success) {
    return reply.code(400).send({ error: 'Unsupported workflow template' });
  }
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return reply.send(getWorkflowPipelineGuide(params.data.id, workspace.providers));
});

server.get('/api/templates/workflows/:id', async (request, reply) => {
  const params = z.object({ id: z.enum(workflowPresetIds) }).safeParse(request.params);
  if (!params.success) {
    return reply.code(400).send({ error: 'Unsupported workflow template' });
  }
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  const graph = createWorkflowPresetGraph(params.data.id, workspace.providers);
  return reply.send(graph);
});

server.post('/api/templates/workflows/:id/apply', async (request, reply) => {
  const params = z.object({ id: z.enum(workflowPresetIds) }).safeParse(request.params);
  if (!params.success) {
    return reply.code(400).send({ error: 'Unsupported workflow template' });
  }
  const workspace = getWorkspace('local');
  const saved = saveWorkspace(applyWorkflowPresetToWorkspace(workspace, params.data.id));
  return reply.send(applyRuntimeProviderStatus(saved));
});

server.get('/api/workspaces/local', async () => applyRuntimeProviderStatus(getWorkspace('local')));

server.get('/api/workspaces/local/mcp-status', async () => getMcpConnectionStatuses(getWorkspace('local')));

server.get('/api/workspaces/local/integration-directory', async () => {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return getWorkspaceIntegrationDirectory(workspace, getMcpConnectionStatuses(workspace));
});

server.get('/api/workspaces/local/model-directory', async () => {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return getWorkspaceModelDirectory(workspace);
});

server.get('/api/workspaces/local/timeline-directory', async () => {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return getWorkspaceTimelineDirectory(workspace, listRuns('local')[0]);
});

server.get('/api/integrations/mcp-store', async () => mcpConnectionTemplates);

server.get('/api/workspaces/local/diagnostics', async () => {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return getWorkspaceDiagnostics(workspace, getMcpConnectionStatuses(workspace));
});

function getLocalWorkflowGuide() {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  const mcpStatuses = getMcpConnectionStatuses(workspace);
  return getWorkspaceWorkflowGuide(workspace, getSetupStatus(), getWorkspaceDiagnostics(workspace, mcpStatuses));
}

server.get('/api/workspaces/local/workflow-guide', async () => {
  return getLocalWorkflowGuide();
});

server.get('/api/workspaces/local/quickstart', async () => {
  return getLocalWorkflowGuide();
});

server.get('/api/workspaces/local/visibility-map', async () => {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return getWorkspaceVisibilityMap(workspace);
});

server.get('/api/workspaces/local/memory-routing', async () => {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return getWorkspaceMemoryRouting(workspace, listMemoryEntries('local'));
});

server.get('/api/workspaces/local/memory-directory', async () => {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return getWorkspaceMemoryDirectory(workspace, listMemoryEntries('local'));
});

server.get('/api/workspaces/local/storage-directory', async () => {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return getWorkspaceStorageDirectory(workspace, listRuns('local'), listMemoryEntries('local'), listWorkflowSnapshots().length);
});

server.patch('/api/workspaces/local/objective', async (request) => {
  const body = z.object({ objective: z.string().max(4000) }).parse(request.body ?? {});
  const result = updateWorkspaceObjective(getWorkspace('local'), body.objective);
  const saved = saveWorkspace(result.workspace);
  return {
    ...result,
    workspace: applyRuntimeProviderStatus(saved),
  };
});

server.patch('/api/workspaces/local/agents/:nodeId', async (request, reply) => {
  const params = z.object({ nodeId: z.string() }).parse(request.params);
  const patch = agentDataSchema.partial().parse(request.body ?? {});
  try {
    const result = updateAgentInWorkspace(getWorkspace('local'), params.nodeId, patch);
    const saved = saveWorkspace(result.workspace);
    return reply.send({
      ...result,
      workspace: applyRuntimeProviderStatus(saved),
    });
  } catch (error) {
    return reply.code(404).send({ error: error instanceof Error ? error.message : 'Unable to update agent' });
  }
});

server.post('/api/workspaces/local/agents/:nodeId/memory/:storeId/access', async (request, reply) => {
  const params = z.object({ nodeId: z.string(), storeId: z.string() }).parse(request.params);
  const body = z
    .object({ action: z.enum(['attach', 'detach', 'toggle']).default('toggle') })
    .default({ action: 'toggle' })
    .parse(request.body ?? {});
  try {
    const result = applyMemoryStoreAccessToWorkspace(getWorkspace('local'), params.nodeId, params.storeId, body.action);
    const saved = saveWorkspace(result.workspace);
    return reply.send({
      ...result,
      workspace: applyRuntimeProviderStatus(saved),
    });
  } catch (error) {
    return reply.code(404).send({ error: error instanceof Error ? error.message : 'Unable to update memory access' });
  }
});

server.get('/api/workspaces/local/plain-brief', async () => {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return getPlainWorkflowBrief(workspace);
});

server.get('/api/workspaces/local/guided-actions', async () => {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return getGuidedCanvasActions(workspace);
});

server.post('/api/workspaces/local/guided-actions/:id/apply', async (request, reply) => {
  const params = z.object({ id: z.enum(['add-agent', 'connect-agents', 'add-memory', 'add-integration']) }).safeParse(request.params);
  if (!params.success) {
    return reply.code(400).send({ error: 'Unsupported guided action' });
  }
  const body = z
    .object({
      nodeId: z.string().optional(),
      templateId: z.string().optional(),
    })
    .default({})
    .parse(request.body ?? {});
  const result = applyGuidedCanvasActionToWorkspace(getWorkspace('local'), params.data.id, body);
  const saved = saveWorkspace(result.workspace);
  return reply.send({
    ...result,
    workspace: applyRuntimeProviderStatus(saved),
  });
});

server.get('/api/workspaces/local/canvas-lens', async () => {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return getCanvasVisibilityLens(workspace);
});

server.get('/api/workspaces/local/workflow-map', async () => {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return getWorkspaceWorkflowMap(workspace, listRuns('local')[0]);
});

server.get('/api/workspaces/local/agent-job-cards', async () => {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return getAgentJobCards(workspace, listRuns('local')[0]);
});

server.get('/api/workspaces/local/agent-directory', async () => {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return getAgentWorkflowDirectory(workspace, listRuns('local')[0]);
});

server.get('/api/workspaces/local/connection-cards', async () => {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return getConnectionHandoffCards(workspace);
});

server.get('/api/workspaces/local/timeline', async () => {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return getSimpleWorkflowTimeline(workspace);
});

server.get('/api/workspaces/local/connections/:edgeId/card', async (request, reply) => {
  const params = z.object({ edgeId: z.string() }).parse(request.params);
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  const card = getConnectionHandoffCard(workspace, params.edgeId);
  if (!card) {
    return reply.code(404).send({ error: 'Connection not found' });
  }
  return card;
});

server.get('/api/workspaces/local/agents/:nodeId/job-card', async (request, reply) => {
  const params = z.object({ nodeId: z.string() }).parse(request.params);
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  const card = getAgentJobCard(workspace, params.nodeId, listRuns('local')[0]);
  if (!card) {
    return reply.code(404).send({ error: 'Agent not found' });
  }
  return card;
});

server.get('/api/workspaces/local/agents/:nodeId/lens', async (request, reply) => {
  const params = z.object({ nodeId: z.string() }).parse(request.params);
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  const lens = getAgentWorkflowLens(workspace, params.nodeId);
  if (!lens) {
    return reply.code(404).send({ error: 'Agent not found' });
  }
  return lens;
});

server.get('/api/workspaces/local/agents/:nodeId/integration-recommendations', async (request) => {
  const params = z.object({ nodeId: z.string() }).parse(request.params);
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return getAgentMcpRecommendations(workspace, params.nodeId);
});

server.post('/api/workspaces/local/agents/:nodeId/mcp-connections/:templateId/attach', async (request, reply) => {
  const params = z.object({ nodeId: z.string(), templateId: z.string() }).parse(request.params);
  try {
    const result = applyMcpConnectionTemplateToWorkspace(getWorkspace('local'), params.nodeId, params.templateId);
    const saved = saveWorkspace(result.workspace);
    return reply.send({
      ...result,
      workspace: applyRuntimeProviderStatus(saved),
    });
  } catch (error) {
    return reply.code(404).send({ error: error instanceof Error ? error.message : 'Unable to attach integration' });
  }
});

server.patch('/api/workspaces/local/agents/:nodeId/mcp-connections/:connectionId', async (request, reply) => {
  const params = z.object({ nodeId: z.string(), connectionId: z.string() }).parse(request.params);
  const patch = mcpConnectionSchema.partial().omit({ id: true }).parse(request.body ?? {});
  try {
    const result = updateMcpConnectionInWorkspace(getWorkspace('local'), params.nodeId, params.connectionId, patch);
    const saved = saveWorkspace(result.workspace);
    return reply.send({
      ...result,
      workspace: applyRuntimeProviderStatus(saved),
    });
  } catch (error) {
    return reply.code(404).send({ error: error instanceof Error ? error.message : 'Unable to update integration' });
  }
});

server.delete('/api/workspaces/local/agents/:nodeId/mcp-connections/:connectionId', async (request, reply) => {
  const params = z.object({ nodeId: z.string(), connectionId: z.string() }).parse(request.params);
  try {
    const result = removeMcpConnectionFromWorkspace(getWorkspace('local'), params.nodeId, params.connectionId);
    const saved = saveWorkspace(result.workspace);
    return reply.send({
      ...result,
      workspace: applyRuntimeProviderStatus(saved),
    });
  } catch (error) {
    return reply.code(404).send({ error: error instanceof Error ? error.message : 'Unable to remove integration' });
  }
});

server.get('/api/workspaces/local/guidance', async () => {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return getWorkspaceGuidance(workspace);
});

server.get('/api/workspaces/local/summary', async () => {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  const mcpStatuses = getMcpConnectionStatuses(workspace);
  const diagnostics = getWorkspaceDiagnostics(workspace, mcpStatuses);
  const setup = getSetupStatus();
  const workflowGuide = getWorkspaceWorkflowGuide(workspace, setup, diagnostics);
  const visibility = getWorkspaceVisibilityMap(workspace);
  return getWorkbenchSummary(workspace, visibility, setup, diagnostics, workflowGuide, listRuns('local')[0]);
});

server.get('/api/workspaces/local/setup-guide', async () => {
  const workspace = applyRuntimeProviderStatus(getWorkspace('local'));
  return getWorkbenchSetupGuide(workspace, getRuntimeEnvironment(), getSetupStatus(), getSecretStatus());
});

server.get('/api/workspaces/local/memory-entries', async () => listMemoryEntries('local'));

server.get('/api/workflows', async () => listWorkflowSnapshots());

server.post('/api/workflows', async (request) => {
  const body = z.object({ name: z.string().max(120).optional() }).parse(request.body ?? {});
  return createWorkflowSnapshot(getWorkspace('local'), body.name);
});

server.get('/api/workflows/:id', async (request, reply) => {
  const params = z.object({ id: z.string() }).parse(request.params);
  const snapshot = getWorkflowSnapshot(params.id);
  if (!snapshot) {
    return reply.code(404).send({ error: 'Workflow not found' });
  }
  return snapshot;
});

server.post('/api/workflows/:id/open', async (request, reply) => {
  const params = z.object({ id: z.string() }).parse(request.params);
  const workspace = applyWorkflowSnapshot(params.id);
  if (!workspace) {
    return reply.code(404).send({ error: 'Workflow not found' });
  }
  return applyRuntimeProviderStatus(workspace);
});

server.put('/api/workspaces/local', async (request) => {
  const workspace = workspaceSchema.parse(request.body);
  return saveWorkspace({ ...workspace, id: 'local' });
});

server.post('/api/runs', async (request) => {
  const body = z.object({ goal: z.string().min(1) }).parse(request.body);
  return startRun('local', body.goal);
});

server.get('/api/runs', async () => listRuns('local'));

server.get('/api/runs/:id', async (request, reply) => {
  const params = z.object({ id: z.string() }).parse(request.params);
  const run = getRun(params.id);
  if (!run) {
    return reply.code(404).send({ error: 'Run not found' });
  }
  return run;
});

server.get('/api/runs/:id/artifacts/:artifactId', async (request, reply) => {
  const params = z.object({ id: z.string(), artifactId: z.string() }).parse(request.params);
  const run = getRun(params.id);
  if (!run) {
    return reply.code(404).send({ error: 'Run not found' });
  }
  const content = readRunArtifact(run, params.artifactId);
  if (!content) {
    return reply.code(404).send({ error: 'Artifact not found' });
  }
  return content;
});

server.get('/api/runs/:id/output-bundle', async (request, reply) => {
  const params = z.object({ id: z.string() }).parse(request.params);
  const run = getRun(params.id);
  if (!run) {
    return reply.code(404).send({ error: 'Run not found' });
  }
  const workspace = applyRuntimeProviderStatus(getWorkspace(run.workspaceId));
  return getRunOutputBundle(workspace, run);
});

server.get('/api/runs/:id/timeline', async (request, reply) => {
  const params = z.object({ id: z.string() }).parse(request.params);
  const run = getRun(params.id);
  if (!run) {
    return reply.code(404).send({ error: 'Run not found' });
  }
  const workspace = applyRuntimeProviderStatus(getWorkspace(run.workspaceId));
  return getSimpleWorkflowTimeline(workspace, run);
});

server.post('/api/runs/:id/sandbox/code', async (request, reply) => {
  const params = z.object({ id: z.string() }).parse(request.params);
  const body = z
    .object({
      code: z.string().min(1).max(20_000),
      input: z.unknown().optional(),
      label: z.string().max(80).optional(),
    })
    .parse(request.body);
  try {
    const result = executeCodeSandbox(params.id, body);
    if (!result) {
      return reply.code(404).send({ error: 'Run not found' });
    }
    return result;
  } catch (error) {
    return reply.code(400).send({ error: (error as Error).message });
  }
});

server.post('/api/runs/:id/sandbox/image-canvas', async (request, reply) => {
  const params = z.object({ id: z.string() }).parse(request.params);
  const body = z
    .object({
      prompt: z.string().min(1).max(2_000),
      title: z.string().max(80).optional(),
    })
    .parse(request.body);
  try {
    const result = createImageCanvas(params.id, body);
    if (!result) {
      return reply.code(404).send({ error: 'Run not found' });
    }
    return result;
  } catch (error) {
    return reply.code(400).send({ error: (error as Error).message });
  }
});

server.get('/api/runs/:id/agents/:nodeId/activity', async (request, reply) => {
  const params = z.object({ id: z.string(), nodeId: z.string() }).parse(request.params);
  const run = getRun(params.id);
  if (!run) {
    return reply.code(404).send({ error: 'Run not found' });
  }
  const workspace = applyRuntimeProviderStatus(getWorkspace(run.workspaceId));
  const activity = getAgentActivitySnapshot(workspace, run, params.nodeId);
  if (!activity) {
    return reply.code(404).send({ error: 'Agent not found' });
  }
  return activity;
});

server.post('/api/runs/:id/cancel', async (request, reply) => {
  const params = z.object({ id: z.string() }).parse(request.params);
  const run = cancelRun(params.id);
  if (!run) {
    return reply.code(404).send({ error: 'Run not found' });
  }
  return run;
});

server.post('/api/runs/:id/resume', async (request, reply) => {
  const params = z.object({ id: z.string() }).parse(request.params);
  const run = resumeRun(params.id);
  if (!run) {
    return reply.code(404).send({ error: 'Run not found' });
  }
  return run;
});

const port = Number(process.env.AGENTBUILDER_API_PORT ?? 8787);
const host = process.env.AGENTBUILDER_API_HOST ?? '127.0.0.1';

server
  .listen({ port, host })
  .then(() => {
    server.log.info(`AgentBuilder API listening on http://${host}:${port}`);
  })
  .catch((error) => {
    server.log.error(error);
    process.exit(1);
  });
