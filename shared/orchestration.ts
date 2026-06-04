import { z } from 'zod';

export const agentStatuses = ['idle', 'queued', 'running', 'waiting', 'complete', 'failed'] as const;
export const providerKinds = ['api', 'local', 'router'] as const;
export const memoryKinds = ['sqlite', 'vector', 'file', 'ephemeral'] as const;
export const memoryScopes = ['workspace', 'agent', 'run', 'project'] as const;
export const channelKinds = ['context', 'handoff', 'artifact', 'critique', 'approval'] as const;

export type AgentStatus = (typeof agentStatuses)[number];
export type ProviderKind = (typeof providerKinds)[number];
export type MemoryKind = (typeof memoryKinds)[number];
export type MemoryScope = (typeof memoryScopes)[number];
export type ChannelKind = (typeof channelKinds)[number];

export const modelProviderSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(providerKinds),
  description: z.string(),
  baseUrl: z.string().optional(),
  envKey: z.string().optional(),
  requiresApiKey: z.boolean(),
  requiresGpu: z.boolean(),
  status: z.enum(['ready', 'needs-key', 'needs-gpu', 'planned']),
  models: z.array(z.string()),
});

export const memoryStoreSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(memoryKinds),
  scope: z.enum(memoryScopes),
  description: z.string(),
  permissions: z.array(z.enum(['read', 'write', 'summarize', 'retrieve'])),
  retention: z.string(),
});

export const agentDataSchema = z.object({
  label: z.string(),
  role: z.string(),
  purpose: z.string(),
  goal: z.string(),
  modelProviderId: z.string(),
  modelName: z.string(),
  modelMode: z.enum(['closed-api', 'open-router', 'local-open-source']),
  requiresGpu: z.boolean(),
  status: z.enum(agentStatuses),
  memoryAccess: z.array(z.string()),
  tools: z.array(z.string()),
  contextPolicy: z.string(),
  lifecycle: z.enum(['persistent', 'ephemeral', 'on-demand']),
  parallelism: z.number().int().min(1).max(32),
});

export const graphNodeSchema = z.object({
  id: z.string(),
  type: z.literal('agent'),
  position: z.object({ x: z.number(), y: z.number() }),
  data: agentDataSchema,
});

export const graphEdgeSchema = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  type: z.string().optional(),
  animated: z.boolean().optional(),
  label: z.string().optional(),
  data: z.object({
    channel: z.enum(channelKinds),
    payload: z.string(),
    guard: z.string(),
  }),
});

export const workspaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  objective: z.string(),
  description: z.string(),
  providers: z.array(modelProviderSchema),
  memoryStores: z.array(memoryStoreSchema),
  nodes: z.array(graphNodeSchema),
  edges: z.array(graphEdgeSchema),
  commandSuggestions: z.array(z.string()),
  updatedAt: z.string(),
});

export const runEventSchema = z.object({
  id: z.string(),
  runId: z.string(),
  timestamp: z.string(),
  level: z.enum(['info', 'success', 'warning', 'error']),
  nodeId: z.string().optional(),
  message: z.string(),
});

export const runRecordSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  goal: z.string(),
  status: z.enum(['queued', 'running', 'complete', 'failed', 'cancelled']),
  startedAt: z.string(),
  finishedAt: z.string().optional(),
  events: z.array(runEventSchema),
});

export type ModelProvider = z.infer<typeof modelProviderSchema>;
export type MemoryStore = z.infer<typeof memoryStoreSchema>;
export type AgentData = z.infer<typeof agentDataSchema>;
export type GraphNode = z.infer<typeof graphNodeSchema>;
export type GraphEdge = z.infer<typeof graphEdgeSchema>;
export type Workspace = z.infer<typeof workspaceSchema>;
export type RunEvent = z.infer<typeof runEventSchema>;
export type RunRecord = z.infer<typeof runRecordSchema>;

