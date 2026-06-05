import { z } from 'zod';

export const agentStatuses = ['idle', 'queued', 'running', 'waiting', 'complete', 'failed'] as const;
export const providerKinds = ['api', 'local', 'router'] as const;
export const memoryKinds = ['sqlite', 'vector', 'file', 'ephemeral'] as const;
export const memoryScopes = ['workspace', 'agent', 'run', 'project'] as const;
export const channelKinds = ['context', 'handoff', 'artifact', 'critique', 'approval'] as const;
export const executionModes = ['dry-run', 'real'] as const;
export const runArtifactKinds = ['text', 'json', 'file', 'log', 'model-output', 'memory-write'] as const;
export const mcpConnectionKinds = ['stdio', 'http', 'sse'] as const;
export const outputSurfaceKinds = ['text', 'code', 'image', 'data', 'memory', 'review'] as const;
export const agentToolIds = ['memory.recall', 'output.note', 'code.run', 'output.canvas', 'mcp.call'] as const;

export type AgentStatus = (typeof agentStatuses)[number];
export type ProviderKind = (typeof providerKinds)[number];
export type MemoryKind = (typeof memoryKinds)[number];
export type MemoryScope = (typeof memoryScopes)[number];
export type ChannelKind = (typeof channelKinds)[number];
export type ExecutionMode = (typeof executionModes)[number];
export type RunArtifactKind = (typeof runArtifactKinds)[number];
export type McpConnectionKind = (typeof mcpConnectionKinds)[number];
export type OutputSurfaceKind = (typeof outputSurfaceKinds)[number];
export type AgentToolId = (typeof agentToolIds)[number];

export const agentToolCatalog: Array<{
  id: AgentToolId;
  label: string;
  summary: string;
  category: 'memory' | 'output' | 'code' | 'integration';
  advanced: boolean;
}> = [
  {
    id: 'memory.recall',
    label: 'Read local memory',
    summary: 'Let the model ask AgentBuilder to recall attached local memory before answering.',
    category: 'memory',
    advanced: false,
  },
  {
    id: 'output.note',
    label: 'Write output note',
    summary: 'Let the model create a persisted note for the final output canvas.',
    category: 'output',
    advanced: false,
  },
  {
    id: 'code.run',
    label: 'Run code sandbox',
    summary: 'Let trusted agents run constrained JavaScript for small calculations and artifact generation.',
    category: 'code',
    advanced: true,
  },
  {
    id: 'output.canvas',
    label: 'Create visual canvas',
    summary: 'Let the model create a persisted SVG output canvas artifact.',
    category: 'output',
    advanced: false,
  },
  {
    id: 'mcp.call',
    label: 'Call approved integration',
    summary: 'Let the model call enabled read/search MCP tools attached to this agent.',
    category: 'integration',
    advanced: true,
  },
];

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

export type ModelCatalogOption = {
  id: string;
  label: string;
  providerId: string;
  providerName: string;
  modelName: string;
  kind: 'local-gpu' | 'hosted-api' | 'hosted-router';
  badge: string;
  detail: string;
  bestFor: string[];
  limitations: string[];
  requiresGpu: boolean;
  requiresApiKey: boolean;
  setup: 'ready' | 'needs-key' | 'needs-gpu' | 'needs-server' | 'available';
};

export type WorkspaceModelDirectory = {
  headline: string;
  summary: string;
  rows: Array<{
    id: string;
    label: string;
    provider: string;
    model: string;
    badge: string;
    bestFor: string;
    setup: ModelCatalogOption['setup'];
    detail: string;
    limitations: string;
  }>;
  counts: {
    choices: number;
    localGpu: number;
    apiBacked: number;
    ready: number;
    needsSetup: number;
  };
};

export const memoryStoreSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(memoryKinds),
  scope: z.enum(memoryScopes),
  description: z.string(),
  permissions: z.array(z.enum(['read', 'write', 'summarize', 'retrieve'])),
  retention: z.string(),
});

export const mcpConnectionSchema = z.object({
  id: z.string(),
  templateId: z.string().optional(),
  name: z.string(),
  category: z.enum(['files', 'browser', 'code', 'data', 'comms', 'remote', 'custom']).default('custom'),
  kind: z.enum(mcpConnectionKinds),
  command: z.string().optional(),
  url: z.string().optional(),
  enabled: z.boolean(),
  description: z.string(),
  permissions: z.array(z.enum(['read', 'write', 'execute', 'search'])),
  requiredEnvKeys: z.array(z.string()).default([]),
  setupHint: z.string().optional(),
});

export const subAgentPolicySchema = z.object({
  enabled: z.boolean(),
  strategy: z.enum(['off', 'auto', 'research', 'build', 'review']),
  maxSubAgents: z.number().int().min(0).max(16),
  spawnWhen: z.string(),
  inheritMemory: z.boolean(),
}).default({
  enabled: false,
  strategy: 'off',
  maxSubAgents: 0,
  spawnWhen: 'Only when the parent agent detects separable work.',
  inheritMemory: true,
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
  approvedTools: z.array(z.enum(agentToolIds)).default(['memory.recall', 'output.note']),
  mcpConnections: z.array(mcpConnectionSchema).default([]),
  contextPolicy: z.string(),
  lifecycle: z.enum(['persistent', 'ephemeral', 'on-demand']),
  parallelism: z.number().int().min(1).max(32),
  subAgentPolicy: subAgentPolicySchema,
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

export const workspaceSchema = z.preprocess((value) => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    if (!('guidedSuggestions' in record) && Array.isArray(record.commandSuggestions)) {
      return {
        ...record,
        guidedSuggestions: record.commandSuggestions,
      };
    }
  }
  return value;
}, z.object({
  id: z.string(),
  name: z.string(),
  objective: z.string(),
  description: z.string(),
  providers: z.array(modelProviderSchema),
  memoryStores: z.array(memoryStoreSchema),
  nodes: z.array(graphNodeSchema),
  edges: z.array(graphEdgeSchema),
  guidedSuggestions: z.array(z.string()),
  updatedAt: z.string(),
}));

export const runEventSchema = z.object({
  id: z.string(),
  runId: z.string(),
  timestamp: z.string(),
  level: z.enum(['info', 'success', 'warning', 'error']),
  kind: z.enum(['system', 'agent-status', 'provider', 'model-output', 'artifact', 'memory', 'handoff']).default('system'),
  nodeId: z.string().optional(),
  message: z.string(),
  data: z.record(z.unknown()).optional(),
});

export const runArtifactSchema = z.object({
  id: z.string(),
  runId: z.string(),
  nodeId: z.string().optional(),
  kind: z.enum(runArtifactKinds),
  name: z.string(),
  path: z.string().optional(),
  mimeType: z.string().optional(),
  summary: z.string(),
  createdAt: z.string(),
  metadata: z.record(z.unknown()).optional(),
});

export const integrationToolResultSchema = z.object({
  id: z.string(),
  connectionId: z.string(),
  templateId: z.string().optional(),
  connectionName: z.string(),
  toolName: z.string(),
  status: z.enum(['complete', 'skipped', 'failed']),
  summary: z.string(),
  detail: z.string(),
  artifactIds: z.array(z.string()),
  limitation: z.string().optional(),
});

export const memoryWriteSchema = z.object({
  id: z.string(),
  runId: z.string(),
  nodeId: z.string(),
  storeId: z.string(),
  key: z.string(),
  summary: z.string(),
  content: z.string().optional(),
  artifactIds: z.array(z.string()).default([]),
  sourceEventIds: z.array(z.string()).default([]),
  createdAt: z.string(),
  metadata: z.record(z.unknown()).optional(),
});

export const runErrorSchema = z.object({
  id: z.string(),
  runId: z.string(),
  nodeId: z.string().optional(),
  message: z.string(),
  createdAt: z.string(),
  recoverable: z.boolean(),
  metadata: z.record(z.unknown()).optional(),
});

export const runRecordSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  goal: z.string(),
  status: z.enum(['queued', 'running', 'complete', 'failed', 'cancelled']),
  executionMode: z.enum(executionModes).default('dry-run'),
  runtime: z
    .object({
      engine: z.string(),
      requestedMode: z.enum(executionModes),
      fallbackReason: z.string().optional(),
      checkpoints: z.string().optional(),
      lastCheckpoint: z.string().optional(),
      completedNodeIds: z.array(z.string()).optional(),
      levelIndex: z.number().int().min(0).optional(),
    })
    .optional(),
  startedAt: z.string(),
  finishedAt: z.string().optional(),
  events: z.array(runEventSchema),
  artifacts: z.array(runArtifactSchema).default([]),
  memoryWrites: z.array(memoryWriteSchema).default([]),
  errors: z.array(runErrorSchema).default([]),
});

