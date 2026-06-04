import cors from '@fastify/cors';
import Fastify from 'fastify';
import { z } from 'zod';
import { workspaceSchema } from '../shared/orchestration';
import { applyCommand } from './commands';
import { getRun, getWorkspace, listRuns, saveWorkspace } from './db';
import { startRun } from './runner';

const server = Fastify({ logger: false });

await server.register(cors, {
  origin: true,
});

server.get('/api/health', async () => ({ ok: true, service: 'agentbuilder-local-api' }));

server.get('/api/workspaces/local', async () => getWorkspace('local'));

server.put('/api/workspaces/local', async (request) => {
  const workspace = workspaceSchema.parse(request.body);
  return saveWorkspace({ ...workspace, id: 'local' });
});

server.post('/api/commands', async (request) => {
  const body = z.object({ command: z.string().min(1) }).parse(request.body);
  const workspace = getWorkspace('local');
  const result = applyCommand(workspace, body.command);

  if (result.kind === 'run') {
    const run = startRun('local', result.goal);
    return { message: result.message, run, workspace: getWorkspace('local') };
  }

  const saved = saveWorkspace(result.workspace);
  return { message: result.message, workspace: saved };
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