export const defaultProviders: ModelProvider[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    kind: 'api',
    description: 'Closed API models for reliable reasoning, coding, tool use, and multimodal workflows.',
    envKey: 'OPENAI_API_KEY',
    requiresApiKey: true,
    requiresGpu: false,
    status: 'needs-key',
    models: ['gpt-4.1', 'gpt-4.1-mini', 'o4-mini'],
  },
  {
    id: 'google',
    name: 'Google Gemini',
    kind: 'api',
    description: 'Closed API models for fast multimodal and long-context agents.',
    envKey: 'GOOGLE_API_KEY',
    requiresApiKey: true,
    requiresGpu: false,
    status: 'needs-key',
    models: ['gemini-2.0-flash', 'gemini-1.5-pro'],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    kind: 'router',
    description: 'General-purpose routing layer for mixing many hosted open and closed models.',
    envKey: 'OPENROUTER_API_KEY',
    baseUrl: 'https://openrouter.ai/api/v1',
    requiresApiKey: true,
    requiresGpu: false,
    status: 'needs-key',
    models: ['anthropic/claude-3.5-sonnet', 'meta-llama/llama-3.1-70b-instruct', 'qwen/qwen-2.5-72b-instruct'],
  },
  {
    id: 'ollama',
    name: 'Ollama Local',
    kind: 'local',
    description: 'Local open-source model runtime for Qwen, Llama, Mistral, and similar models.',
    baseUrl: 'http://localhost:11434',
    requiresApiKey: false,
    requiresGpu: true,
    status: 'needs-gpu',
    models: ['qwen2.5:7b', 'llama3.1:8b', 'mistral:7b'],
  },
];

export const defaultMemoryStores: MemoryStore[] = [
  {
    id: 'workspace-sqlite',
    name: 'Workspace Memory',
    kind: 'sqlite',
    scope: 'workspace',
    description: 'Durable structured memory for agents, graph versions, run logs, and user decisions.',
    permissions: ['read', 'write', 'summarize'],
    retention: 'Until explicitly cleared',
  },
  {
    id: 'retrieval-vault',
    name: 'Retrieval Vault',
    kind: 'vector',
    scope: 'project',
    description: 'Pluggable vector memory for research corpora, SaaS docs, RL logs, and VLM artifacts.',
    permissions: ['read', 'write', 'retrieve'],
    retention: 'Project scoped',
  },
  {
    id: 'scratchpad',
    name: 'Run Scratchpad',
    kind: 'ephemeral',
    scope: 'run',
    description: 'Temporary memory for spawned sub-agents and interpreter sessions.',
    permissions: ['read', 'write'],
    retention: 'Deleted when the run finishes',
  },
];