export const workflowSnapshotSchema = z.object({
  id: z.string(),
  name: z.string(),
  objective: z.string(),
  description: z.string(),
  nodeCount: z.number().int().min(0),
  edgeCount: z.number().int().min(0),
  memoryStoreCount: z.number().int().min(0),
  mcpConnectionCount: z.number().int().min(0),
  workspace: workspaceSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type ModelProvider = z.infer<typeof modelProviderSchema>;
export type MemoryStore = z.infer<typeof memoryStoreSchema>;
export type McpConnection = z.infer<typeof mcpConnectionSchema>;
export type SubAgentPolicy = z.infer<typeof subAgentPolicySchema>;
export type AgentData = z.infer<typeof agentDataSchema>;
export type GraphNode = z.infer<typeof graphNodeSchema>;
export type GraphEdge = z.infer<typeof graphEdgeSchema>;
export type Workspace = z.infer<typeof workspaceSchema>;
export type RunEvent = z.infer<typeof runEventSchema>;
export type RunArtifact = z.infer<typeof runArtifactSchema>;
export type IntegrationToolResult = z.infer<typeof integrationToolResultSchema>;
export type MemoryWrite = z.infer<typeof memoryWriteSchema>;
export type RunError = z.infer<typeof runErrorSchema>;
export type RunRecord = z.infer<typeof runRecordSchema>;
export type WorkflowSnapshot = z.infer<typeof workflowSnapshotSchema>;
export const runOutputBundleSchema = z.object({
  id: z.string(),
  runId: z.string(),
  workspaceId: z.string(),
  goal: z.string(),
  status: runRecordSchema.shape.status,
  summary: z.string(),
  finalNode: z.object({
    id: z.literal('final-output'),
    label: z.string(),
    ready: z.boolean(),
    artifactIds: z.array(z.string()),
    memoryWriteIds: z.array(z.string()),
    surfaces: z.array(z.enum(outputSurfaceKinds)),
  }),
  finalCanvas: z.object({
    headline: z.string(),
    detail: z.string(),
    cards: z.array(z.object({
      id: z.string(),
      label: z.string(),
      kind: z.enum(['output', 'memory', 'review', 'workflow', 'error']),
      status: z.enum(['ready', 'empty', 'needs-review']),
      detail: z.string(),
      artifactIds: z.array(z.string()),
      memoryWriteIds: z.array(z.string()),
      errorIds: z.array(z.string()),
    })),
  }),
  stages: z.array(z.object({
    nodeId: z.string(),
    label: z.string(),
    role: z.string(),
    status: agentDataSchema.shape.status.or(z.enum(['complete', 'failed', 'queued', 'running', 'waiting', 'idle'])),
    providerId: z.string(),
    modelName: z.string(),
    artifactIds: z.array(z.string()),
    memoryWriteIds: z.array(z.string()),
    errorIds: z.array(z.string()),
    readsFrom: z.array(z.string()),
    writesTo: z.array(z.string()),
    canSpawnSubAgents: z.boolean(),
    spawnedSubAgents: z.array(z.object({
      id: z.string(),
      label: z.string(),
      purpose: z.string(),
      status: z.enum(['planned', 'running', 'complete', 'skipped']),
      artifactIds: z.array(z.string()).default([]),
      memoryWriteIds: z.array(z.string()).default([]),
      limitations: z.array(z.string()).default([]),
    })),
  })),
  artifacts: z.array(runArtifactSchema),
  memoryWrites: z.array(memoryWriteSchema),
  sandbox: z.object({
    enabled: z.boolean(),
    root: z.string(),
    policies: z.array(z.string()),
    surfaces: z.array(z.object({
      kind: z.enum(outputSurfaceKinds),
      label: z.string(),
      ready: z.boolean(),
      detail: z.string(),
    })),
  }),
});
export type RunOutputBundle = z.infer<typeof runOutputBundleSchema>;
export type SimpleWorkflowTimeline = {
  status: RunRecord['status'] | 'draft';
  summary: string;
  counts: {
    agents: number;
    contextChannels: number;
    memoryStores: number;
    artifacts: number;
    memoryWrites: number;
    errors: number;
  };
  stages: Array<{
    index: number;
    nodeId: string;
    label: string;
    role: string;
    status: AgentStatus;
    detail: string;
    contextLabel: string;
    badge: string;
    artifactCount: number;
    memoryWriteCount: number;
    errorCount: number;
  }>;
};
export type WorkspaceTimelineDirectory = {
  headline: string;
  summary: string;
  rows: Array<{
    id: string;
    index: number;
    nodeId: string;
    label: string;
    status: string;
    detail: string;
    handoff: string;
    outputs: string;
    memory: string;
    errors: string;
  }>;
  finalOutput: {
    label: string;
    status: 'ready' | 'waiting' | 'needs-review';
    detail: string;
    surfaces: OutputSurfaceKind[];
  };
  counts: SimpleWorkflowTimeline['counts'];
};
export type McpConnectionTemplate = {
  id: string;
  name: string;
  category: McpConnection['category'];
  summary: string;
  requiredEnvKeys: string[];
  setupHint: string;
  connection: Omit<McpConnection, 'id'>;
};

export const mcpConnectionTemplates: McpConnectionTemplate[] = [
  {
    id: 'project-files',
    name: 'Project files',
    category: 'files',
    summary: 'Let an agent read and search local project files through a filesystem integration.',
    requiredEnvKeys: [],
    setupHint: 'No credentials required. Review the exposed folder before enabling.',
    connection: {
      templateId: 'project-files',
      name: 'Project Files',
      category: 'files',
      kind: 'stdio',
      command: 'npx -y @modelcontextprotocol/server-filesystem .',
      enabled: false,
      description: 'Local file context for reading and searching this project. Enable only for agents that need repository context.',
      permissions: ['read', 'search'],
      requiredEnvKeys: [],
      setupHint: 'No credentials required. Review the exposed folder before enabling.',
    },
  },
  {
    id: 'local-tools',
    name: 'Local tools',
    category: 'code',
    summary: 'Let a trusted agent use approved local tools for controlled project work.',
    requiredEnvKeys: [],
    setupHint: 'No credentials required, but enable only for trusted workflows because it can expose local tool execution.',
    connection: {
      templateId: 'local-tools',
      name: 'Local Tool Bridge',
      category: 'code',
      kind: 'stdio',
      command: 'npx -y @modelcontextprotocol/server-everything',
      enabled: false,
      description: 'Local tool bridge template for controlled write or execute capabilities. Review the command and permissions before enabling.',
      permissions: ['read', 'write', 'execute'],
      requiredEnvKeys: [],
      setupHint: 'No credentials required, but enable only for trusted workflows because it can expose local tool execution.',
    },
  },
  {
    id: 'remote-http',
    name: 'Remote integration',
    category: 'remote',
    summary: 'Connect an agent to a trusted integration service you are already running.',
    requiredEnvKeys: [],
    setupHint: 'Start or paste a trusted integration server URL before enabling.',
    connection: {
      templateId: 'remote-http',
      name: 'Remote integration',
      category: 'remote',
      kind: 'http',
      url: 'http://127.0.0.1:3333',
      enabled: false,
      description: 'Remote integration endpoint template. Replace the URL with a trusted server before enabling.',
      permissions: ['read', 'search'],
      requiredEnvKeys: [],
      setupHint: 'Start or paste a trusted integration server URL before enabling.',
    },
  },
  {
    id: 'remote-sse',
    name: 'Streaming integration',
    category: 'remote',
    summary: 'Connect an agent to a trusted streaming integration service.',
    requiredEnvKeys: [],
    setupHint: 'Start or paste a trusted streaming integration server URL before enabling.',
    connection: {
      templateId: 'remote-sse',
      name: 'Streaming integration',
      category: 'remote',
      kind: 'sse',
      url: 'http://127.0.0.1:3333/sse',
      enabled: false,
      description: 'Streaming integration endpoint template. Replace the URL with a trusted server before enabling.',
      permissions: ['read', 'search'],
      requiredEnvKeys: [],
      setupHint: 'Start or paste a trusted streaming integration server URL before enabling.',
    },
  },
  {
    id: 'github',
    name: 'GitHub',
    category: 'code',
    summary: 'Connect an agent to repository issues, pull requests, code search, and project history.',
    requiredEnvKeys: ['GITHUB_PERSONAL_ACCESS_TOKEN'],
    setupHint: 'Set GITHUB_PERSONAL_ACCESS_TOKEN in .env with the least scopes needed for the selected repositories.',
    connection: {
      templateId: 'github',
      name: 'GitHub',
      category: 'code',
      kind: 'stdio',
      command: 'npx -y @modelcontextprotocol/server-github',
      enabled: false,
      description: 'GitHub integration server. Requires a local GitHub token in the environment before enabling.',
      permissions: ['read', 'write', 'search'],
      requiredEnvKeys: ['GITHUB_PERSONAL_ACCESS_TOKEN'],
      setupHint: 'Set GITHUB_PERSONAL_ACCESS_TOKEN in .env with the least scopes needed for the selected repositories.',
    },
  },
  {
    id: 'browser-automation',
    name: 'Browser automation',
    summary: 'Let research or QA agents inspect web pages and capture browser evidence through browser automation.',
    category: 'browser',
    requiredEnvKeys: [],
    setupHint: 'No API key required. Enable for agents that need browser screenshots or page inspection.',
    connection: {
      templateId: 'browser-automation',
      name: 'Browser Automation',
      category: 'browser',
      kind: 'stdio',
      command: 'npx -y @modelcontextprotocol/server-puppeteer',
      enabled: false,
      description: 'Browser automation integration for controlled page inspection and screenshots. Enable only for trusted workflows.',
      permissions: ['read', 'execute', 'search'],
      requiredEnvKeys: [],
      setupHint: 'No API key required. Enable for agents that need browser screenshots or page inspection.',
    },
  },
  {
    id: 'postgres',
    name: 'Postgres',
    category: 'data',
    summary: 'Give an agent read/search access to a configured Postgres database for analytics or operations workflows.',
    requiredEnvKeys: ['POSTGRES_URL'],
    setupHint: 'Set POSTGRES_URL in .env, preferably using read-only credentials.',
    connection: {
      templateId: 'postgres',
      name: 'Postgres',
      category: 'data',
      kind: 'stdio',
      command: 'npx -y @modelcontextprotocol/server-postgres "$POSTGRES_URL"',
      enabled: false,
      description: 'Postgres integration template. Set POSTGRES_URL locally before enabling and prefer read-only credentials.',
      permissions: ['read', 'search'],
      requiredEnvKeys: ['POSTGRES_URL'],
      setupHint: 'Set POSTGRES_URL in .env, preferably using read-only credentials.',
    },
  },
  {
    id: 'slack',
    name: 'Slack',
    category: 'comms',
    summary: 'Connect an operations or support agent to Slack context through a locally configured integration server.',
    requiredEnvKeys: ['SLACK_BOT_TOKEN', 'SLACK_TEAM_ID'],
    setupHint: 'Set SLACK_BOT_TOKEN and SLACK_TEAM_ID in .env and scope the app to approved channels.',
    connection: {
      templateId: 'slack',
      name: 'Slack',
      category: 'comms',
      kind: 'stdio',
      command: 'npx -y @modelcontextprotocol/server-slack',
      enabled: false,
      description: 'Slack integration template. Requires local Slack credentials and should be scoped to approved channels.',
      permissions: ['read', 'write', 'search'],
      requiredEnvKeys: ['SLACK_BOT_TOKEN', 'SLACK_TEAM_ID'],
      setupHint: 'Set SLACK_BOT_TOKEN and SLACK_TEAM_ID in .env and scope the app to approved channels.',
    },
  },
];

export function createMcpConnectionFromTemplate(templateId: string, id: string): McpConnection {
  const template = mcpConnectionTemplates.find((item) => item.id === templateId) ?? mcpConnectionTemplates[0];
  return {
    id,
    ...template.connection,
  };
}

export type AgentMcpRecommendation = {
  templateId: string;
  name: string;
  summary: string;
  reason: string;
  status: 'recommended' | 'attached' | 'available' | 'needs-secret';
  requiredEnvKeys: string[];
  permissions: McpConnection['permissions'];
};

export type AppliedMcpConnectionTemplate = {
  workspace: Workspace;
  nodeId: string;
  connection: McpConnection;
  message: string;
  alreadyAttached: boolean;
};

export type AppliedMcpConnectionUpdate = {
  workspace: Workspace;
  nodeId: string;
  connection: McpConnection;
  message: string;
};

export type AppliedMcpConnectionRemoval = {
  workspace: Workspace;
  nodeId: string;
  connectionId: string;
  message: string;
};

export function getAgentMcpRecommendations(workspace: Workspace, nodeId: string): AgentMcpRecommendation[] {
  const node = workspace.nodes.find((item) => item.id === nodeId);
  if (!node) {
    return [];
  }

  const text = `${node.data.label} ${node.data.role} ${node.data.purpose} ${node.data.goal} ${node.data.tools.join(' ')}`.toLowerCase();
  const attachedIds = new Set(node.data.mcpConnections.map((connection) => connection.templateId));
  const scoreTemplate = (template: McpConnectionTemplate) => {
    let score = 0;
    if (template.id === 'project-files') {
      score += 3;
    }
    if (template.id === 'local-tools' && /builder|implementation|code|tool|filesystem|interpreter|test/.test(text)) {
      score += 5;
    }
    if (template.id === 'github' && /review|pull|issue|repo|code|diff|test/.test(text)) {
      score += 4;
    }
    if (template.id === 'browser-automation' && /research|browser|web|qa|evidence|page|screenshot/.test(text)) {
      score += 4;
    }
    if (template.id === 'postgres' && /data|analytics|database|postgres|retrieval|memory/.test(text)) {
      score += 4;
    }
    if (template.id === 'slack' && /support|ops|operation|handoff|comms|slack/.test(text)) {
      score += 3;
    }
    if (template.id === 'remote-http' && /review|approval|external|service|api/.test(text)) {
      score += 2;
    }
    if (attachedIds.has(template.id)) {
      score += 6;
    }
    return score;
  };

  return [...mcpConnectionTemplates]
    .map((template) => {
      const attached = attachedIds.has(template.id);
      const score = scoreTemplate(template);
      const reason = attached
        ? `${node.data.label} already has this integration attached.`
        : score >= 4
          ? `Recommended for ${node.data.label}'s role and tools.`
          : `Optional when ${node.data.label} needs ${template.category} access.`;
      const status: AgentMcpRecommendation['status'] = attached
        ? 'attached'
        : template.requiredEnvKeys.length
          ? 'needs-secret'
          : score >= 4
            ? 'recommended'
            : 'available';
      return {
        templateId: template.id,
        name: template.name,
        summary: template.summary,
        reason,
        status,
        requiredEnvKeys: template.requiredEnvKeys,
        permissions: template.connection.permissions,
        score,
      };
    })
    .sort((a, b) => {
      const statusRank: Record<AgentMcpRecommendation['status'], number> = { attached: 0, recommended: 1, 'needs-secret': 2, available: 3 };
      return statusRank[a.status] - statusRank[b.status] || b.score - a.score || a.name.localeCompare(b.name);
    })
    .map((item) => {
      const { score, ...recommendation } = item;
      void score;
      return recommendation;
    })
    .slice(0, 6);
}

export function applyMcpConnectionTemplateToWorkspace(
  workspace: Workspace,
  nodeId: string,
  templateId: string,
): AppliedMcpConnectionTemplate {
  const targetNode = workspace.nodes.find((node) => node.id === nodeId);
  if (!targetNode) {
    throw new Error('Agent not found');
  }
  const template = mcpConnectionTemplates.find((item) => item.id === templateId);
  if (!template) {
    throw new Error('Integration template not found');
  }
  const existing = targetNode.data.mcpConnections.find((connection) => connection.templateId === templateId);
  if (existing) {
    return {
      workspace,
      nodeId,
      connection: existing,
      message: `${targetNode.data.label} already has ${existing.name}. Review or enable it in the inspector.`,
      alreadyAttached: true,
    };
  }

  const connection = createMcpConnectionFromTemplate(
    templateId,
    `${targetNode.id}-mcp-${templateId}-${targetNode.data.mcpConnections.length + 1}`,
  );
  const nextWorkspace = {
    ...workspace,
    nodes: workspace.nodes.map((node) =>
      node.id === nodeId
        ? { ...node, data: { ...node.data, mcpConnections: [...node.data.mcpConnections, connection] } }
        : node,
    ),
  };

  return {
    workspace: workspaceSchema.parse(nextWorkspace),
    nodeId,
    connection,
    message: `Added ${connection.name} to ${targetNode.data.label}. Review it before enabling.`,
    alreadyAttached: false,
  };
}

export function updateMcpConnectionInWorkspace(
  workspace: Workspace,
  nodeId: string,
  connectionId: string,
  patch: Partial<McpConnection>,
): AppliedMcpConnectionUpdate {
  const targetNode = workspace.nodes.find((node) => node.id === nodeId);
  if (!targetNode) {
    throw new Error('Agent not found');
  }
  const existing = targetNode.data.mcpConnections.find((connection) => connection.id === connectionId);
  if (!existing) {
    throw new Error('Integration connection not found');
  }
  const connection = mcpConnectionSchema.parse({ ...existing, ...patch, id: existing.id });
  const nextWorkspace = {
    ...workspace,
    nodes: workspace.nodes.map((node) =>
      node.id === nodeId
        ? {
            ...node,
            data: {
              ...node.data,
              mcpConnections: node.data.mcpConnections.map((item) => (item.id === connectionId ? connection : item)),
            },
          }
        : node,
    ),
  };

  return {
    workspace: workspaceSchema.parse(nextWorkspace),
    nodeId,
    connection,
    message: `${connection.name} is ${connection.enabled ? 'enabled' : 'disabled'} for ${targetNode.data.label}.`,
  };
}

export function removeMcpConnectionFromWorkspace(
  workspace: Workspace,
  nodeId: string,
  connectionId: string,
): AppliedMcpConnectionRemoval {
  const targetNode = workspace.nodes.find((node) => node.id === nodeId);
  if (!targetNode) {
    throw new Error('Agent not found');
  }
  const existing = targetNode.data.mcpConnections.find((connection) => connection.id === connectionId);
  if (!existing) {
    throw new Error('Integration connection not found');
  }
  const nextWorkspace = {
    ...workspace,
    nodes: workspace.nodes.map((node) =>
      node.id === nodeId
        ? { ...node, data: { ...node.data, mcpConnections: node.data.mcpConnections.filter((connection) => connection.id !== connectionId) } }
        : node,
    ),
  };

  return {
    workspace: workspaceSchema.parse(nextWorkspace),
    nodeId,
    connectionId,
    message: `Removed ${existing.name} from ${targetNode.data.label}.`,
  };
}

export type WorkspaceVisibilityMap = {
  channels: Array<{
    id: string;
    sourceId: string;
    sourceLabel: string;
    targetId: string;
    targetLabel: string;
    channel: ChannelKind;
    payload: string;
    guard: string;
  }>;
  memoryStores: Array<{
    id: string;
    name: string;
    kind: MemoryKind;
    scope: MemoryScope;
    permissions: MemoryStore['permissions'];
    agentIds: string[];
    agentLabels: string[];
  }>;
  agents: Array<{
    id: string;
    label: string;
    readsFrom: string[];
    writesTo: string[];
    memoryStoreIds: string[];
    mcpConnectionIds: string[];
  }>;
};

export type ConnectionHandoffCard = {
  edgeId: string;
  sourceId: string;
  sourceLabel: string;
  targetId: string;
  targetLabel: string;
  channel: ChannelKind;
  title: string;
  summary: string;
  payload: string;
  guard: string;
  directionLabel: string;
  channelLabel: string;
  isFinalOutput: boolean;
};

export type WorkspaceMemoryRouting = {
  summary: string;
  stores: Array<{
    id: string;
    name: string;
    kind: MemoryKind;
    scope: MemoryScope;
    permissions: MemoryStore['permissions'];
    retention: string;
    agentIds: string[];
    readerLabels: string[];
    writerLabels: string[];
    writeCount: number;
    lastWriteSummary?: string;
  }>;
  counts: {
    stores: number;
    readers: number;
    writers: number;
    writes: number;
  };
};

export type WorkspaceMemoryDirectory = {
  headline: string;
  summary: string;
  rows: Array<{
    id: string;
    name: string;
    location: string;
    readers: string;
    writers: string;
    savedWrites: number;
    lastWrite: string;
    permissions: string;
  }>;
  counts: WorkspaceMemoryRouting['counts'];
};

export type WorkspaceStorageDirectory = {
  headline: string;
  summary: string;
  rows: Array<{
    id: string;
    label: string;
    kind: 'sqlite' | 'folder';
    location: string;
    contains: string;
    inspectableFrom: string;
    count: number;
  }>;
  counts: {
    workspaceRecords: number;
    runs: number;
    memoryWrites: number;
    artifacts: number;
    workflowSnapshots: number;
  };
};

export type IntegrationConnectionStatus = {
  agentId: string;
  connectionId: string;
  status: 'disabled' | 'configured' | 'reachable' | 'unreachable' | 'missing-config';
  detail: string;
};

export type WorkspaceIntegrationDirectory = {
  headline: string;
  summary: string;
  rows: Array<{
    id: string;
    agentId: string;
    agentLabel: string;
    name: string;
    kind: McpConnection['kind'];
    category: McpConnection['category'];
    enabled: boolean;
    status: IntegrationConnectionStatus['status'];
    detail: string;
    permissions: string;
    setup: string;
  }>;
  counts: {
    connections: number;
    enabled: number;
    ready: number;
    needsSetup: number;
  };
};

export type MemoryAccessAction = 'attach' | 'detach' | 'toggle';

export type AppliedMemoryStoreAccess = {
  workspace: Workspace;
  nodeId: string;
  storeId: string;
  store: MemoryStore;
  attached: boolean;
  message: string;
};

export type AppliedWorkspaceObjective = {
  workspace: Workspace;
  objective: string;
  message: string;
};

export type AppliedAgentUpdate = {
  workspace: Workspace;
  nodeId: string;
  agent: AgentData;
  message: string;
};

export type PlainWorkflowBrief = {
  agents: string;
  context: string;
  memory: string;
  integrations: string;
};

export type GuidedCanvasActionId = 'add-agent' | 'connect-agents' | 'add-memory' | 'add-integration';

export type GuidedCanvasAction = {
  id: GuidedCanvasActionId;
  label: string;
  detail: string;
  status: 'recommended' | 'available' | 'done';
};

export type AppliedGuidedCanvasAction = {
  workspace: Workspace;
  message: string;
  selectedNodeId?: string;
  selectedEdgeId?: string;
};

export type CanvasVisibilityLens = {
  counts: {
    context: number;
    memory: number;
    integrations: number;
  };
  context: WorkspaceVisibilityMap['channels'];
  memory: WorkspaceVisibilityMap['memoryStores'];
  integrations: Array<{
    id: string;
    agentId: string;
    agentLabel: string;
    connectionId: string;
    name: string;
    kind: McpConnection['kind'];
    category: McpConnection['category'];
    enabled: boolean;
    permissions: McpConnection['permissions'];
    requiredEnvKeys: string[];
  }>;
};

export type WorkspaceWorkflowMap = {
  headline: string;
  goal: {
    set: boolean;
    text: string;
  };
  path: Array<{
    index: number;
    nodeId: string;
    label: string;
    role: string;
    status: AgentStatus;
    provider: string;
    action: string;
    tools: string[];
    reads: string[];
    writes: string[];
    memory: string[];
    integrations: string[];
    enabledIntegrations: string[];
    helpers: string;
    timeline: {
      detail: string;
      badge: string;
      artifactCount: number;
      memoryWriteCount: number;
      errorCount: number;
    };
  }>;
  context: WorkspaceVisibilityMap['channels'];
  memory: WorkspaceMemoryRouting;
  finalOutput: {
    label: string;
    ready: boolean;
    summary: string;
    surfaces: OutputSurfaceKind[];
  };
  counts: {
    agents: number;
    contextChannels: number;
    memoryStores: number;
    integrations: number;
    artifacts: number;
    memoryWrites: number;
  };
};

export type AgentWorkflowDirectory = {
  headline: string;
  summary: string;
  rows: Array<{
    index: number;
    nodeId: string;
    label: string;
    role: string;
    act: string;
    reads: string;
    writes: string;
    memory: string;
    integrations: string;
    tools: string;
    outputs: string;
    status: AgentStatus;
  }>;
  counts: {
    agents: number;
    withMemory: number;
    withIntegrations: number;
    ready: number;
  };
};

export type WorkspaceGuidance = {
  visibilityMap: WorkspaceVisibilityMap;
  plainBrief: PlainWorkflowBrief;
  guidedActions: GuidedCanvasAction[];
  canvasLens: CanvasVisibilityLens;
  workflowMap: WorkspaceWorkflowMap;
  agentDirectory: AgentWorkflowDirectory;
  timelineDirectory: WorkspaceTimelineDirectory;
  modelDirectory: WorkspaceModelDirectory;
  memoryDirectory: WorkspaceMemoryDirectory;
  integrationDirectory: WorkspaceIntegrationDirectory;
  agentJobCards: AgentJobCard[];
  connectionCards: ConnectionHandoffCard[];
};

export type AgentActivitySnapshot = {
  runId: string;
  nodeId: string;
  agentLabel: string;
  workflow: {
    status: AgentStatus;
    lifecycle: AgentData['lifecycle'];
    parallelism: number;
    subAgentPolicy: SubAgentPolicy;
    providerId: string;
    modelName: string;
    events: RunEvent[];
  };
  context: {
    policy: string;
    readsFrom: WorkspaceVisibilityMap['channels'];
    writesTo: WorkspaceVisibilityMap['channels'];
    mcpConnections: McpConnection[];
    integrationToolResults: IntegrationToolResult[];
  };
  outputs: {
    artifacts: RunArtifact[];
    modelEvents: RunEvent[];
  };
  memory: {
    stores: MemoryStore[];
    writes: MemoryWrite[];
  };
  errors: RunError[];
};

export type AgentWorkflowLens = {
  nodeId: string;
  agentLabel: string;
  role: string;
  purpose: string;
  goal: string;
  summary: {
    acts: string;
    reads: string;
    writes: string;
    memory: string;
    integrations: string;
    helpers: string;
  };
  acts: {
    status: AgentStatus;
    lifecycle: AgentData['lifecycle'];
    parallelism: number;
    providerId: string;
    modelName: string;
    modelMode: AgentData['modelMode'];
    canSpawnSubAgents: boolean;
    subAgentPolicy: SubAgentPolicy;
  };
  context: {
    policy: string;
    readsFrom: WorkspaceVisibilityMap['channels'];
    writesTo: WorkspaceVisibilityMap['channels'];
  };
  memory: {
    stores: MemoryStore[];
  };
  integrations: {
    connections: McpConnection[];
    enabledCount: number;
  };
};

export type AgentJobCard = {
  nodeId: string;
  label: string;
  role: string;
  status: AgentStatus;
  goal: string;
  provider: string;
  modelMode: AgentData['modelMode'];
  acts: {
    summary: string;
    lifecycle: AgentData['lifecycle'];
    parallelism: number;
  };
  tools: {
    summary: string;
    labels: string[];
    approved: AgentToolId[];
  };
  reads: {
    summary: string;
    labels: string[];
    channels: WorkspaceVisibilityMap['channels'];
  };
  writes: {
    summary: string;
    labels: string[];
    channels: WorkspaceVisibilityMap['channels'];
  };
  memory: {
    summary: string;
    stores: MemoryStore[];
    writeCount: number;
  };
  integrations: {
    summary: string;
    connections: McpConnection[];
    enabledCount: number;
  };
  helpers: {
    summary: string;
    enabled: boolean;
    maxSubAgents: number;
  };
  outputs: {
    summary: string;
    artifacts: RunArtifact[];
    errorCount: number;
  };
  counts: {
    reads: number;
    writes: number;
    memoryStores: number;
    integrations: number;
    outputs: number;
    memoryWrites: number;
    errors: number;
  };
};

export function getAgentWorkflowLens(workspace: Workspace, nodeId: string): AgentWorkflowLens | undefined {
  const node = workspace.nodes.find((item) => item.id === nodeId);
  if (!node) {
    return undefined;
  }

  const map = getWorkspaceVisibilityMap(workspace);
  const readsFrom = map.channels.filter((channel) => channel.targetId === nodeId);
  const writesTo = map.channels.filter((channel) => channel.sourceId === nodeId);
  const memoryStores = workspace.memoryStores.filter((memory) => node.data.memoryAccess.includes(memory.id));
  const enabledIntegrations = node.data.mcpConnections.filter((connection) => connection.enabled);

  return {
    nodeId,
    agentLabel: node.data.label,
    role: node.data.role,
    purpose: node.data.purpose,
    goal: node.data.goal,
    summary: {
      acts: `${node.data.label} ${node.data.lifecycle === 'persistent' ? 'stays available' : 'runs when needed'} to ${node.data.purpose.toLowerCase()}`,
      reads: readsFrom.length
        ? `Reads from ${readsFrom.map((channel) => channel.sourceLabel).join(', ')}.`
        : 'Starts from the project goal and its own instructions.',
      writes: writesTo.length
        ? `Writes to ${writesTo.map((channel) => channel.targetLabel).join(', ')}.`
        : 'Does not hand work to another agent yet.',
      memory: memoryStores.length
        ? `Can use ${memoryStores.map((memory) => `${memory.name} (${memory.kind})`).join(', ')}.`
        : 'No local memory store is attached yet.',
      integrations: node.data.mcpConnections.length
        ? `${enabledIntegrations.length} of ${node.data.mcpConnections.length} integrations enabled.`
        : 'No MCP integrations attached yet.',
      helpers: node.data.subAgentPolicy.enabled
        ? `Can spawn up to ${node.data.subAgentPolicy.maxSubAgents} helper agents when ${node.data.subAgentPolicy.spawnWhen}.`
        : 'Temporary helper agents are off.',
    },
    acts: {
      status: node.data.status,
      lifecycle: node.data.lifecycle,
      parallelism: node.data.parallelism,
      providerId: node.data.modelProviderId,
      modelName: node.data.modelName,
      modelMode: node.data.modelMode,
      canSpawnSubAgents: node.data.subAgentPolicy.enabled,
      subAgentPolicy: node.data.subAgentPolicy,
    },
    context: {
      policy: node.data.contextPolicy,
      readsFrom,
      writesTo,
    },
    memory: {
      stores: memoryStores,
    },
    integrations: {
      connections: node.data.mcpConnections,
      enabledCount: node.data.mcpConnections.filter((connection) => connection.enabled).length,
    },
  };
}

export function getAgentJobCards(workspace: Workspace, run?: RunRecord): AgentJobCard[] {
  const visibilityMap = getWorkspaceVisibilityMap(workspace);
  const memoryById = new Map(workspace.memoryStores.map((store) => [store.id, store]));
  const toolById = new Map(agentToolCatalog.map((tool) => [tool.id, tool]));

  return workspace.nodes.map((node) => {
    const lens = getAgentWorkflowLens(workspace, node.id);
    const reads = visibilityMap.channels.filter((channel) => channel.targetId === node.id);
    const writes = visibilityMap.channels.filter((channel) => channel.sourceId === node.id);
    const memoryStores = node.data.memoryAccess
      .map((storeId) => memoryById.get(storeId))
      .filter((store): store is MemoryStore => Boolean(store));
    const artifacts = run?.artifacts.filter((artifact) => artifact.nodeId === node.id) ?? [];
    const memoryWrites = run?.memoryWrites.filter((write) => write.nodeId === node.id) ?? [];
    const errors = run?.errors.filter((error) => error.nodeId === node.id) ?? [];
    const enabledIntegrations = node.data.mcpConnections.filter((connection) => connection.enabled);
    const approvedTools = node.data.approvedTools ?? ['memory.recall', 'output.note'];
    const approvedToolLabels = approvedTools.map((toolId) => toolById.get(toolId)?.label ?? toolId);

    return {
      nodeId: node.id,
      label: node.data.label,
      role: node.data.role,
      status: node.data.status,
      goal: node.data.goal,
      provider: pipelineProviderLabel(node, workspace.providers),
      modelMode: node.data.modelMode,
      acts: {
        summary: lens?.summary.acts ?? node.data.purpose,
        lifecycle: node.data.lifecycle,
        parallelism: node.data.parallelism,
      },
      tools: {
        summary: approvedToolLabels.length
          ? `Can use ${approvedToolLabels.join(', ')}.`
          : 'No local tools are approved yet.',
        labels: approvedToolLabels,
        approved: approvedTools,
      },
      reads: {
        summary: lens?.summary.reads ?? (reads.length ? `Reads from ${reads.map((channel) => channel.sourceLabel).join(', ')}.` : 'Starts from the project goal.'),
        labels: reads.length ? reads.map((channel) => channel.sourceLabel) : ['Project goal'],
        channels: reads,
      },
      writes: {
        summary: lens?.summary.writes ?? (writes.length ? `Writes to ${writes.map((channel) => channel.targetLabel).join(', ')}.` : 'Writes to Final Output.'),
        labels: writes.length ? writes.map((channel) => channel.targetLabel) : ['Final Output'],
        channels: writes,
      },
      memory: {
        summary: lens?.summary.memory ?? (memoryStores.length ? `Can use ${memoryStores.map((store) => store.name).join(', ')}.` : 'No local memory store is attached yet.'),
        stores: memoryStores,
        writeCount: memoryWrites.length,
      },
      integrations: {
        summary: lens?.summary.integrations ?? (node.data.mcpConnections.length ? `${enabledIntegrations.length} of ${node.data.mcpConnections.length} integrations enabled.` : 'No MCP integrations attached yet.'),
        connections: node.data.mcpConnections,
        enabledCount: enabledIntegrations.length,
      },
      helpers: {
        summary: lens?.summary.helpers ?? (node.data.subAgentPolicy.enabled ? `Can spawn up to ${node.data.subAgentPolicy.maxSubAgents} helper agents.` : 'Temporary helper agents are off.'),
        enabled: node.data.subAgentPolicy.enabled,
        maxSubAgents: node.data.subAgentPolicy.maxSubAgents,
      },
      outputs: {
        summary: errors.length
          ? `${errors.length} error${errors.length === 1 ? '' : 's'} need review.`
          : artifacts.length
            ? `${artifacts.length} saved output${artifacts.length === 1 ? '' : 's'}.`
            : memoryWrites.length
              ? `${memoryWrites.length} memory write${memoryWrites.length === 1 ? '' : 's'} saved.`
              : 'Waiting for a run.',
        artifacts,
        errorCount: errors.length,
      },
      counts: {
        reads: reads.length,
        writes: writes.length,
        memoryStores: memoryStores.length,
        integrations: node.data.mcpConnections.length,
        outputs: artifacts.length,
        memoryWrites: memoryWrites.length,
        errors: errors.length,
      },
    };
  });
}

export function getAgentJobCard(workspace: Workspace, nodeId: string, run?: RunRecord): AgentJobCard | undefined {
  return getAgentJobCards(workspace, run).find((card) => card.nodeId === nodeId);
}

export function getAgentWorkflowDirectory(workspace: Workspace, run?: RunRecord): AgentWorkflowDirectory {
  const cards = getAgentJobCards(workspace, run);
  const rows = cards.map((card, index) => ({
    index: index + 1,
    nodeId: card.nodeId,
    label: card.label,
    role: card.role,
    act: card.acts.summary,
    reads: card.reads.labels.join(', '),
    writes: card.writes.labels.join(', '),
    memory: card.memory.stores.length
      ? card.memory.stores.map((store) => store.name).join(', ')
      : 'No memory attached',
    integrations: card.integrations.connections.length
      ? `${card.integrations.enabledCount}/${card.integrations.connections.length} enabled`
      : 'No integrations',
    tools: card.tools.labels.join(', ') || 'No tools approved',
    outputs: card.outputs.summary,
    status: card.status,
  }));
  const withMemory = cards.filter((card) => card.memory.stores.length > 0).length;
  const withIntegrations = cards.filter((card) => card.integrations.connections.length > 0).length;
  const ready = cards.filter((card) => card.status !== 'failed').length;

  return {
    headline: `${cards.length} agents in this workflow`,
    summary: rows.length
      ? 'Each row shows what the agent does, what it reads, where it writes, where memory is stored, and which integrations are attached.'
      : 'Add an agent to start building the workflow directory.',
    rows,
    counts: {
      agents: cards.length,
      withMemory,
      withIntegrations,
      ready,
    },
  };
}

function channelActionLabel(channel: ChannelKind): string {
  if (channel === 'artifact') {
    return 'passes an artifact to';
  }
  if (channel === 'critique') {
    return 'sends review notes to';
  }
  if (channel === 'approval') {
    return 'approves work for';
  }
  if (channel === 'handoff') {
    return 'hands work to';
  }
  return 'shares context with';
}

function channelNounLabel(channel: ChannelKind): string {
  if (channel === 'artifact') {
    return 'Artifact';
  }
  if (channel === 'critique') {
    return 'Review loop';
  }
  if (channel === 'approval') {
    return 'Approval';
  }
  if (channel === 'handoff') {
    return 'Handoff';
  }
  return 'Context';
}

export function getConnectionHandoffCards(workspace: Workspace): ConnectionHandoffCard[] {
  const agentById = new Map(workspace.nodes.map((node) => [node.id, node]));

  return workspace.edges.map((edge) => {
    const sourceLabel = agentById.get(edge.source)?.data.label ?? edge.source;
    const targetLabel = agentById.get(edge.target)?.data.label ?? edge.target;
    const isFinalOutput = edge.target === 'final-output';
    const channelLabel = isFinalOutput ? 'Final output' : channelNounLabel(edge.data.channel);
    const directionLabel = `${sourceLabel} -> ${targetLabel}`;
    const action = isFinalOutput ? 'publishes the final result to' : channelActionLabel(edge.data.channel);

    return {
      edgeId: edge.id,
      sourceId: edge.source,
      sourceLabel,
      targetId: edge.target,
      targetLabel,
      channel: edge.data.channel,
      title: `${sourceLabel} ${action} ${targetLabel}`,
      summary: `${channelLabel}: ${edge.data.payload}. Guard: ${edge.data.guard}.`,
      payload: edge.data.payload,
      guard: edge.data.guard,
      directionLabel,
      channelLabel,
      isFinalOutput,
    };
  });
}

export function getConnectionHandoffCard(workspace: Workspace, edgeId: string): ConnectionHandoffCard | undefined {
  return getConnectionHandoffCards(workspace).find((card) => card.edgeId === edgeId);
}

export function getAgentActivitySnapshot(workspace: Workspace, run: RunRecord, nodeId: string): AgentActivitySnapshot | undefined {
  const node = workspace.nodes.find((item) => item.id === nodeId);
  if (!node) {
    return undefined;
  }

  const map = getWorkspaceVisibilityMap(workspace);
  const events = run.events.filter((event) => event.nodeId === nodeId);
  const integrationToolResults = extractIntegrationToolResults(events);

  return {
    runId: run.id,
    nodeId,
    agentLabel: node.data.label,
    workflow: {
      status: node.data.status,
      lifecycle: node.data.lifecycle,
      parallelism: node.data.parallelism,
      subAgentPolicy: node.data.subAgentPolicy,
      providerId: node.data.modelProviderId,
      modelName: node.data.modelName,
      events,
    },
    context: {
      policy: node.data.contextPolicy,
      readsFrom: map.channels.filter((channel) => channel.targetId === nodeId),
      writesTo: map.channels.filter((channel) => channel.sourceId === nodeId),
      mcpConnections: node.data.mcpConnections,
      integrationToolResults,
    },
    outputs: {
      artifacts: run.artifacts.filter((artifact) => artifact.nodeId === nodeId),
      modelEvents: events.filter((event) => event.kind === 'model-output'),
    },
    memory: {
      stores: workspace.memoryStores.filter((memory) => node.data.memoryAccess.includes(memory.id)),
      writes: run.memoryWrites.filter((write) => write.nodeId === nodeId),
    },
    errors: run.errors.filter((error) => error.nodeId === nodeId),
  };
}

function extractIntegrationToolResults(events: RunEvent[]): IntegrationToolResult[] {
  return events.flatMap((event) => {
    const results = event.data?.toolResults;
    if (!Array.isArray(results)) {
      return [];
    }
    return results.flatMap((result) => {
      const parsed = integrationToolResultSchema.safeParse(result);
      return parsed.success ? [parsed.data] : [];
    });
  });
}

export function getRunOutputBundle(workspace: Workspace, run: RunRecord): RunOutputBundle {
  const artifactIds = run.artifacts.map((artifact) => artifact.id);
  const memoryWriteIds = run.memoryWrites.map((write) => write.id);
  const surfaceSet = new Set<OutputSurfaceKind>();
  for (const artifact of run.artifacts) {
    if (artifact.kind === 'json') {
      surfaceSet.add('data');
    } else if (artifact.kind === 'memory-write') {
      surfaceSet.add('memory');
    } else if (artifact.metadata?.surface === 'code' || artifact.metadata?.sandbox === 'code-interpreter') {
      surfaceSet.add('code');
    } else if (artifact.metadata?.surface === 'image' || artifact.mimeType?.startsWith('image/')) {
      surfaceSet.add('image');
    } else if (artifact.metadata?.surface === 'review') {
      surfaceSet.add('review');
    } else {
      surfaceSet.add('text');
    }
  }
  if (run.memoryWrites.length) {
    surfaceSet.add('memory');
  }
  if (!surfaceSet.size) {
    surfaceSet.add('text');
  }

  const stages = workspace.nodes.map((node) => {
    const events = run.events.filter((event) => event.nodeId === node.id);
    const artifacts = run.artifacts.filter((artifact) => artifact.nodeId === node.id);
    const writes = run.memoryWrites.filter((write) => write.nodeId === node.id);
    const errors = run.errors.filter((error) => error.nodeId === node.id);
    const subAgentEvents = events.filter((event) => event.kind === 'handoff' && Array.isArray(event.data?.spawnedSubAgents));
    const spawnedSubAgentMap = new Map<string, {
      id: string;
      label: string;
      purpose: string;
      status: 'planned' | 'running' | 'complete' | 'skipped';
      artifactIds: string[];
      memoryWriteIds: string[];
      limitations: string[];
    }>();
    for (const event of subAgentEvents) {
      for (const subAgent of event.data?.spawnedSubAgents as Array<{
        id: string;
        label: string;
        purpose: string;
        status: 'planned' | 'running' | 'complete' | 'skipped';
        artifactIds?: string[];
        memoryWriteIds?: string[];
        limitations?: string[];
      }>) {
        spawnedSubAgentMap.set(subAgent.id, {
          id: subAgent.id,
          label: subAgent.label,
          purpose: subAgent.purpose,
          status: subAgent.status,
          artifactIds: subAgent.artifactIds ?? [],
          memoryWriteIds: subAgent.memoryWriteIds ?? [],
          limitations: subAgent.limitations ?? [],
        });
      }
    }
    const spawnedSubAgents = Array.from(spawnedSubAgentMap.values());
    const hasOutput = events.some((event) => event.kind === 'model-output') || artifacts.length > 0;
    const hasRunning = events.some((event) => event.kind === 'agent-status');
    const status = errors.length ? 'failed' : hasOutput ? 'complete' : hasRunning ? 'running' : node.data.status;
    return {
      nodeId: node.id,
      label: node.data.label,
      role: node.data.role,
      status,
      providerId: node.data.modelProviderId,
      modelName: node.data.modelName,
      artifactIds: artifacts.map((artifact) => artifact.id),
      memoryWriteIds: writes.map((write) => write.id),
      errorIds: errors.map((error) => error.id),
      readsFrom: workspace.edges.filter((edge) => edge.target === node.id).map((edge) => edge.source),
      writesTo: workspace.edges.filter((edge) => edge.source === node.id).map((edge) => edge.target),
      canSpawnSubAgents: node.data.subAgentPolicy.enabled,
      spawnedSubAgents,
    };
  });

  const summary =
    run.artifacts.length || run.memoryWrites.length
      ? `${run.artifacts.length} artifacts and ${run.memoryWrites.length} memory writes are available in the final output canvas.`
      : 'No generated artifacts yet. Run the workflow to produce a final output bundle.';
  const finalCanvasCards = [
    {
      id: 'final-artifacts',
      label: 'Generated outputs',
      kind: 'output' as const,
      status: run.artifacts.length ? 'ready' as const : 'empty' as const,
      detail: run.artifacts.length
        ? `${run.artifacts.length} artifact${run.artifacts.length === 1 ? '' : 's'} from ${new Set(run.artifacts.map((artifact) => artifact.nodeId ?? 'Final Output')).size} workflow stage${new Set(run.artifacts.map((artifact) => artifact.nodeId ?? 'Final Output')).size === 1 ? '' : 's'}.`
        : 'No generated artifacts yet.',
      artifactIds,
      memoryWriteIds: [],
      errorIds: [],
    },
    {
      id: 'final-memory',
      label: 'Local memory saved',
      kind: 'memory' as const,
      status: run.memoryWrites.length ? 'ready' as const : 'empty' as const,
      detail: run.memoryWrites.length
        ? `${run.memoryWrites.length} memory write${run.memoryWrites.length === 1 ? '' : 's'} saved across ${new Set(run.memoryWrites.map((write) => write.storeId)).size} local store${new Set(run.memoryWrites.map((write) => write.storeId)).size === 1 ? '' : 's'}.`
        : 'No local memory writes yet.',
      artifactIds: [],
      memoryWriteIds,
      errorIds: [],
    },
    {
      id: 'final-review',
      label: run.errors.length ? 'Needs review' : 'Review state',
      kind: run.errors.length ? 'error' as const : 'review' as const,
      status: run.errors.length ? 'needs-review' as const : run.status === 'complete' ? 'ready' as const : 'empty' as const,
      detail: run.errors.length
        ? `${run.errors.length} issue${run.errors.length === 1 ? '' : 's'} recorded during the run.`
        : run.status === 'complete'
          ? 'Workflow completed without recorded run errors.'
          : 'Run the workflow to produce a review state.',
      artifactIds: [],
      memoryWriteIds: [],
      errorIds: run.errors.map((error) => error.id),
    },
    {
      id: 'final-workflow',
      label: 'Workflow path',
      kind: 'workflow' as const,
      status: stages.length ? 'ready' as const : 'empty' as const,
      detail: stages.length
        ? stages.map((stage) => stage.label).join(' -> ')
        : 'No workflow stages are available yet.',
      artifactIds,
      memoryWriteIds,
      errorIds: run.errors.map((error) => error.id),
    },
  ];

  return runOutputBundleSchema.parse({
    id: `bundle-${run.id}`,
    runId: run.id,
    workspaceId: run.workspaceId,
    goal: run.goal,
    status: run.status,
    summary,
    finalNode: {
      id: 'final-output',
      label: 'Final Output',
      ready: run.status === 'complete' && (run.artifacts.length > 0 || run.memoryWrites.length > 0),
      artifactIds,
      memoryWriteIds,
      surfaces: Array.from(surfaceSet),
    },
    finalCanvas: {
      headline: run.artifacts.length || run.memoryWrites.length
        ? 'Completed task canvas is ready.'
        : 'Final task canvas is waiting for a run.',
      detail: summary,
      cards: finalCanvasCards,
    },
    stages,
    artifacts: run.artifacts,
    memoryWrites: run.memoryWrites,
    sandbox: {
      enabled: true,
      root: `data/artifacts/${run.id}`,
      policies: [
        'Per-run artifact folder',
        'No secret values are returned to the browser',
        'Artifact reads are constrained to the run directory',
        'Future interpreter/image tools should write only through this bundle',
      ],
      surfaces: [
        {
          kind: 'text',
          label: 'Text and model outputs',
          ready: run.artifacts.some((artifact) => artifact.kind === 'model-output' || artifact.kind === 'text'),
          detail: 'Markdown and plain text outputs generated by agents.',
        },
        {
          kind: 'code',
          label: 'Code interpreter sandbox',
          ready: run.artifacts.some((artifact) => artifact.metadata?.surface === 'code' || artifact.metadata?.sandbox === 'code-interpreter'),
          detail: 'Reserved surface for isolated code execution artifacts, logs, and files.',
        },
        {
          kind: 'image',
          label: 'Image generation canvas',
          ready: run.artifacts.some((artifact) => artifact.metadata?.surface === 'image' || artifact.mimeType?.startsWith('image/')),
          detail: 'Reserved surface for generated images, masks, and visual previews.',
        },
        {
          kind: 'memory',
          label: 'Local memory',
          ready: run.memoryWrites.length > 0,
          detail: 'SQLite-backed memory writes created by the workflow.',
        },
      ],
    },
  });
}

export function getSimpleWorkflowTimeline(workspace: Workspace, run?: RunRecord): SimpleWorkflowTimeline {
  const agentById = new Map(workspace.nodes.map((node) => [node.id, node]));
  const stages = workspace.nodes.map((node, index) => {
    const incoming = workspace.edges.filter((edge) => edge.target === node.id);
    const outgoing = workspace.edges.filter((edge) => edge.source === node.id);
    const artifacts = run?.artifacts.filter((artifact) => artifact.nodeId === node.id) ?? [];
    const memoryWrites = run?.memoryWrites.filter((write) => write.nodeId === node.id) ?? [];
    const errors = run?.errors.filter((error) => error.nodeId === node.id) ?? [];
    const events = run?.events.filter((event) => event.nodeId === node.id) ?? [];
    const hasModelOutput = events.some((event) => event.kind === 'model-output');
    const hasRunning = events.some((event) => event.kind === 'agent-status');
    const hasProviderWarning = events.some((event) => event.kind === 'provider' && event.level === 'warning');
    const status: AgentStatus = errors.length
      ? 'failed'
      : artifacts.length || hasModelOutput
        ? 'complete'
        : hasRunning
          ? 'running'
          : run?.status === 'queued'
            ? 'queued'
            : node.data.status;
    const detail = errors.length
      ? errors[0]?.message ?? 'This agent needs review.'
      : artifacts.length
        ? `${artifacts.length} output${artifacts.length === 1 ? '' : 's'} published.`
        : memoryWrites.length
          ? `${memoryWrites.length} memory write${memoryWrites.length === 1 ? '' : 's'} saved.`
          : incoming.length
            ? `Waits for ${incoming.map((edge) => agentById.get(edge.source)?.data.label ?? edge.source).join(', ')}.`
            : 'Starts from the project goal.';

    return {
      index: index + 1,
      nodeId: node.id,
      label: node.data.label,
      role: node.data.role,
      status,
      detail,
      contextLabel: `${incoming.length} reads · ${outgoing.length} writes · ${node.data.memoryAccess.length} memories`,
      badge: errors.length ? 'needs review' : artifacts.length ? 'outputs' : memoryWrites.length ? 'memory' : hasProviderWarning ? 'fallback' : status,
      artifactCount: artifacts.length,
      memoryWriteCount: memoryWrites.length,
      errorCount: errors.length,
    };
  });

  return {
    status: run?.status ?? 'draft',
    summary: run
      ? `${run.status} · ${run.artifacts.length} outputs · ${run.memoryWrites.length} memory writes · ${run.errors.length} errors`
      : `${workspace.nodes.length} agents · ${workspace.edges.length} context channels · ${workspace.memoryStores.length} memory stores`,
    counts: {
      agents: workspace.nodes.length,
      contextChannels: workspace.edges.length,
      memoryStores: workspace.memoryStores.length,
      artifacts: run?.artifacts.length ?? 0,
      memoryWrites: run?.memoryWrites.length ?? 0,
      errors: run?.errors.length ?? 0,
    },
    stages,
  };
}

export function getWorkspaceTimelineDirectory(workspace: Workspace, run?: RunRecord): WorkspaceTimelineDirectory {
  const timeline = getSimpleWorkflowTimeline(workspace, run);
  const outputBundle = run ? getRunOutputBundle(workspace, run) : undefined;
  const surfaces = outputBundle?.finalNode.surfaces ?? ['text', 'memory', 'review'];
  const finalStatus: WorkspaceTimelineDirectory['finalOutput']['status'] = run?.errors.length
    ? 'needs-review'
    : run && (run.artifacts.length || run.memoryWrites.length)
      ? 'ready'
      : 'waiting';

  return {
    headline: timeline.status === 'draft' ? 'Draft workflow timeline' : `${timeline.status} workflow timeline`,
    summary: timeline.summary,
    rows: timeline.stages.map((stage) => ({
      id: `timeline-${stage.nodeId}`,
      index: stage.index,
      nodeId: stage.nodeId,
      label: stage.label,
      status: stage.status,
      detail: stage.detail,
      handoff: stage.contextLabel,
      outputs: `${stage.artifactCount} output${stage.artifactCount === 1 ? '' : 's'}`,
      memory: `${stage.memoryWriteCount} memory write${stage.memoryWriteCount === 1 ? '' : 's'}`,
      errors: `${stage.errorCount} error${stage.errorCount === 1 ? '' : 's'}`,
    })),
    finalOutput: {
      label: outputBundle?.finalNode.label ?? 'Final Output',
      status: finalStatus,
      detail: outputBundle?.summary ?? 'Run the workflow to collect model outputs, memory writes, artifacts, and review notes.',
      surfaces,
    },
    counts: timeline.counts,
  };
}

export function getWorkspaceWorkflowMap(workspace: Workspace, run?: RunRecord): WorkspaceWorkflowMap {
  const visibilityMap = getWorkspaceVisibilityMap(workspace);
  const memory = getWorkspaceMemoryRouting(workspace, run?.memoryWrites ?? []);
  const timeline = getSimpleWorkflowTimeline(workspace, run);
  const orderedNodes = [...workspace.nodes].sort((a, b) => (a.position.x - b.position.x) || (a.position.y - b.position.y));
  const stageById = new Map(timeline.stages.map((stage) => [stage.nodeId, stage]));
  const memoryById = new Map(workspace.memoryStores.map((store) => [store.id, store.name]));
  const toolById = new Map(agentToolCatalog.map((tool) => [tool.id, tool.label]));
  const integrationCount = workspace.nodes.reduce((total, node) => total + node.data.mcpConnections.length, 0);
  const surfaceSet = new Set<OutputSurfaceKind>();

  for (const artifact of run?.artifacts ?? []) {
    if (artifact.kind === 'json') {
      surfaceSet.add('data');
    } else if (artifact.metadata?.surface === 'code' || artifact.metadata?.sandbox === 'code-interpreter') {
      surfaceSet.add('code');
    } else if (artifact.metadata?.surface === 'image' || artifact.mimeType?.startsWith('image/')) {
      surfaceSet.add('image');
    } else if (artifact.metadata?.surface === 'review') {
      surfaceSet.add('review');
    } else {
      surfaceSet.add('text');
    }
  }
  if (run?.memoryWrites.length) {
    surfaceSet.add('memory');
  }
  if (!surfaceSet.size) {
    surfaceSet.add('text');
    surfaceSet.add('memory');
    surfaceSet.add('review');
  }

  const path = orderedNodes.map((node, index) => {
    const incoming = visibilityMap.channels.filter((channel) => channel.targetId === node.id);
    const outgoing = visibilityMap.channels.filter((channel) => channel.sourceId === node.id);
    const stage = stageById.get(node.id);
    return {
      index: index + 1,
      nodeId: node.id,
      label: node.data.label,
      role: node.data.role,
      status: stage?.status ?? node.data.status,
      provider: pipelineProviderLabel(node, workspace.providers),
      action: node.data.goal,
      tools: (node.data.approvedTools ?? ['memory.recall', 'output.note']).map((toolId) => toolById.get(toolId) ?? toolId),
      reads: incoming.length ? incoming.map((channel) => channel.sourceLabel) : ['Project goal'],
      writes: outgoing.length ? outgoing.map((channel) => channel.targetLabel) : ['Final output'],
      memory: node.data.memoryAccess.length
        ? node.data.memoryAccess.map((storeId) => memoryById.get(storeId) ?? storeId)
        : ['No local memory'],
      integrations: node.data.mcpConnections.length
        ? node.data.mcpConnections.map((connection) => connection.name)
        : ['No integration required'],
      enabledIntegrations: node.data.mcpConnections.filter((connection) => connection.enabled).map((connection) => connection.name),
      helpers: node.data.subAgentPolicy.enabled
        ? `Can spawn up to ${node.data.subAgentPolicy.maxSubAgents} helpers`
        : 'Single focused agent',
      timeline: {
        detail: stage?.detail ?? 'Waiting for the workflow to run.',
        badge: stage?.badge ?? node.data.status,
        artifactCount: stage?.artifactCount ?? 0,
        memoryWriteCount: stage?.memoryWriteCount ?? 0,
        errorCount: stage?.errorCount ?? 0,
      },
    };
  });

  const goalText = workspace.objective.trim();
  const pathLabel = path.length ? `${path.map((step) => step.label).join(' -> ')} -> Final Output` : 'Add an agent to begin';
  const ready = run?.status === 'complete' && Boolean((run.artifacts.length || run.memoryWrites.length));

  return {
    headline: `${pathLabel}. ${visibilityMap.channels.length} visible context channel${visibilityMap.channels.length === 1 ? '' : 's'}, ${memory.counts.stores} local memor${memory.counts.stores === 1 ? 'y' : 'ies'}, ${integrationCount} integration${integrationCount === 1 ? '' : 's'}.`,
    goal: {
      set: Boolean(goalText),
      text: goalText || 'Set the project goal before running the workflow.',
    },
    path,
    context: visibilityMap.channels,
    memory,
    finalOutput: {
      label: 'Final Output',
      ready,
      summary: ready
        ? `${run.artifacts.length} artifact${run.artifacts.length === 1 ? '' : 's'} and ${run.memoryWrites.length} memory write${run.memoryWrites.length === 1 ? '' : 's'} are ready.`
        : 'Run the workflow and the final node will collect outputs, memory writes, code, images, and review notes.',
      surfaces: Array.from(surfaceSet),
    },
    counts: {
      agents: workspace.nodes.length,
      contextChannels: visibilityMap.channels.length,
      memoryStores: memory.counts.stores,
      integrations: integrationCount,
      artifacts: run?.artifacts.length ?? 0,
      memoryWrites: run?.memoryWrites.length ?? 0,
    },
  };
}

export function getWorkspaceVisibilityMap(workspace: Workspace): WorkspaceVisibilityMap {
  const agentById = new Map(workspace.nodes.map((node) => [node.id, node]));

  return {
    channels: workspace.edges.map((edge) => ({
      id: edge.id,
      sourceId: edge.source,
      sourceLabel: agentById.get(edge.source)?.data.label ?? edge.source,
      targetId: edge.target,
      targetLabel: agentById.get(edge.target)?.data.label ?? edge.target,
      channel: edge.data.channel,
      payload: edge.data.payload,
      guard: edge.data.guard,
    })),
    memoryStores: workspace.memoryStores.map((memory) => {
      const agents = workspace.nodes.filter((node) => node.data.memoryAccess.includes(memory.id));
      return {
        id: memory.id,
        name: memory.name,
        kind: memory.kind,
        scope: memory.scope,
        permissions: memory.permissions,
        agentIds: agents.map((agent) => agent.id),
        agentLabels: agents.map((agent) => agent.data.label),
      };
    }),
    agents: workspace.nodes.map((node) => ({
      id: node.id,
      label: node.data.label,
      readsFrom: workspace.edges.filter((edge) => edge.target === node.id).map((edge) => edge.source),
      writesTo: workspace.edges.filter((edge) => edge.source === node.id).map((edge) => edge.target),
      memoryStoreIds: node.data.memoryAccess,
      mcpConnectionIds: node.data.mcpConnections.map((connection) => connection.id),
    })),
  };
}

export function getWorkspaceMemoryRouting(workspace: Workspace, memoryWrites: MemoryWrite[] = []): WorkspaceMemoryRouting {
  const stores = workspace.memoryStores.map((memory) => {
    const agents = workspace.nodes.filter((node) => node.data.memoryAccess.includes(memory.id));
    const readerLabels = memory.permissions.some((permission) => permission === 'read' || permission === 'retrieve')
      ? agents.map((node) => node.data.label)
      : [];
    const writerLabels = memory.permissions.some((permission) => permission === 'write' || permission === 'summarize')
      ? agents.map((node) => node.data.label)
      : [];
    const writes = memoryWrites.filter((write) => write.storeId === memory.id);

    return {
      id: memory.id,
      name: memory.name,
      kind: memory.kind,
      scope: memory.scope,
      permissions: memory.permissions,
      retention: memory.retention,
      agentIds: agents.map((node) => node.id),
      readerLabels,
      writerLabels,
      writeCount: writes.length,
      lastWriteSummary: writes[0]?.summary,
    };
  });
  const readers = new Set(stores.flatMap((store) => store.readerLabels));
  const writers = new Set(stores.flatMap((store) => store.writerLabels));

  return {
    summary: stores.length
      ? `${stores.length} local memory store${stores.length === 1 ? '' : 's'} route context between ${readers.size} reader${readers.size === 1 ? '' : 's'} and ${writers.size} writer${writers.size === 1 ? '' : 's'}.`
      : 'No local memory stores are configured yet.',
    stores,
    counts: {
      stores: stores.length,
      readers: readers.size,
      writers: writers.size,
      writes: memoryWrites.length,
    },
  };
}

export function getWorkspaceMemoryDirectory(workspace: Workspace, memoryWrites: MemoryWrite[] = []): WorkspaceMemoryDirectory {
  const routing = getWorkspaceMemoryRouting(workspace, memoryWrites);
  return {
    headline: `${routing.counts.stores} local memory store${routing.counts.stores === 1 ? '' : 's'}`,
    summary: routing.summary,
    rows: routing.stores.map((store) => ({
      id: store.id,
      name: store.name,
      location: `${store.kind} · ${store.scope} · ${store.retention}`,
      readers: store.readerLabels.length ? store.readerLabels.join(', ') : 'No readers yet',
      writers: store.writerLabels.length ? store.writerLabels.join(', ') : 'No writers yet',
      savedWrites: store.writeCount,
      lastWrite: store.lastWriteSummary ?? 'No saved writes yet',
      permissions: store.permissions.join(', '),
    })),
    counts: routing.counts,
  };
}

export function getWorkspaceStorageDirectory(
  _workspace: Workspace,
  runs: RunRecord[] = [],
  memoryWrites: MemoryWrite[] = [],
  workflowSnapshotCount = 0,
): WorkspaceStorageDirectory {
  const artifactCount = runs.reduce((total, run) => total + run.artifacts.length, 0);
  const counts = {
    workspaceRecords: 1,
    runs: runs.length,
    memoryWrites: memoryWrites.length,
    artifacts: artifactCount,
    workflowSnapshots: workflowSnapshotCount,
  };

  return {
    headline: 'Local storage directory',
    summary: `${counts.runs} run${counts.runs === 1 ? '' : 's'}, ${counts.memoryWrites} memory write${counts.memoryWrites === 1 ? '' : 's'}, and ${counts.artifacts} artifact${counts.artifacts === 1 ? '' : 's'} are stored on this machine.`,
    rows: [
      {
        id: 'workspace-sqlite',
        label: 'Workspace database',
        kind: 'sqlite',
        location: 'data/agentbuilder.sqlite',
        contains: 'Workspace graph, agents, providers, memory stores, runs, memory writes, and saved workflow library rows.',
        inspectableFrom: 'Builder, Dashboard, Profile',
        count: counts.workspaceRecords,
      },
      {
        id: 'memory-entries',
        label: 'Agent memory writes',
        kind: 'sqlite',
        location: 'SQLite table: memory_entries',
        contains: 'Per-agent memory summaries, full write payloads, source artifact ids, and provider metadata.',
        inspectableFrom: 'Memory directory and selected-agent Memory tab',
        count: counts.memoryWrites,
      },
      {
        id: 'run-artifacts',
        label: 'Generated files and artifacts',
        kind: 'folder',
        location: 'data/artifacts/<run-id>/',
        contains: 'Model outputs, code sandbox files, image canvases, MCP tool results, and final output files.',
        inspectableFrom: 'Outputs page and selected-agent Outputs tab',
        count: counts.artifacts,
      },
      {
        id: 'workflow-library',
        label: 'Saved workflow library',
        kind: 'sqlite',
        location: 'SQLite table: workflow_snapshots',
        contains: 'Reusable workflow designs saved from the Dashboard or Builder.',
        inspectableFrom: 'Dashboard workflow library',
        count: counts.workflowSnapshots,
      },
    ],
    counts,
  };
}

export function getWorkspaceIntegrationDirectory(
  workspace: Workspace,
  statuses: IntegrationConnectionStatus[] = [],
): WorkspaceIntegrationDirectory {
  const statusById = new Map(statuses.map((status) => [status.connectionId, status]));
  const rows = workspace.nodes.flatMap((node) =>
    node.data.mcpConnections.map((connection) => {
      const status = statusById.get(connection.id);
      const fallbackStatus: IntegrationConnectionStatus['status'] = connection.enabled
        ? connection.requiredEnvKeys.length || connection.url || connection.command
          ? 'configured'
          : 'missing-config'
        : 'disabled';
      return {
        id: connection.id,
        agentId: node.id,
        agentLabel: node.data.label,
        name: connection.name,
        kind: connection.kind,
        category: connection.category,
        enabled: connection.enabled,
        status: status?.status ?? fallbackStatus,
        detail: status?.detail ?? (connection.enabled ? connection.description : 'Connection is disabled for this agent.'),
        permissions: connection.permissions.join(', '),
        setup: connection.requiredEnvKeys.length
          ? `Needs ${connection.requiredEnvKeys.join(', ')}`
          : connection.setupHint ?? 'No secret required',
      };
    }),
  );
  const enabled = rows.filter((row) => row.enabled).length;
  const ready = rows.filter((row) => row.status === 'configured' || row.status === 'reachable').length;
  const needsSetup = rows.filter((row) => row.status === 'missing-config' || row.status === 'unreachable').length;

  return {
    headline: `${rows.length} integration connection${rows.length === 1 ? '' : 's'}`,
    summary: rows.length
      ? 'Each row shows which agent owns the integration, what access it grants, and whether setup is complete.'
      : 'No integrations are attached yet. Add project files, local tools, or a trusted MCP server to an agent when needed.',
    rows,
    counts: {
      connections: rows.length,
      enabled,
      ready,
      needsSetup,
    },
  };
}

export function applyMemoryStoreAccessToWorkspace(
  workspace: Workspace,
  nodeId: string,
  storeId: string,
  action: MemoryAccessAction = 'toggle',
): AppliedMemoryStoreAccess {
  const targetNode = workspace.nodes.find((node) => node.id === nodeId);
  if (!targetNode) {
    throw new Error('Agent not found');
  }
  const store = workspace.memoryStores.find((memory) => memory.id === storeId);
  if (!store) {
    throw new Error('Memory store not found');
  }

  const currentlyAttached = targetNode.data.memoryAccess.includes(storeId);
  const shouldAttach = action === 'attach' || (action === 'toggle' && !currentlyAttached);
  const nextAccess = shouldAttach
    ? Array.from(new Set([...targetNode.data.memoryAccess, storeId]))
    : targetNode.data.memoryAccess.filter((id) => id !== storeId);
  const safeAccess = nextAccess.length ? nextAccess : ['workspace-sqlite'];

  const nextWorkspace = {
    ...workspace,
    nodes: workspace.nodes.map((node) =>
      node.id === nodeId
        ? { ...node, data: { ...node.data, memoryAccess: safeAccess } }
        : node,
    ),
  };

  return {
    workspace: workspaceSchema.parse(nextWorkspace),
    nodeId,
    storeId,
    store,
    attached: safeAccess.includes(storeId),
    message: safeAccess.includes(storeId)
      ? `${targetNode.data.label} can now use ${store.name}.`
      : `${targetNode.data.label} no longer uses ${store.name}.`,
  };
}

export function updateWorkspaceObjective(workspace: Workspace, objective: string): AppliedWorkspaceObjective {
  const nextObjective = objective.trim();
  const nextWorkspace = workspaceSchema.parse({
    ...workspace,
    objective: nextObjective,
  });

  return {
    workspace: nextWorkspace,
    objective: nextObjective,
    message: nextObjective ? 'Saved the project goal for this workflow.' : 'Cleared the project goal.',
  };
}

export function updateAgentInWorkspace(workspace: Workspace, nodeId: string, patch: Partial<AgentData>): AppliedAgentUpdate {
  const targetNode = workspace.nodes.find((node) => node.id === nodeId);
  if (!targetNode) {
    throw new Error(`Agent ${nodeId} was not found.`);
  }

  const nextAgent = agentDataSchema.parse({
    ...targetNode.data,
    ...patch,
  });
  const nextWorkspace = workspaceSchema.parse({
    ...workspace,
    nodes: workspace.nodes.map((node) => (node.id === nodeId ? { ...node, data: nextAgent } : node)),
  });

  return {
    workspace: nextWorkspace,
    nodeId,
    agent: nextAgent,
    message: `Saved ${nextAgent.label}'s agent settings.`,
  };
}

export function getCanvasVisibilityLens(workspace: Workspace): CanvasVisibilityLens {
  const visibilityMap = getWorkspaceVisibilityMap(workspace);
  const integrations = workspace.nodes.flatMap((node) =>
    node.data.mcpConnections.map((connection) => ({
      id: `${node.id}:${connection.id}`,
      agentId: node.id,
      agentLabel: node.data.label,
      connectionId: connection.id,
      name: connection.name,
      kind: connection.kind,
      category: connection.category,
      enabled: connection.enabled,
      permissions: connection.permissions,
      requiredEnvKeys: connection.requiredEnvKeys,
    })),
  );

  return {
    counts: {
      context: visibilityMap.channels.length,
      memory: visibilityMap.memoryStores.length,
      integrations: integrations.length,
    },
    context: visibilityMap.channels,
    memory: visibilityMap.memoryStores,
    integrations,
  };
}

export function getPlainWorkflowBrief(workspace: Workspace): PlainWorkflowBrief {
  const map = getWorkspaceVisibilityMap(workspace);
  const orderedAgents = [...workspace.nodes].sort((a, b) => (a.position.x - b.position.x) || (a.position.y - b.position.y));
  const agentPath = orderedAgents.map((node) => node.data.label).join(' -> ');
  const memoryLinks = map.memoryStores
    .filter((memory) => memory.agentLabels.length)
    .map((memory) => `${memory.name}: ${memory.agentLabels.join(', ')}`);
  const integrationLinks = workspace.nodes
    .filter((node) => node.data.mcpConnections.length)
    .map((node) => `${node.data.label}: ${node.data.mcpConnections.map((connection) => connection.name).join(', ')}`);

  return {
    agents: agentPath ? `${agentPath} -> Final Output` : 'Add an agent to begin the workflow.',
    context: map.channels.length
      ? map.channels.slice(0, 3).map((channel) => `${channel.sourceLabel} shares ${channel.channel} with ${channel.targetLabel}`).join('; ')
      : 'No context channels yet. Connect agents to show what gets passed along.',
    memory: memoryLinks.length
      ? memoryLinks.slice(0, 2).join('; ')
      : 'No local memory is attached yet. Add memory to agents that should remember useful work.',
    integrations: integrationLinks.length
      ? integrationLinks.slice(0, 2).join('; ')
      : 'No integrations attached yet. Add only the project files, tools, or APIs an agent needs.',
  };
}

export function getGuidedCanvasActions(workspace: Workspace): GuidedCanvasAction[] {
  const hasMultipleAgents = workspace.nodes.length >= 2;
  const hasChannels = workspace.edges.length > 0;
  const agentsWithoutMemory = workspace.nodes.filter((node) => node.data.memoryAccess.length === 0);
  const integrationCount = workspace.nodes.reduce((total, node) => total + node.data.mcpConnections.length, 0);

  return [
    {
      id: 'add-agent',
      label: 'Add agent',
      detail: hasMultipleAgents ? `${workspace.nodes.length} agents on the canvas.` : 'Add a worker, reviewer, researcher, or planner.',
      status: hasMultipleAgents ? 'available' : 'recommended',
    },
    {
      id: 'connect-agents',
      label: 'Connect',
      detail: hasChannels ? `${workspace.edges.length} visible context channel${workspace.edges.length === 1 ? '' : 's'}.` : 'Connect agents so context sharing is visible.',
      status: hasChannels ? 'done' : 'recommended',
    },
    {
      id: 'add-memory',
      label: 'Add memory',
      detail: agentsWithoutMemory.length
        ? `${agentsWithoutMemory.length} agent${agentsWithoutMemory.length === 1 ? '' : 's'} still need local memory.`
        : 'Agents have local memory access.',
      status: agentsWithoutMemory.length ? 'recommended' : 'done',
    },
    {
      id: 'add-integration',
      label: 'Add integration',
      detail: integrationCount ? `${integrationCount} integration${integrationCount === 1 ? '' : 's'} attached for review.` : 'Attach project files, local tools, or a trusted API when needed.',
      status: integrationCount ? 'available' : 'recommended',
    },
  ];
}

export function getWorkspaceGuidance(workspace: Workspace): WorkspaceGuidance {
  return {
    visibilityMap: getWorkspaceVisibilityMap(workspace),
    plainBrief: getPlainWorkflowBrief(workspace),
    guidedActions: getGuidedCanvasActions(workspace),
    canvasLens: getCanvasVisibilityLens(workspace),
    workflowMap: getWorkspaceWorkflowMap(workspace),
    agentDirectory: getAgentWorkflowDirectory(workspace),
    timelineDirectory: getWorkspaceTimelineDirectory(workspace),
    modelDirectory: getWorkspaceModelDirectory(workspace),
    memoryDirectory: getWorkspaceMemoryDirectory(workspace),
    integrationDirectory: getWorkspaceIntegrationDirectory(workspace),
    agentJobCards: getAgentJobCards(workspace),
    connectionCards: getConnectionHandoffCards(workspace),
  };
}

export const workflowPresetIds = ['build-review', 'research-build-review', 'memory-research'] as const;
export type WorkflowPresetId = (typeof workflowPresetIds)[number];

export type WorkflowTemplate = {
  id: WorkflowPresetId;
  label: string;
  shortLabel: string;
  description: string;
  exampleGoal: string;
  integrations: Array<{
    agent: string;
    templateId: string;
    purpose: string;
  }>;
  memoryPlan: string;
  outputSurfaces: OutputSurfaceKind[];
};

export type WorkflowPipelineStep = {
  index: number;
  agent: string;
  role: string;
  action: string;
  provider: string;
  reads: string;
  writes: string;
  integrations: string[];
  memory: string[];
  helpers: string;
};

export type WorkflowPipelineGuide = {
  id: WorkflowPresetId;
  label: string;
  headline: string;
  exampleGoal: string;
  steps: WorkflowPipelineStep[];
  integrations: WorkflowTemplate['integrations'];
  memoryPlan: string;
  outputSurfaces: OutputSurfaceKind[];
  finalCanvas: string;
};

export const agentBlueprintIds = ['planner', 'builder', 'reviewer', 'researcher'] as const;
export type AgentBlueprintId = (typeof agentBlueprintIds)[number];

export type AgentBlueprint = {
  id: AgentBlueprintId;
  label: string;
  role: string;
  summary: string;
  providerId: string;
  memoryAccess: string[];
  purpose: string;
  goal: string;
  tools: string[];
  contextPolicy: string;
  lifecycle: AgentData['lifecycle'];
  parallelism: number;
  mcpTemplateIds: string[];
  subAgentPolicy: SubAgentPolicy;
};

export const workflowTemplates: WorkflowTemplate[] = [
  {
    id: 'build-review',
    label: 'Build a working feature',
    shortLabel: 'Build',
    description: 'OpenAI Planner scopes the work, Qwen 7B Builder creates the artifact locally, and OpenAI Reviewer checks the result.',
    exampleGoal: 'Build a small dashboard feature from local project files, run a sandbox summary, and produce review notes.',
    integrations: [
      { agent: 'Planner', templateId: 'project-files', purpose: 'Read local requirements and existing project context.' },
      { agent: 'Builder', templateId: 'project-files', purpose: 'Read and write implementation artifacts from the project workspace.' },
      { agent: 'Reviewer', templateId: 'github', purpose: 'Optionally connect review output to issues or pull requests.' },
    ],
    memoryPlan: 'Planner and Reviewer write decisions to Workspace Memory; Builder writes implementation summaries and limitations.',
    outputSurfaces: ['text', 'code', 'memory', 'review'],
  },
  {
    id: 'research-build-review',
    label: 'Research-backed deliverable',
    shortLabel: 'Research',
    description: 'OpenAI Planner coordinates research, Qwen 7B Builder turns evidence into an output, and Reviewer validates sources.',
    exampleGoal: 'Research a product workflow, collect browser evidence, build a concise deliverable, and review citations.',
    integrations: [
      { agent: 'Researcher', templateId: 'browser-automation', purpose: 'Inspect pages, collect evidence, and capture visual context.' },
      { agent: 'Builder', templateId: 'project-files', purpose: 'Turn the evidence pack into a local artifact.' },
      { agent: 'Reviewer', templateId: 'remote-http', purpose: 'Optionally call a trusted external review MCP service.' },
    ],
    memoryPlan: 'Researcher writes evidence into Retrieval Vault; Builder and Reviewer write compact reusable conclusions.',
    outputSurfaces: ['text', 'image', 'memory', 'review'],
  },
  {
    id: 'memory-research',
    label: 'Reusable knowledge base',
    shortLabel: 'Memory',
    description: 'Agents collect evidence, write local memory, Qwen 7B synthesizes it, and OpenAI Reviewer approves reusable knowledge.',
    exampleGoal: 'Build a local knowledge base from database/project context and produce a reusable synthesis for future workflows.',
    integrations: [
      { agent: 'Researcher', templateId: 'postgres', purpose: 'Read structured operational or analytics context.' },
      { agent: 'Synthesizer', templateId: 'project-files', purpose: 'Write reusable summaries and local knowledge artifacts.' },
      { agent: 'Reviewer', templateId: 'slack', purpose: 'Optionally publish approved summaries to an operations channel.' },
    ],
    memoryPlan: 'Researcher writes source facts to Retrieval Vault; Synthesizer writes durable summaries to Workspace Memory.',
    outputSurfaces: ['text', 'data', 'memory', 'review'],
  },
];

export const agentBlueprints: AgentBlueprint[] = [
  {
    id: 'planner',
    label: 'Planner',
    role: 'Goal decomposer',
    summary: 'Breaks a project goal into scoped work packets and acceptance checks.',
    providerId: 'openai',
    memoryAccess: ['workspace-sqlite'],
    purpose: 'Turn the project goal into executable steps for specialist agents.',
    goal: 'Produce a staged plan, risks, dependencies, and acceptance checks.',
    tools: ['graph-editor', 'task-router'],
    contextPolicy: 'Reads the project goal and writes compact task packets for downstream agents.',
    lifecycle: 'persistent',
    parallelism: 2,
    mcpTemplateIds: [],
    subAgentPolicy: {
      enabled: true,
      strategy: 'auto',
      maxSubAgents: 3,
      spawnWhen: 'Split independent planning, risk, and acceptance-check work.',
      inheritMemory: true,
    },
  },
  {
    id: 'builder',
    label: 'Builder',
    role: 'Local GPU builder',
    summary: 'Uses vLLM on the local GPU to create runnable artifacts.',
    providerId: 'vllm',
    memoryAccess: ['workspace-sqlite', 'scratchpad'],
    purpose: 'Create artifacts from plans and evidence using local GPU inference.',
    goal: 'Deliver runnable outputs, commands, assumptions, and limitations.',
    tools: ['interpreter', 'filesystem'],
    contextPolicy: 'Reads upstream plans and writes artifacts plus concise implementation notes.',
    lifecycle: 'persistent',
    parallelism: 2,
    mcpTemplateIds: ['project-files'],
    subAgentPolicy: {
      enabled: true,
      strategy: 'build',
      maxSubAgents: 2,
      spawnWhen: 'Use temporary helpers for separable implementation or verification tasks.',
      inheritMemory: true,
    },
  },
  {
    id: 'reviewer',
    label: 'Reviewer',
    role: 'Quality reviewer',
    summary: 'Checks outputs, memory writes, and handoffs before completion.',
    providerId: 'openai',
    memoryAccess: ['workspace-sqlite'],
    purpose: 'Review artifacts for correctness, safety, and completeness.',
    goal: 'Approve the result or return a focused revision request.',
    tools: ['test-runner', 'diff-reader'],
    contextPolicy: 'Reads final artifacts and writes approval, critique, or targeted defects.',
    lifecycle: 'on-demand',
    parallelism: 1,
    mcpTemplateIds: [],
    subAgentPolicy: {
      enabled: false,
      strategy: 'off',
      maxSubAgents: 0,
      spawnWhen: 'Reviewer stays single-agent unless explicitly enabled.',
      inheritMemory: true,
    },
  },
  {
    id: 'researcher',
    label: 'Researcher',
    role: 'Evidence collector',
    summary: 'Collects context and writes reusable evidence into project memory.',
    providerId: 'openrouter',
    memoryAccess: ['retrieval-vault', 'scratchpad'],
    purpose: 'Gather and normalize source-backed context for downstream agents.',
    goal: 'Return reusable evidence packs with uncertainty and source notes.',
    tools: ['browser', 'document-loader'],
    contextPolicy: 'Reads research briefs and writes compact evidence packs into shared memory.',
    lifecycle: 'on-demand',
    parallelism: 6,
    mcpTemplateIds: ['project-files'],
    subAgentPolicy: {
      enabled: true,
      strategy: 'research',
      maxSubAgents: 4,
      spawnWhen: 'Split source gathering, extraction, and uncertainty checks.',
      inheritMemory: true,
    },
  },
];

function modelModeForProvider(provider: ModelProvider | undefined): AgentData['modelMode'] {
  return provider?.kind === 'local' ? 'local-open-source' : provider?.kind === 'router' ? 'open-router' : 'closed-api';
}

function subAgentPolicyForRole(label: string, parallelism: number): SubAgentPolicy {
  if (label === 'Reviewer') {
    return {
      enabled: false,
      strategy: 'off',
      maxSubAgents: 0,
      spawnWhen: 'Reviewer stays single-agent unless explicitly enabled.',
      inheritMemory: true,
    };
  }
  const strategy = label === 'Researcher' ? 'research' : label === 'Builder' || label === 'Synthesizer' ? 'build' : 'auto';
  return {
    enabled: parallelism > 1,
    strategy,
    maxSubAgents: Math.min(Math.max(parallelism - 1, 0), 4),
    spawnWhen: 'Split separable work into temporary helpers when it reduces risk or latency.',
    inheritMemory: true,
  };
}

export function defaultApprovedToolsForAgent(label: string, tools: string[] = [], mcpTemplateIds: string[] = []): AgentToolId[] {
  const text = `${label} ${tools.join(' ')} ${mcpTemplateIds.join(' ')}`.toLowerCase();
  const approved = new Set<AgentToolId>(['memory.recall', 'output.note']);
  if (/builder|synthesizer|interpreter|code|filesystem|package|test/.test(text)) {
    approved.add('code.run');
    approved.add('output.canvas');
  }
  if (mcpTemplateIds.some((templateId) => templateId === 'remote-http')) {
    approved.add('mcp.call');
  }
  return [...approved];
}

export function createAgentFromBlueprint(
  blueprintId: AgentBlueprintId,
  id: string,
  position: GraphNode['position'],
  providers: ModelProvider[] = defaultProviders,
): GraphNode {
  const blueprint = agentBlueprints.find((item) => item.id === blueprintId) ?? agentBlueprints[0];
  const providerById = new Map(providers.map((provider) => [provider.id, provider]));
  const selected = providerById.get(blueprint.providerId) ?? providerById.get('vllm') ?? providers[0] ?? defaultProviders[0];

  return {
    id,
    type: 'agent',
    position,
    data: {
      label: blueprint.label,
      role: blueprint.role,
      purpose: blueprint.purpose,
      goal: blueprint.goal,
      modelProviderId: selected.id,
      modelName: selected.models[0] ?? 'Qwen/Qwen2.5-7B-Instruct',
      modelMode: modelModeForProvider(selected),
      requiresGpu: selected.requiresGpu,
      status: 'idle',
      memoryAccess: blueprint.memoryAccess,
      tools: blueprint.tools,
      approvedTools: defaultApprovedToolsForAgent(blueprint.label, blueprint.tools, blueprint.mcpTemplateIds),
      mcpConnections: blueprint.mcpTemplateIds.map((templateId, index) =>
        createMcpConnectionFromTemplate(templateId, `${id}-mcp-${templateId}-${index + 1}`),
      ),
      contextPolicy: blueprint.contextPolicy,
      lifecycle: blueprint.lifecycle,
      parallelism: blueprint.parallelism,
      subAgentPolicy: blueprint.subAgentPolicy,
    },
  };
}

function uniqueWorkspaceId(existingIds: string[], prefix: string): string {
  const existing = new Set(existingIds);
  let index = existing.size + 1;
  let id = `${prefix}-${index}`;
  while (existing.has(id)) {
    index += 1;
    id = `${prefix}-${index}`;
  }
  return id;
}

function nextAgentBlueprint(workspace: Workspace): AgentBlueprintId {
  const labels = new Set(workspace.nodes.map((node) => node.data.label.toLowerCase()));
  if (!labels.has('builder')) return 'builder';
  if (!labels.has('reviewer')) return 'reviewer';
  if (!labels.has('researcher')) return 'researcher';
  return 'planner';
}

export function applyGuidedCanvasActionToWorkspace(
  workspace: Workspace,
  actionId: GuidedCanvasActionId,
  options: { nodeId?: string; templateId?: string } = {},
): AppliedGuidedCanvasAction {
  const next = cloneWorkspace(workspace);

  if (actionId === 'add-agent') {
    const blueprintId = nextAgentBlueprint(next);
    const id = uniqueWorkspaceId(next.nodes.map((node) => node.id), `agent-${blueprintId}`);
    const node = createAgentFromBlueprint(
      blueprintId,
      id,
      { x: 100 + next.nodes.length * 80, y: 160 + (next.nodes.length % 3) * 80 },
      next.providers,
    );
    next.nodes.push(node);
    return {
      workspace: workspaceSchema.parse(next),
      selectedNodeId: id,
      message: `Added ${node.data.label}. Edit its goal, memory, and integrations from the inspector.`,
    };
  }

  if (actionId === 'connect-agents') {
    const orderedNodes = [...next.nodes].sort((a, b) => (a.position.x - b.position.x) || (a.position.y - b.position.y));
    for (let index = 0; index < orderedNodes.length - 1; index += 1) {
      const source = orderedNodes[index];
      const target = orderedNodes[index + 1];
      if (!source || !target || next.edges.some((edge) => edge.source === source.id && edge.target === target.id)) {
        continue;
      }
      const edge: GraphEdge = {
        id: uniqueWorkspaceId(next.edges.map((item) => item.id), 'edge-guided'),
        source: source.id,
        target: target.id,
        type: 'smoothstep',
        animated: true,
        label: 'shares context',
        data: {
          channel: 'context',
          payload: 'Compact context packet',
          guard: 'Source agent completed',
        },
      };
      next.edges.push(edge);
      return {
        workspace: workspaceSchema.parse(next),
        selectedNodeId: target.id,
        selectedEdgeId: edge.id,
        message: `Connected ${source.data.label} to ${target.data.label} with a visible context channel.`,
      };
    }
    return {
      workspace: workspaceSchema.parse(next),
      selectedNodeId: orderedNodes[0]?.id,
      message: 'All adjacent agents already have visible context channels.',
    };
  }

  if (actionId === 'add-memory') {
    const id = uniqueWorkspaceId(next.memoryStores.map((memory) => memory.id), 'memory-local');
    const memory: MemoryStore = {
      id,
      name: `Local Memory ${next.memoryStores.length + 1}`,
      kind: 'sqlite',
      scope: 'project',
      description: 'Project-local memory for durable agent notes, decisions, and reusable context.',
      permissions: ['read', 'write', 'summarize', 'retrieve'],
      retention: 'Stored locally with this workspace until removed.',
    };
    const targetNodeId = options.nodeId && next.nodes.some((node) => node.id === options.nodeId)
      ? options.nodeId
      : next.nodes[0]?.id;
    next.memoryStores.push(memory);
    next.nodes = next.nodes.map((node) =>
      node.id === targetNodeId
        ? { ...node, data: { ...node.data, memoryAccess: Array.from(new Set([...node.data.memoryAccess, id])) } }
        : node,
    );
    return {
      workspace: workspaceSchema.parse(next),
      selectedNodeId: targetNodeId,
      message: `Added ${memory.name} and attached it to ${next.nodes.find((node) => node.id === targetNodeId)?.data.label ?? 'the selected agent'}.`,
    };
  }

  const templateId = options.templateId ?? 'project-files';
  const targetNode = options.nodeId
    ? next.nodes.find((node) => node.id === options.nodeId)
    : next.nodes.find((node) => !node.data.mcpConnections.length) ?? next.nodes[0];
  if (!targetNode) {
    return {
      workspace: workspaceSchema.parse(next),
      message: 'Add an agent before attaching an integration.',
    };
  }
  if (targetNode.data.mcpConnections.some((connection) => connection.templateId === templateId)) {
    return {
      workspace: workspaceSchema.parse(next),
      selectedNodeId: targetNode.id,
      message: `${targetNode.data.label} already has that integration attached.`,
    };
  }
  const connection = createMcpConnectionFromTemplate(
    templateId,
    `${targetNode.id}-mcp-${templateId}-${targetNode.data.mcpConnections.length + 1}`,
  );
  next.nodes = next.nodes.map((node) =>
    node.id === targetNode.id
      ? { ...node, data: { ...node.data, mcpConnections: [...node.data.mcpConnections, connection] } }
      : node,
  );
  return {
    workspace: workspaceSchema.parse(next),
    selectedNodeId: targetNode.id,
    message: `Attached ${connection.name} to ${targetNode.data.label}. Review and enable it when ready.`,
  };
}

export function createWorkflowPresetGraph(
  presetId: WorkflowPresetId,
  providers: ModelProvider[] = defaultProviders,
): { template: WorkflowTemplate; nodes: GraphNode[]; edges: GraphEdge[] } {
  const providerById = new Map(providers.map((provider) => [provider.id, provider]));
  const provider = (id: string, fallback = 'vllm') => providerById.get(id) ?? providerById.get(fallback) ?? providers[0] ?? defaultProviders[0];
  const agent = (
    id: string,
    label: string,
    role: string,
    x: number,
    y: number,
    providerId: string,
    memoryAccess: string[],
    purpose: string,
    goal: string,
    tools: string[] = [],
    mcpTemplateIds: string[] = [],
  ): GraphNode => {
    const selected = provider(providerId);
    return {
      id,
      type: 'agent',
      position: { x, y },
      data: {
        label,
        role,
        purpose,
        goal,
        modelProviderId: selected.id,
        modelName: selected.models[0] ?? 'Qwen/Qwen2.5-7B-Instruct',
        modelMode: modelModeForProvider(selected),
        requiresGpu: selected.requiresGpu,
        status: 'idle',
        memoryAccess,
        tools,
        approvedTools: defaultApprovedToolsForAgent(label, tools, mcpTemplateIds),
        mcpConnections: mcpTemplateIds.map((templateId, index) =>
          createMcpConnectionFromTemplate(templateId, `${id}-mcp-${templateId}-${index + 1}`),
        ),
        contextPolicy: 'Reads relevant upstream context and writes compact handoffs for downstream agents.',
        lifecycle: label === 'Planner' || label === 'Builder' ? 'persistent' : 'on-demand',
        parallelism: label === 'Researcher' ? 6 : 2,
        subAgentPolicy: subAgentPolicyForRole(label, label === 'Researcher' ? 6 : 2),
      },
    };
  };
  const edge = (id: string, source: string, target: string, channel: ChannelKind, payload: string, guard: string): GraphEdge => ({
    id,
    source,
    target,
    type: 'smoothstep',
    animated: channel === 'handoff' || channel === 'artifact',
    label: payload,
    data: { channel, payload, guard },
  });

  const template = workflowTemplates.find((item) => item.id === presetId) ?? workflowTemplates[0];

  if (presetId === 'build-review') {
    return {
      template,
      nodes: [
        agent('agent-planner', 'Planner', 'Goal decomposer', 40, 170, 'openai', ['workspace-sqlite'], 'Break the project goal into executable work packets.', 'Produce a staged plan, risks, and acceptance checks.', ['graph-editor'], ['project-files']),
        agent('agent-builder', 'Builder', 'Local implementation agent', 430, 170, 'vllm', ['workspace-sqlite', 'scratchpad'], 'Create runnable artifacts from the plan using local GPU inference.', 'Deliver artifacts, commands, and limitations.', ['interpreter', 'filesystem'], ['project-files', 'local-tools']),
        agent('agent-review', 'Reviewer', 'Quality reviewer', 820, 170, 'openai', ['workspace-sqlite'], 'Review outputs for correctness, safety, and completeness.', 'Approve or route defects back to Planner.', ['test-runner', 'diff-reader'], ['github']),
      ],
      edges: [
        edge('edge-planner-builder', 'agent-planner', 'agent-builder', 'handoff', 'Implementation packet and acceptance checks', 'Planner produced an executable task packet'),
        edge('edge-builder-review', 'agent-builder', 'agent-review', 'artifact', 'Runnable artifact, logs, and limitations', 'Builder completed work'),
        edge('edge-review-planner', 'agent-review', 'agent-planner', 'critique', 'Defect list or approval decision', 'Reviewer blocks completion'),
      ],
    };
  }

  if (presetId === 'research-build-review') {
    return {
      template,
      nodes: [
        agent('agent-planner', 'Planner', 'Goal decomposer', 40, 180, 'openai', ['workspace-sqlite', 'retrieval-vault'], 'Route work between research, build, and review agents.', 'Produce scoped briefs and acceptance checks.', ['graph-editor', 'task-router'], ['project-files']),
        agent('agent-research', 'Researcher', 'Evidence collector', 390, 70, 'openrouter', ['retrieval-vault', 'scratchpad'], 'Collect source-backed context and uncertainty notes.', 'Return reusable evidence packs.', ['browser', 'document-loader'], ['browser-automation']),
        agent('agent-builder', 'Builder', 'Local implementation agent', 390, 300, 'vllm', ['workspace-sqlite', 'scratchpad'], 'Build artifacts from plans and evidence using local GPU inference.', 'Deliver runnable outputs and reproducible commands.', ['interpreter', 'filesystem'], ['project-files']),
        agent('agent-review', 'Reviewer', 'Quality reviewer', 780, 185, 'openai', ['workspace-sqlite'], 'Review evidence and artifacts before completion.', 'Approve or request a targeted revision.', ['test-runner', 'policy-checker'], ['remote-http']),
      ],
      edges: [
        edge('edge-planner-research', 'agent-planner', 'agent-research', 'context', 'Research brief and source criteria', 'External evidence is needed'),
        edge('edge-planner-builder', 'agent-planner', 'agent-builder', 'handoff', 'Implementation plan and constraints', 'Plan is ready'),
        edge('edge-research-review', 'agent-research', 'agent-review', 'artifact', 'Cited context pack', 'Research completed'),
        edge('edge-builder-review', 'agent-builder', 'agent-review', 'artifact', 'Runnable output and logs', 'Builder completed'),
        edge('edge-review-planner', 'agent-review', 'agent-planner', 'critique', 'Revision request or approval', 'Review blocks completion'),
      ],
    };
  }

  return {
    template,
    nodes: [
      agent('agent-planner', 'Planner', 'Research planner', 40, 160, 'openai', ['workspace-sqlite', 'retrieval-vault'], 'Plan a reusable research memory workflow.', 'Define sources, memory writes, and synthesis checks.', ['task-router'], ['project-files']),
      agent('agent-research', 'Researcher', 'Evidence collector', 380, 80, 'openrouter', ['retrieval-vault'], 'Gather and normalize evidence into project memory.', 'Write compact source-backed memory entries.', ['browser', 'vector-index'], ['postgres']),
      agent('agent-synthesizer', 'Synthesizer', 'Memory summarizer', 380, 300, 'vllm', ['retrieval-vault', 'workspace-sqlite'], 'Turn stored research memory into a decision-ready synthesis.', 'Produce a concise brief with gaps and next actions.', ['retrieval', 'summarizer'], ['project-files']),
      agent('agent-review', 'Reviewer', 'Evidence reviewer', 760, 190, 'openai', ['workspace-sqlite'], 'Check citation quality and memory usefulness.', 'Approve the memory pack or request more research.', ['policy-checker'], ['slack']),
    ],
    edges: [
      edge('edge-planner-research', 'agent-planner', 'agent-research', 'context', 'Research questions and memory schema', 'Research plan is ready'),
      edge('edge-research-synthesizer', 'agent-research', 'agent-synthesizer', 'artifact', 'Stored evidence handles and source summaries', 'Retrieval memory has new writes'),
      edge('edge-synthesizer-review', 'agent-synthesizer', 'agent-review', 'artifact', 'Synthesis brief and memory gaps', 'Synthesis completed'),
      edge('edge-review-planner', 'agent-review', 'agent-planner', 'critique', 'Missing evidence or approval', 'Reviewer requests changes'),
    ],
  };
}

function pipelineProviderLabel(node: GraphNode, providers: ModelProvider[]): string {
  const provider = providers.find((item) => item.id === node.data.modelProviderId);
  if (node.data.modelProviderId === 'vllm') {
    return 'Local Qwen';
  }
  if (node.data.modelProviderId === 'openrouter') {
    return 'Hosted model router';
  }
  if (node.data.modelProviderId === 'openai') {
    return 'Connected OpenAI account';
  }
  return provider?.kind === 'api' ? `Connected ${provider.name} account` : provider?.name ?? node.data.modelProviderId;
}

export function getWorkflowPipelineGuide(
  presetId: WorkflowPresetId,
  providers: ModelProvider[] = defaultProviders,
): WorkflowPipelineGuide {
  const graph = createWorkflowPresetGraph(presetId, providers);
  const workspace = workspaceSchema.parse({
    ...createSeedWorkspace('2026-06-04T00:00:00.000Z'),
    nodes: graph.nodes,
    edges: graph.edges,
    providers,
  });
  const memoryById = new Map(workspace.memoryStores.map((memory) => [memory.id, memory.name]));
  const integrationById = new Map(mcpConnectionTemplates.map((template) => [template.id, template.name]));

  const steps = graph.nodes.map((node, index): WorkflowPipelineStep => {
    const lens = getAgentWorkflowLens(workspace, node.id);
    return {
      index: index + 1,
      agent: node.data.label,
      role: node.data.role,
      action: node.data.goal,
      provider: pipelineProviderLabel(node, providers),
      reads: lens?.summary.reads ?? 'Reads from the project goal.',
      writes: lens?.summary.writes ?? 'Writes the next workflow handoff.',
      integrations: node.data.mcpConnections.length
        ? node.data.mcpConnections.map((connection) => integrationById.get(connection.templateId ?? '') ?? connection.name)
        : ['No integration required'],
      memory: node.data.memoryAccess.length
        ? node.data.memoryAccess.map((storeId) => memoryById.get(storeId) ?? storeId)
        : ['No memory attached'],
      helpers: node.data.subAgentPolicy.enabled
        ? `May spawn up to ${node.data.subAgentPolicy.maxSubAgents} temporary helpers.`
        : 'Runs as a single focused agent.',
    };
  });

  return {
    id: graph.template.id,
    label: graph.template.label,
    headline: `${graph.template.shortLabel}: ${steps.map((step) => step.agent).join(' -> ')}`,
    exampleGoal: graph.template.exampleGoal,
    steps,
    integrations: graph.template.integrations,
    memoryPlan: graph.template.memoryPlan,
    outputSurfaces: graph.template.outputSurfaces,
    finalCanvas: `Final canvas shows ${graph.template.outputSurfaces.join(', ')} outputs with persisted artifacts, memory writes, helper-agent notes, and review state.`,
  };
}

export function getWorkflowPipelineGuides(providers: ModelProvider[] = defaultProviders): WorkflowPipelineGuide[] {
  return workflowPresetIds.map((presetId) => getWorkflowPipelineGuide(presetId, providers));
}

export function applyWorkflowPresetToWorkspace(workspace: Workspace, presetId: WorkflowPresetId): Workspace {
  const graph = createWorkflowPresetGraph(presetId, workspace.providers);
  return workspaceSchema.parse({
    ...workspace,
    nodes: graph.nodes,
    edges: graph.edges,
  });
}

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
    id: 'vllm',
    name: 'vLLM Local',
    kind: 'local',
    description: 'GPU-backed OpenAI-compatible local inference server for Qwen, Llama, Mistral, and other open models.',
    baseUrl: 'http://127.0.0.1:8000/v1',
    requiresApiKey: false,
    requiresGpu: true,
    status: 'needs-gpu',
    models: [
      'Qwen/Qwen2.5-7B-Instruct',
      'Qwen/Qwen2.5-Coder-7B-Instruct',
      'meta-llama/Llama-3.1-8B-Instruct',
      'mistralai/Mistral-7B-Instruct-v0.3',
    ],
  },
];

function modelBestFor(provider: ModelProvider, modelName: string): string[] {
  const normalized = `${provider.id} ${modelName}`.toLowerCase();
  if (normalized.includes('coder')) {
    return ['builder agents', 'code changes', 'tool-heavy local workflows'];
  }
  if (normalized.includes('qwen')) {
    return ['general local agents', 'planner-builder handoffs', 'private GPU runs'];
  }
  if (normalized.includes('llama')) {
    return ['general local agents', 'longer reasoning drafts', 'fallback open-model runs'];
  }
  if (normalized.includes('mistral')) {
    return ['fast local drafts', 'small review agents', 'preview-friendly open-model runs'];
  }
  if (provider.id === 'openai') {
    return ['planner agents', 'review agents', 'reliable API-backed runs'];
  }
  if (provider.id === 'openrouter') {
    return ['hosted open models', 'model comparison', 'router-backed specialists'];
  }
  return ['general agents', 'mixed workflows', 'experimentation'];
}

function modelOptionLabel(provider: ModelProvider, modelName: string) {
  const normalized = modelName.toLowerCase();
  if (provider.id === 'vllm' && normalized.includes('coder')) return 'Local Qwen Coder';
  if (provider.id === 'vllm' && normalized.includes('qwen')) return 'Local Qwen Instruct';
  if (provider.id === 'vllm' && normalized.includes('llama')) return 'Local Llama 8B';
  if (provider.id === 'vllm' && normalized.includes('mistral')) return 'Local Mistral 7B';
  if (provider.id === 'openai') return `OpenAI ${modelName}`;
  if (provider.id === 'openrouter' && normalized.includes('qwen')) return 'Hosted Qwen via OpenRouter';
  return `${provider.name} ${modelName}`;
}