export function createSeedWorkspace(now = new Date().toISOString()): Workspace {
  return {
    id: 'local',
    name: 'AgentBuilder Local',
    objective: 'Design a multi-purpose agent orchestration system that can run locally first and later move to managed cloud execution.',
    description:
      'A visual command-driven workspace for composing persistent agents, temporary sub-agents, memory access, model providers, tools, and context-sharing policies.',
    providers: defaultProviders,
    memoryStores: defaultMemoryStores,
    nodes: [
      {
        id: 'agent-planner',
        type: 'agent',
        position: { x: 40, y: 120 },
        data: {
          label: 'Planner',
          role: 'Goal decomposer',
          purpose: 'Turn a user goal into a graph-aware execution plan and spawn temporary specialists when needed.',
          goal: 'Produce a staged plan with dependencies, risks, required context, and success checks.',
          modelProviderId: 'openai',
          modelName: 'gpt-4.1-mini',
          modelMode: 'closed-api',
          requiresGpu: false,
          status: 'idle',
          memoryAccess: ['workspace-sqlite', 'retrieval-vault'],
          tools: ['graph-editor', 'task-router'],
          contextPolicy: 'Receives the user goal and sends compact task briefs to specialists.',
          lifecycle: 'persistent',
          parallelism: 4,
        },
      },
      {
        id: 'agent-research',
        type: 'agent',
        position: { x: 420, y: 40 },
        data: {
          label: 'Researcher',
          role: 'Evidence collector',
          purpose: 'Search, read, compare sources, and build grounded context packs for downstream agents.',
          goal: 'Return cited briefs, uncertainty notes, and reusable retrieval memory.',
          modelProviderId: 'openrouter',
          modelName: 'qwen/qwen-2.5-72b-instruct',
          modelMode: 'open-router',
          requiresGpu: false,
          status: 'idle',
          memoryAccess: ['retrieval-vault', 'scratchpad'],
          tools: ['browser', 'document-loader', 'vector-index'],
          contextPolicy: 'Writes source-backed summaries and exposes retrieval handles, not raw browsing traces.',
          lifecycle: 'on-demand',
          parallelism: 8,
        },
      },
      {
        id: 'agent-builder',
        type: 'agent',
        position: { x: 420, y: 320 },
        data: {
          label: 'Builder',
          role: 'Implementation agent',
          purpose: 'Create code, workflows, datasets, prompts, tools, or interpretable artifacts from the plan.',
          goal: 'Deliver runnable artifacts and report missing credentials, hardware, or approvals.',
          modelProviderId: 'ollama',
          modelName: 'qwen2.5:7b',
          modelMode: 'local-open-source',
          requiresGpu: true,
          status: 'idle',
          memoryAccess: ['workspace-sqlite', 'scratchpad'],
          tools: ['interpreter', 'filesystem', 'package-manager'],
          contextPolicy: 'Receives constrained task packets and writes back artifacts plus reproducible commands.',
          lifecycle: 'persistent',
          parallelism: 3,
        },
      },
      {
        id: 'agent-review',
        type: 'agent',
        position: { x: 820, y: 180 },
        data: {
          label: 'Reviewer',
          role: 'Quality and safety reviewer',
          purpose: 'Check outputs for correctness, policy, security, completeness, and handoff readiness.',
          goal: 'Approve, request revision, or route back to the right agent with a concrete defect list.',
          modelProviderId: 'google',
          modelName: 'gemini-2.0-flash',
          modelMode: 'closed-api',
          requiresGpu: false,
          status: 'idle',
          memoryAccess: ['workspace-sqlite'],
          tools: ['test-runner', 'policy-checker', 'diff-reader'],
          contextPolicy: 'Reads final artifacts and compact provenance summaries before approving.',
          lifecycle: 'on-demand',
          parallelism: 2,
        },
      },
    ],
    edges: [
      {
        id: 'edge-planner-research',
        source: 'agent-planner',
        target: 'agent-research',
        type: 'smoothstep',
        animated: true,
        label: 'research brief',
        data: {
          channel: 'context',
          payload: 'Task brief, source criteria, open questions',
          guard: 'Only when external evidence is required',
        },
      },
      {
        id: 'edge-planner-builder',
        source: 'agent-planner',
        target: 'agent-builder',
        type: 'smoothstep',
        animated: true,
        label: 'build task',
        data: {
          channel: 'handoff',
          payload: 'Implementation plan, files, constraints, acceptance checks',
          guard: 'Requires an executable task packet',
        },
      },
      {
        id: 'edge-research-review',
        source: 'agent-research',
        target: 'agent-review',
        type: 'smoothstep',
        animated: true,
        label: 'evidence pack',
        data: {
          channel: 'artifact',
          payload: 'Cited context pack and unresolved uncertainty',
          guard: 'Reviewer requests more context if citations are missing',
        },
      },
      {
        id: 'edge-builder-review',
        source: 'agent-builder',
        target: 'agent-review',
        type: 'smoothstep',
        animated: true,
        label: 'artifact',
        data: {
          channel: 'artifact',
          payload: 'Runnable output, logs, tests, and limitations',
          guard: 'Reviewer can loop defects back into Planner',
        },
      },
      {
        id: 'edge-review-planner',
        source: 'agent-review',
        target: 'agent-planner',
        type: 'smoothstep',
        label: 'revision',
        data: {
          channel: 'critique',
          payload: 'Defect list, missing checks, and next decision',
          guard: 'Only when review blocks completion',
        },
      },
    ],
    commandSuggestions: [
      '/goal Build a deep research pipeline for competitor analysis',
      '/agent name="Vision Analyst" model=gemini-2.0-flash memory=retrieval-vault purpose="Inspect screenshots and extract product signals"',
      '/agent name="RL Trainer" model=qwen2.5:7b local gpu=true memory=scratchpad purpose="Run policy experiments and summarize metrics"',
      '/connect Planner -> Builder channel=handoff payload="Implementation packet"',
      '/memory name="Customer Docs" kind=vector scope=project',
      '/run Validate this graph with simulated agents',
    ],
    updatedAt: now,
  };
}

export function cloneWorkspace(workspace: Workspace): Workspace {
  return workspaceSchema.parse(JSON.parse(JSON.stringify(workspace)));
}