export function getModelCatalogOptions(providers: ModelProvider[] = defaultProviders): ModelCatalogOption[] {
  return providers.flatMap((provider) =>
    provider.models.map((modelName): ModelCatalogOption => {
      const isVllm = provider.id === 'vllm';
      const isRouter = provider.kind === 'router';
      const setup: ModelCatalogOption['setup'] = provider.status === 'ready'
        ? 'ready'
        : provider.requiresApiKey && provider.status === 'needs-key'
          ? 'needs-key'
          : isVllm && provider.status === 'planned'
            ? 'needs-server'
            : provider.requiresGpu && provider.status === 'needs-gpu'
              ? 'needs-gpu'
              : 'available';
      return {
        id: `${provider.id}:${modelName}`,
        label: modelOptionLabel(provider, modelName),
        providerId: provider.id,
        providerName: provider.name,
        modelName,
        kind: isVllm ? 'local-gpu' : isRouter ? 'hosted-router' : 'hosted-api',
        badge: isVllm ? 'Local GPU' : isRouter ? 'API router' : 'API',
        detail: isVllm
          ? 'Runs through the local vLLM server on the GPU box and keeps prompts/model outputs local.'
          : provider.requiresApiKey
              ? `Uses ${provider.name} with a key saved locally in .env.`
              : provider.description,
        bestFor: modelBestFor(provider, modelName),
        limitations: [
          provider.requiresGpu ? 'Needs a GPU machine with enough VRAM.' : undefined,
          provider.requiresApiKey ? 'Needs a local API key before real runs.' : undefined,
          isVllm ? 'The selected model must be served by vLLM before real execution.' : undefined,
        ].filter(Boolean) as string[],
        requiresGpu: provider.requiresGpu,
        requiresApiKey: provider.requiresApiKey,
        setup,
      };
    }),
  );
}

export function getWorkspaceModelDirectory(workspace: Workspace): WorkspaceModelDirectory {
  const rows = getModelCatalogOptions(workspace.providers)
    .map((option) => ({
      id: option.id,
      label: option.label,
      provider: option.providerName,
      model: option.modelName,
      badge: option.badge,
      bestFor: option.bestFor.join(', '),
      setup: option.setup,
      detail: option.detail,
      limitations: option.limitations.length ? option.limitations.join(' ') : 'Ready when selected provider is available.',
    }));
  const localGpu = rows.filter((row) => row.badge === 'Local GPU').length;
  const apiBacked = rows.filter((row) => row.badge === 'API' || row.badge === 'API router').length;
  const ready = rows.filter((row) => row.setup === 'ready').length;
  const needsSetup = rows.filter((row) => row.setup === 'needs-key' || row.setup === 'needs-gpu' || row.setup === 'needs-server').length;

  return {
    headline: `${rows.length} model choice${rows.length === 1 ? '' : 's'}`,
    summary: rows.length
      ? 'Local Qwen choices run through the GPU workbench; API-backed choices use keys saved locally when needed.'
      : 'No model choices are configured yet.',
    rows,
    counts: {
      choices: rows.length,
      localGpu,
      apiBacked,
      ready,
      needsSetup,
    },
  };
}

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
      'A visual workspace for composing persistent agents, temporary sub-agents, memory access, model providers, tools, and context-sharing policies.',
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
          approvedTools: ['memory.recall', 'output.note'],
          mcpConnections: [
            {
              id: 'mcp-project-files',
              templateId: 'project-files',
              name: 'Project Files',
              category: 'files',
              kind: 'stdio',
              command: 'npx -y @modelcontextprotocol/server-filesystem .',
              enabled: false,
              description: 'Optional local file context for reading project files.',
              permissions: ['read', 'search'],
              requiredEnvKeys: [],
              setupHint: 'No credentials required. Review the exposed folder before enabling.',
            },
          ],
          contextPolicy: 'Receives the user goal and sends compact task briefs to specialists.',
          lifecycle: 'persistent',
          parallelism: 4,
          subAgentPolicy: {
            enabled: true,
            strategy: 'auto',
            maxSubAgents: 3,
            spawnWhen: 'Split planning, risk review, and acceptance checks into temporary helpers.',
            inheritMemory: true,
          },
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
          approvedTools: ['memory.recall', 'output.note'],
          mcpConnections: [],
          contextPolicy: 'Writes source-backed summaries and exposes retrieval handles, not raw browsing traces.',
          lifecycle: 'on-demand',
          parallelism: 8,
          subAgentPolicy: {
            enabled: true,
            strategy: 'research',
            maxSubAgents: 4,
            spawnWhen: 'Split source discovery, extraction, and contradiction checks.',
            inheritMemory: true,
          },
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
          modelProviderId: 'vllm',
          modelName: 'Qwen/Qwen2.5-7B-Instruct',
          modelMode: 'local-open-source',
          requiresGpu: true,
          status: 'idle',
          memoryAccess: ['workspace-sqlite', 'scratchpad'],
          tools: ['interpreter', 'filesystem', 'package-manager'],
          approvedTools: ['memory.recall', 'output.note', 'code.run', 'output.canvas'],
          mcpConnections: [
            {
              id: 'mcp-shell-tools',
              templateId: 'local-tools',
              name: 'Local Tool Bridge',
              category: 'code',
              kind: 'stdio',
              command: 'npx -y @modelcontextprotocol/server-filesystem .',
              enabled: false,
              description: 'Optional integration bridge for controlled local tool and file access.',
              permissions: ['read', 'write', 'execute', 'search'],
              requiredEnvKeys: [],
              setupHint: 'No credentials required, but enable only for trusted workflows because it can expose local tool execution.',
            },
          ],
          contextPolicy: 'Receives constrained task packets and writes back artifacts plus reproducible commands.',
          lifecycle: 'persistent',
          parallelism: 3,
          subAgentPolicy: {
            enabled: true,
            strategy: 'build',
            maxSubAgents: 2,
            spawnWhen: 'Split implementation, test, and packaging tasks when safe.',
            inheritMemory: true,
          },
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
          approvedTools: ['memory.recall', 'output.note'],
          mcpConnections: [],
          contextPolicy: 'Reads final artifacts and compact provenance summaries before approving.',
          lifecycle: 'on-demand',
          parallelism: 2,
          subAgentPolicy: {
            enabled: false,
            strategy: 'off',
            maxSubAgents: 0,
            spawnWhen: 'Reviewer stays single-agent unless explicitly enabled.',
            inheritMemory: true,
          },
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
    guidedSuggestions: [
      'Set a project goal, then let Planner split the work across specialist agents.',
      'Add a Vision Analyst agent for screenshots, product evidence, and VLM workflows.',
      'Add an RL Trainer agent with scratchpad memory for policy experiments and metric summaries.',
      'Connect agents with visible context, handoff, artifact, critique, or approval channels.',
      'Create project memory stores and choose which agents can read or write each store.',
      'Run the graph locally with vLLM first, then fall back to dry-run or API providers as needed.',
    ],
    updatedAt: now,
  };
}

export function cloneWorkspace(workspace: Workspace): Workspace {
  return workspaceSchema.parse(JSON.parse(JSON.stringify(workspace)));
}
