import '@xyflow/react/dist/style.css';
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  MarkerType,
  Position,
  ReactFlow,
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type NodeProps,
} from '@xyflow/react';
import {
  BrainCircuit,
  CheckCircle2,
  CircleDashed,
  Cpu,
  Database,
  GitBranch,
  KeyRound,
  Layers3,
  LayoutDashboard,
  Maximize2,
  Minimize2,
  Network,
  Play,
  Plus,
  RotateCw,
  Save,
  ShieldCheck,
  Sparkles,
  Store,
  Target,
  Trash2,
  UserRound,
  Workflow,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  type AgentData,
  type AgentActivitySnapshot,
  type AgentJobCard,
  type AgentWorkflowDirectory,
  type AgentWorkflowLens,
  type AgentMcpRecommendation,
  type CanvasVisibilityLens,
  type ChannelKind,
  type ConnectionHandoffCard,
  type GuidedCanvasAction,
  type GraphEdge,
  type MemoryWrite,
  type McpConnection,
  type PlainWorkflowBrief,
  type RunOutputBundle,
  type RunArtifact,
  type RunRecord,
  type SimpleWorkflowTimeline,
  type Workspace,
  type WorkspaceGuidance,
  type WorkspaceIntegrationDirectory,
  type WorkspaceMemoryDirectory,
  type WorkspaceStorageDirectory,
  type WorkspaceTimelineDirectory,
  type WorkspaceVisibilityMap,
  type WorkspaceWorkflowMap,
  type WorkflowSnapshot,
  type WorkflowPresetId,
  type WorkflowPipelineGuide,
  type AppliedGuidedCanvasAction,
  type AppliedMcpConnectionTemplate,
  type AppliedMcpConnectionUpdate,
  type AppliedMemoryStoreAccess,
  type AppliedAgentUpdate,
  type AppliedWorkspaceObjective,
  agentBlueprints,
  agentToolCatalog,
  type AgentBlueprintId,
  createSeedWorkspace,
  createAgentFromBlueprint,
  createMcpConnectionFromTemplate,
  getGuidedCanvasActions,
  getAgentJobCards,
  getAgentMcpRecommendations,
  getAgentWorkflowDirectory,
  getCanvasVisibilityLens,
  getConnectionHandoffCards,
  getAgentWorkflowLens,
  getModelCatalogOptions,
  getPlainWorkflowBrief,
  getSimpleWorkflowTimeline,
  getWorkflowPipelineGuides,
  getWorkspaceIntegrationDirectory,
  getWorkspaceMemoryDirectory,
  getWorkspaceStorageDirectory,
  getWorkspaceTimelineDirectory,
  getWorkspaceVisibilityMap,
  getWorkspaceWorkflowMap,
  mcpConnectionTemplates,
  workflowTemplates,
} from '../shared/orchestration';
import './App.css';

type AgentNodeTopology = {
  reads: number;
  writes: number;
  memoryStores: number;
  integrations: number;
  outputs: number;
  memoryWrites: number;
  readLabels: string[];
  writeLabels: string[];
  memoryLabels: string[];
  memoryLocationLabels: string[];
  integrationLabels: string[];
  integrationStateLabels: string[];
  outputSummary: string;
  helperSummary: string;
};
type AgentNodeData = AgentData & {
  topology?: AgentNodeTopology;
};
type AgentNode = Node<AgentNodeData, 'agent'>;
type FinalOutputNodeData = {
  label: string;
  summary: string;
  ready: boolean;
  artifactCount: number;
  memoryWriteCount: number;
  surfaces: string[];
  cards: Array<{
    id: string;
    label: string;
    status: 'ready' | 'empty' | 'needs-review';
    detail: string;
  }>;
};
type FinalOutputNode = Node<FinalOutputNodeData, 'finalOutput'>;
type CanvasNode = AgentNode | FinalOutputNode;
type AgentEdge = Edge<GraphEdge['data']>;
type RuntimeConfig = {
  apiKeys: Record<string, boolean>;
  gpu: { available: boolean; summary: string };
  versions: { node: string; python?: string; vllm?: string };
  vllmInstalled: boolean;
  vllmBaseUrl: string;
  vllmModel: string;
  requestedExecutionMode: 'dry-run' | 'real';
};
type SetupStatus = {
  ready: boolean;
  summary: string;
  access: {
    localUrl: string;
    apiUrl: string;
    remoteTunnelCommand: string;
    remoteBrowserUrl: string;
    note: string;
  };
  checks: Array<{
    id: string;
    label: string;
    status: 'ready' | 'warning' | 'missing';
    detail: string;
  }>;
  nextActions: string[];
  commands: Array<{
    id: string;
    label: string;
    command: string;
  }>;
};
type AgentActivityTab = 'workflow' | 'reads' | 'writes' | 'outputs' | 'memory';
type AgentContractView = 'job' | 'acts' | 'reads' | 'writes' | 'memory' | 'integrations' | 'outputs' | 'helpers';
type RightPanelTab = 'edit' | 'inspect' | 'run';
type AppPage = 'dashboard' | 'builder' | 'outputs' | 'profile';
type WorkflowDetailView = 'agents' | 'timeline' | 'workflow' | 'memory' | 'storage' | 'integrations' | 'canvas';
type EditToolMode = 'agent' | 'channel';
type CanvasLensView = 'sharing' | 'memory' | 'capabilities';
type ProfileSetupView = 'run' | 'accounts' | 'capabilities' | 'all';
type SecretStatus = {
  envPath: string;
  keys: Array<{
    key: string;
    configured: boolean;
  }>;
};
type McpStatus = {
  agentId: string;
  connectionId: string;
  status: 'disabled' | 'configured' | 'reachable' | 'unreachable' | 'missing-config';
  detail: string;
};
type WorkspaceWorkflowGuide = {
  readyToRun: boolean;
  summary: string;
  steps: Array<{
    id: string;
    label: string;
    status: 'done' | 'current' | 'upcoming';
    detail: string;
    actionLabel?: string;
    target: 'project' | 'profile' | 'canvas' | 'run';
  }>;
};
type WorkbenchSummary = {
  ready: boolean;
  headline: string;
  detail: string;
  cards: Array<{
    id: 'goal' | 'canvas' | 'memory' | 'integrations' | 'runtime' | 'outputs';
    label: string;
    status: 'ready' | 'needs-attention' | 'available';
    detail: string;
    actionTarget: 'builder' | 'profile' | 'outputs';
  }>;
  counts: {
    agents: number;
    channels: number;
    memoryStores: number;
    memoryWrites: number;
    mcpLinks: number;
    enabledMcpLinks: number;
    artifacts: number;
  };
};
type WorkbenchSetupGuide = {
  headline: string;
  detail: string;
  recommendedOptionId: 'preview' | 'local-qwen' | 'api-keys';
  options: Array<{
    id: 'preview' | 'local-qwen' | 'api-keys';
    label: string;
    status: 'ready' | 'available' | 'needs-setup';
    detail: string;
    actionLabel: string;
    actionTarget: 'builder' | 'profile' | 'setup';
    primary: boolean;
  }>;
  notes: string[];
};
type ArtifactContent = {
  artifact: RunArtifact;
  content: string;
  encoding: 'utf8' | 'base64';
  dataUrl?: string;
  truncated: boolean;
};
type CodeSandboxResult = {
  run: RunRecord;
  artifacts: RunArtifact[];
  logs: string[];
};
type ImageCanvasResult = {
  run: RunRecord;
  artifact: RunArtifact;
};
type ChannelDraft = {
  sourceId: string;
  targetId: string;
  channel: ChannelKind;
  payload: string;
  guard: string;
};

const channelColors: Record<ChannelKind, string> = {
  context: '#3867b7',
  handoff: '#1b5f58',
  artifact: '#7a4f12',
  critique: '#a43d3d',
  approval: '#17834d',
};

const statusLabels: Record<AgentData['status'], string> = {
  idle: 'Idle',
  queued: 'Queued',
  running: 'Running',
  waiting: 'Waiting',
  complete: 'Complete',
  failed: 'Failed',
};

const agentActivityLabels: Record<AgentActivityTab, string> = {
  workflow: 'Acts',
  reads: 'Gets context',
  writes: 'Sends context',
  outputs: 'Outputs',
  memory: 'Memory',
};

const agentContractLabels: Record<AgentContractView, string> = {
  job: 'Job',
  acts: 'Acts',
  reads: 'Gets context',
  writes: 'Sends context',
  memory: 'Memory',
  integrations: 'Capabilities',
  outputs: 'Outputs',
  helpers: 'Helpers',
};

const emptyMcpConnections: McpConnection[] = [];

const runModeLabels: Record<RunRecord['executionMode'], string> = {
  real: 'Real run',
  'dry-run': 'Preview run',
};

const providerDisplayLabels: Record<string, string> = {
  openai: 'OpenAI',
  openrouter: 'OpenRouter',
  vllm: 'Local Qwen',
  google: 'Google Gemini',
};

function compactText(value: string, maxLength = 42) {
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}...` : value;
}

const channelActionLabels: Record<ChannelKind, string> = {
  context: 'Shares',
  handoff: 'Hands off',
  artifact: 'Sends file',
  critique: 'Reviews',
  approval: 'Approves',
};

const channelAriaLabels: Record<ChannelKind, string> = {
  context: 'shares context',
  handoff: 'hands off work',
  artifact: 'sends artifact',
  critique: 'reviews output',
  approval: 'approves output',
};

function edgeFlowLabel(data: GraphEdge['data']) {
  return `${channelActionLabels[data.channel]} · ${compactText(data.payload, 28)}`;
}

function artifactModeLabel(mode: unknown) {
  if (mode === 'real') return 'Real model';
  if (mode === 'dry-run') return 'Preview fallback';
  return 'Not run yet';
}

function artifactProviderLabel(providerId: unknown, model: unknown) {
  const provider = typeof providerId === 'string' ? providerDisplayLabels[providerId] ?? providerId : 'Model';
  return typeof model === 'string' ? `${provider} · ${model}` : provider;
}

function decorateEdge(edge: GraphEdge): AgentEdge {
  const isFinalOutputEdge = edge.target === 'final-output';
  const label = isFinalOutputEdge ? 'Sends to final output' : edgeFlowLabel(edge.data);
  return {
    ...edge,
    animated: edge.data.channel === 'handoff' || edge.data.channel === 'artifact' ? true : edge.animated,
    label,
    labelShowBg: true,
    labelBgPadding: [7, 3],
    labelBgBorderRadius: 2,
    ariaLabel: `${edge.source} ${channelAriaLabels[edge.data.channel]} with ${compactText(edge.data.payload, 72)} to ${edge.target}`,
    interactionWidth: 18,
    className: `${isFinalOutputEdge ? 'final-output-edge ' : ''}channel-edge channel-edge--${edge.data.channel}`.trim(),
    labelStyle: {
      fill: '#17201d',
      fontSize: 11,
      fontWeight: 800,
      letterSpacing: 0,
    },
    labelBgStyle: {
      fill: '#ffffff',
      fillOpacity: 0.92,
      stroke: channelColors[edge.data.channel],
      strokeWidth: 1,
    },
    markerEnd: {
      type: MarkerType.ArrowClosed,
      color: channelColors[edge.data.channel],
    },
    style: {
      stroke: channelColors[edge.data.channel],
      strokeWidth: 2,
      strokeDasharray: isFinalOutputEdge ? '6 6' : undefined,
    },
  } as AgentEdge;
}

function AgentCard({ data, selected }: NodeProps<AgentNode>) {
  const readLabels = data.topology?.readLabels ?? [];
  const writeLabels = data.topology?.writeLabels ?? [];
  const memoryLabels = data.topology?.memoryLabels ?? [];
  const memoryLocationLabels = data.topology?.memoryLocationLabels ?? [];
  const integrationLabels = data.topology?.integrationLabels ?? [];
  const integrationStateLabels = data.topology?.integrationStateLabels ?? [];
  const readsFrom = readLabels.length ? readLabels.join(', ') : 'Project goal';
  const writesTo = writeLabels.length ? writeLabels.join(', ') : 'Final Output';
  const memorySummary = memoryLabels.length ? memoryLabels.slice(0, 2).join(', ') : 'No memory attached';
  const memoryLocationSummary = memoryLocationLabels.length
    ? Array.from(new Set(memoryLocationLabels)).slice(0, 2).join(', ')
    : '';
  const integrationSummary = integrationLabels.length ? integrationLabels.slice(0, 2).join(', ') : 'No capabilities';
  const integrationStateSummary = integrationStateLabels.length
    ? Array.from(new Set(integrationStateLabels)).slice(0, 2).join(', ')
    : '';

  return (
    <section className={`agent-node ${selected ? 'is-selected' : ''} status-${data.status}`}>
      <Handle className="agent-node__handle agent-node__handle--in" type="target" position={Position.Left} />
      <Handle className="agent-node__handle agent-node__handle--out" type="source" position={Position.Right} />
      <div className="agent-node__top">
        <span className="agent-node__icon"><BrainCircuit size={15} /></span>
        <span className="agent-node__status">{statusLabels[data.status]}</span>
      </div>
      <h3>{data.label}</h3>
      <p>{data.role}</p>
      <div className="agent-node__contract" aria-label={`Gets work from ${readsFrom} and sends work to ${writesTo}`}>
        <GitBranch size={11} />
        <span>
          <b>Gets from</b>
          <small>{readsFrom}</small>
        </span>
        <span>
          <b>Sends to</b>
          <small>{writesTo}</small>
        </span>
      </div>
      <div className="agent-node__resources" aria-label={`Memory and capability routes. Memory stored in ${memoryLocationSummary || 'no local store yet'}.`}>
        <span title={memoryLabels.join(', ') || 'No memory attached'}>
          <Database size={10} />
          <b>Memory</b>
          <small>{memorySummary}</small>
        </span>
        {memoryLocationSummary ? (
          <span title={`Stored in ${memoryLocationLabels.join(', ')}`}>
            <Store size={10} />
            <b>Saves to</b>
            <small>{memoryLocationSummary}</small>
          </span>
        ) : null}
        <span title={integrationLabels.join(', ') || 'No capabilities'}>
          <Network size={10} />
          <b>Can use</b>
          <small>{integrationSummary}</small>
        </span>
        {integrationStateSummary ? (
          <span title={integrationStateLabels.join(', ')}>
            <Network size={10} />
            <b>Status</b>
            <small>{integrationStateSummary}</small>
          </span>
        ) : null}
      </div>
    </section>
  );
}

function FinalOutputCard({ data, selected }: NodeProps<FinalOutputNode>) {
  const outputSummary = `${data.artifactCount} generated file${data.artifactCount === 1 ? '' : 's'} · ${data.memoryWriteCount} memory note${data.memoryWriteCount === 1 ? '' : 's'}`;
  const surfaceSummary = data.surfaces.length ? data.surfaces.slice(0, 3).join(' · ') : 'text';

  return (
    <section className={`final-output-node ${selected ? 'is-selected' : ''} ${data.ready ? 'is-ready' : ''}`}>
      <Handle className="final-output-node__handle" type="target" position={Position.Left} />
      <div className="final-output-node__top">
        <span><Sparkles size={15} /></span>
        <b>{data.ready ? 'Ready' : 'Waiting'}</b>
      </div>
      <h3>{data.label}</h3>
      <div className="final-output-node__line" title={data.summary}>
        <span>{outputSummary}</span>
        <small>{surfaceSummary}</small>
      </div>
    </section>
  );
}

function userFacingModelSetupLabel(node: AgentNode | undefined, providerName?: string) {
  if (!node) {
    return 'Choose a model in Profile';
  }
  if (node.data.modelProviderId === 'vllm') {
    return 'Local Qwen';
  }
  if (node.data.modelProviderId === 'openrouter') {
    return 'Hosted model router';
  }
  if (node.data.modelProviderId === 'openai') {
    return 'Connected OpenAI account';
  }
  if (node.data.modelMode === 'local-open-source') {
    return 'Local model';
  }
  if (node.data.modelMode === 'open-router') {
    return 'Hosted model router';
  }
  return providerName ? `Connected ${providerName} account` : 'Connected account';
}

const nodeTypes = { agent: AgentCard, finalOutput: FinalOutputCard };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  });
  if (!response.ok) {
    throw new Error(await response.text());
  }
  return response.json() as Promise<T>;
}

function graphNodes(workspace: Workspace): AgentNode[] {
  return workspace.nodes as AgentNode[];
}

function graphEdges(workspace: Workspace): AgentEdge[] {
  return workspace.edges.map((edge) => decorateEdge(edge));
}

const initialWorkspace = createSeedWorkspace();
const initialStatusMessage = 'Local workspace loaded. Backend sync starts automatically.';

function App() {
  const [workspace, setWorkspace] = useState<Workspace>(() => initialWorkspace);
  const [savedWorkspace, setSavedWorkspace] = useState<Workspace>(() => initialWorkspace);
  const [nodes, setNodes] = useState<AgentNode[]>(() => graphNodes(initialWorkspace));
  const [edges, setEdges] = useState<AgentEdge[]>(() => graphEdges(initialWorkspace));
  const [selectedNodeId, setSelectedNodeId] = useState<string>('agent-planner');
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | undefined>();
  const [message, setMessage] = useState(initialStatusMessage);
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | undefined>();
  const [runtimeConfig, setRuntimeConfig] = useState<RuntimeConfig | undefined>();
  const [setupStatus, setSetupStatus] = useState<SetupStatus | undefined>();
  const [secretStatus, setSecretStatus] = useState<SecretStatus | undefined>();
  const [mcpStatuses, setMcpStatuses] = useState<McpStatus[]>([]);
  const [workflowGuide, setWorkflowGuide] = useState<WorkspaceWorkflowGuide | undefined>();
  const [workbenchSummary, setWorkbenchSummary] = useState<WorkbenchSummary | undefined>();
  const [workbenchSetupGuide, setWorkbenchSetupGuide] = useState<WorkbenchSetupGuide | undefined>();
  const [workflowSnapshots, setWorkflowSnapshots] = useState<WorkflowSnapshot[]>([]);
  const [memoryEntries, setMemoryEntries] = useState<MemoryWrite[]>([]);
  const [, setBackendWorkspaceMap] = useState<WorkspaceVisibilityMap | undefined>();
  const [backendPlainWorkflowBrief, setBackendPlainWorkflowBrief] = useState<PlainWorkflowBrief | undefined>();
  const [backendGuidedCanvasActions, setBackendGuidedCanvasActions] = useState<GuidedCanvasAction[] | undefined>();
  const [backendCanvasLens, setBackendCanvasLens] = useState<CanvasVisibilityLens | undefined>();
  const [backendWorkflowMap, setBackendWorkflowMap] = useState<WorkspaceWorkflowMap | undefined>();
  const [backendAgentDirectory, setBackendAgentDirectory] = useState<AgentWorkflowDirectory | undefined>();
  const [backendTimelineDirectory, setBackendTimelineDirectory] = useState<WorkspaceTimelineDirectory | undefined>();
  const [backendMemoryDirectory, setBackendMemoryDirectory] = useState<WorkspaceMemoryDirectory | undefined>();
  const [backendStorageDirectory, setBackendStorageDirectory] = useState<WorkspaceStorageDirectory | undefined>();
  const [backendIntegrationDirectory, setBackendIntegrationDirectory] = useState<WorkspaceIntegrationDirectory | undefined>();
  const [backendAgentJobCards, setBackendAgentJobCards] = useState<AgentJobCard[] | undefined>();
  const [backendConnectionCards, setBackendConnectionCards] = useState<ConnectionHandoffCard[] | undefined>();
  const [selectedAgentActivity, setSelectedAgentActivity] = useState<AgentActivitySnapshot | undefined>();
  const [selectedAgentJobCard, setSelectedAgentJobCard] = useState<AgentJobCard | undefined>();
  const [selectedAgentLens, setSelectedAgentLens] = useState<AgentWorkflowLens | undefined>();
  const [artifactContent, setArtifactContent] = useState<ArtifactContent | undefined>();
  const [outputBundle, setOutputBundle] = useState<RunOutputBundle | undefined>();
  const [secretDrafts, setSecretDrafts] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [isRunningSandbox, setIsRunningSandbox] = useState(false);
  const [isCreatingImageCanvas, setIsCreatingImageCanvas] = useState(false);
  const [agentActivityTab, setAgentActivityTab] = useState<AgentActivityTab>('workflow');
  const [agentContractView, setAgentContractView] = useState<AgentContractView>('job');
  const [rightPanelTab, setRightPanelTab] = useState<RightPanelTab>('inspect');
  const [appPage, setAppPage] = useState<AppPage>('builder');
  const [workflowDetailView, setWorkflowDetailView] = useState<WorkflowDetailView>('agents');
  const [selectedWorkflowPresetId, setSelectedWorkflowPresetId] = useState<WorkflowPresetId>('build-review');
  const [canvasLensView, setCanvasLensView] = useState<CanvasLensView>('sharing');
  const [profileSetupView, setProfileSetupView] = useState<ProfileSetupView>('run');
  const [isCanvasFocusMode, setIsCanvasFocusMode] = useState(false);
  const [timelineFocusId, setTimelineFocusId] = useState('agent-planner');
  const [canvasGuideActionId, setCanvasGuideActionId] = useState('next');
  const [canvasToolbarActionId, setCanvasToolbarActionId] = useState('add-agent');
  const [showSecondaryEditTools, setShowSecondaryEditTools] = useState(false);
  const [editToolMode, setEditToolMode] = useState<EditToolMode>('agent');
  const [isGoalComposerOpen, setIsGoalComposerOpen] = useState(false);
  const [profileMcpTargetAgentId, setProfileMcpTargetAgentId] = useState('agent-builder');
  const [channelDraft, setChannelDraft] = useState<ChannelDraft>({
    sourceId: 'agent-planner',
    targetId: 'agent-builder',
    channel: 'context',
    payload: 'Compact context packet',
    guard: 'Source agent completed',
  });
  const [codeSandboxCode, setCodeSandboxCode] = useState(`const summary = {
  artifacts: input.artifacts.length,
  memoryWrites: input.memoryWrites.length,
  completedStages: input.stages.filter((stage) => stage.status === 'complete').map((stage) => stage.label),
};
console.log('Analyzed final output bundle');
writeJson('run-summary', summary);
summary;`);
  const [imageCanvasPrompt, setImageCanvasPrompt] = useState('Create a clean visual summary of the completed agent workflow, highlighting the final output, memory written locally, and any code artifacts produced.');

  const selectedNode = nodes.find((node) => node.id === selectedNodeId);
  const profileMcpTargetAgent = nodes.find((node) => node.id === profileMcpTargetAgentId) ?? nodes[0];
  const selectedEdge = edges.find((edge) => edge.id === selectedEdgeId);
  const latestRun = runs.find((run) => run.id === selectedRunId) ?? runs[0];
  const running = latestRun?.status === 'running' || latestRun?.status === 'queued';
  const showBuilderStatus = Boolean(message && message !== initialStatusMessage);
  const vllmReady = setupStatus?.checks.some((check) => check.id === 'vllm' && check.status === 'ready') ?? false;
  const canEnableGuidedVllm = runtimeConfig?.requestedExecutionMode !== 'real' && vllmReady;
  const localEngineLabel = runtimeConfig?.requestedExecutionMode === 'real'
    ? 'Local Qwen enabled'
    : canEnableGuidedVllm
      ? 'Local Qwen ready'
      : 'Preview mode ready';
  const configuredApiKeyCount = workspace.providers.filter((provider) => {
    return provider.requiresApiKey && provider.envKey && secretStatus?.keys.find((item) => item.key === provider.envKey)?.configured;
  }).length;
  const loadWorkspace = useCallback(async () => {
    const next = await api<Workspace>('/api/workspaces/local');
    setWorkspace(next);
    setSavedWorkspace(next);
    setNodes(graphNodes(next));
    setEdges(graphEdges(next));
  }, []);

  const loadRuns = useCallback(async () => {
    const next = await api<RunRecord[]>('/api/runs');
    setRuns(next);
    setSelectedRunId((current) => {
      if (current && next.some((run) => run.id === current)) {
        return current;
      }
      return next[0]?.id;
    });
  }, []);

  const loadRuntimeConfig = useCallback(async () => {
    const next = await api<RuntimeConfig>('/api/config/runtime');
    setRuntimeConfig(next);
  }, []);

  const loadSetupStatus = useCallback(async () => {
    const next = await api<SetupStatus>('/api/config/setup');
    setSetupStatus(next);
  }, []);

  const loadSecretStatus = useCallback(async () => {
    const next = await api<SecretStatus>('/api/config/secrets');
    setSecretStatus(next);
  }, []);

  const loadMcpStatuses = useCallback(async () => {
    const next = await api<McpStatus[]>('/api/workspaces/local/mcp-status');
    setMcpStatuses(next);
  }, []);

  const loadIntegrationDirectory = useCallback(async () => {
    const next = await api<WorkspaceIntegrationDirectory>('/api/workspaces/local/integration-directory');
    setBackendIntegrationDirectory(next);
  }, []);

  const loadTimelineDirectory = useCallback(async () => {
    const next = await api<WorkspaceTimelineDirectory>('/api/workspaces/local/timeline-directory');
    setBackendTimelineDirectory(next);
  }, []);

  const loadWorkflowGuide = useCallback(async () => {
    const next = await api<WorkspaceWorkflowGuide>('/api/workspaces/local/workflow-guide');
    setWorkflowGuide(next);
  }, []);

  const loadWorkbenchSummary = useCallback(async () => {
    const next = await api<WorkbenchSummary>('/api/workspaces/local/summary');
    setWorkbenchSummary(next);
  }, []);

  const loadWorkbenchSetupGuide = useCallback(async () => {
    const next = await api<WorkbenchSetupGuide>('/api/workspaces/local/setup-guide');
    setWorkbenchSetupGuide(next);
  }, []);

  const loadWorkflowSnapshots = useCallback(async () => {
    const next = await api<WorkflowSnapshot[]>('/api/workflows');
    setWorkflowSnapshots(next);
  }, []);

  const loadWorkspaceGuidance = useCallback(async () => {
    const next = await api<WorkspaceGuidance>('/api/workspaces/local/guidance');
    setBackendWorkspaceMap(next.visibilityMap);
    setBackendPlainWorkflowBrief(next.plainBrief);
    setBackendGuidedCanvasActions(next.guidedActions);
    setBackendCanvasLens(next.canvasLens);
    setBackendWorkflowMap(next.workflowMap);
    setBackendAgentDirectory(next.agentDirectory);
    setBackendTimelineDirectory(next.timelineDirectory);
    setBackendMemoryDirectory(next.memoryDirectory);
    setBackendIntegrationDirectory(next.integrationDirectory);
    setBackendAgentJobCards(next.agentJobCards);
    setBackendConnectionCards(next.connectionCards);
  }, []);

  const loadMemoryDirectory = useCallback(async () => {
    const next = await api<WorkspaceMemoryDirectory>('/api/workspaces/local/memory-directory');
    setBackendMemoryDirectory(next);
  }, []);

  const loadStorageDirectory = useCallback(async () => {
    const next = await api<WorkspaceStorageDirectory>('/api/workspaces/local/storage-directory');
    setBackendStorageDirectory(next);
  }, []);

  const loadMemoryEntries = useCallback(async () => {
    const next = await api<MemoryWrite[]>('/api/workspaces/local/memory-entries');
    setMemoryEntries(next);
  }, []);

  const loadSelectedAgentActivity = useCallback(async (runId: string, nodeId: string) => {
    const next = await api<AgentActivitySnapshot>(`/api/runs/${runId}/agents/${nodeId}/activity`);
    setSelectedAgentActivity(next);
  }, []);

  const loadSelectedAgentLens = useCallback(async (nodeId: string) => {
    const next = await api<AgentWorkflowLens>(`/api/workspaces/local/agents/${nodeId}/lens`);
    setSelectedAgentLens(next);
  }, []);

  const loadSelectedAgentJobCard = useCallback(async (nodeId: string) => {
    const next = await api<AgentJobCard>(`/api/workspaces/local/agents/${nodeId}/job-card`);
    setSelectedAgentJobCard(next);
  }, []);

  const loadOutputBundle = useCallback(async (runId: string) => {
    const next = await api<RunOutputBundle>(`/api/runs/${runId}/output-bundle`);
    setOutputBundle(next);
  }, []);

  useEffect(() => {
    void loadWorkspace().catch(() => setMessage('Backend is not reachable yet. Start with npm run dev.'));
    void loadRuns().catch(() => undefined);
    void loadRuntimeConfig().catch(() => undefined);
    void loadSetupStatus().catch(() => undefined);
    void loadSecretStatus().catch(() => undefined);
    void loadMcpStatuses().catch(() => undefined);
    void loadIntegrationDirectory().catch(() => undefined);
    void loadTimelineDirectory().catch(() => undefined);
    void loadWorkflowGuide().catch(() => undefined);
    void loadWorkbenchSummary().catch(() => undefined);
    void loadWorkbenchSetupGuide().catch(() => undefined);
    void loadWorkflowSnapshots().catch(() => undefined);
    void loadWorkspaceGuidance().catch(() => undefined);
    void loadMemoryDirectory().catch(() => undefined);
    void loadStorageDirectory().catch(() => undefined);
    void loadMemoryEntries().catch(() => undefined);
  }, [loadIntegrationDirectory, loadMcpStatuses, loadMemoryDirectory, loadMemoryEntries, loadRuns, loadRuntimeConfig, loadSecretStatus, loadSetupStatus, loadStorageDirectory, loadTimelineDirectory, loadWorkbenchSetupGuide, loadWorkbenchSummary, loadWorkspace, loadWorkspaceGuidance, loadWorkflowGuide, loadWorkflowSnapshots]);

  useEffect(() => {
    if (!latestRun || !selectedNodeId) {
      setSelectedAgentActivity(undefined);
      setOutputBundle(undefined);
    } else {
      setOutputBundle(undefined);
      void loadSelectedAgentActivity(latestRun.id, selectedNodeId).catch(() => setSelectedAgentActivity(undefined));
      void loadOutputBundle(latestRun.id).catch(() => setOutputBundle(undefined));
    }
    if (selectedNodeId) {
      void loadSelectedAgentLens(selectedNodeId).catch(() => setSelectedAgentLens(undefined));
      void loadSelectedAgentJobCard(selectedNodeId).catch(() => setSelectedAgentJobCard(undefined));
    } else {
      setSelectedAgentLens(undefined);
      setSelectedAgentJobCard(undefined);
    }
  }, [latestRun, loadOutputBundle, loadSelectedAgentActivity, loadSelectedAgentJobCard, loadSelectedAgentLens, selectedNodeId]);

  useEffect(() => {
    if (!nodes.some((node) => node.id === profileMcpTargetAgentId)) {
      setProfileMcpTargetAgentId(nodes[0]?.id ?? '');
    }
  }, [nodes, profileMcpTargetAgentId]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadRuns();
      if (running) {
        void loadWorkspace();
      }
      void loadSetupStatus();
      void loadSecretStatus();
      void loadMcpStatuses();
      void loadIntegrationDirectory();
      void loadTimelineDirectory();
      void loadWorkflowGuide();
      void loadWorkbenchSummary();
      void loadWorkbenchSetupGuide();
      void loadWorkflowSnapshots();
      void loadWorkspaceGuidance();
      void loadMemoryDirectory();
      void loadStorageDirectory();
      void loadMemoryEntries();
      if (latestRun && selectedNodeId) {
        void loadSelectedAgentActivity(latestRun.id, selectedNodeId).catch(() => undefined);
        void loadOutputBundle(latestRun.id).catch(() => undefined);
      }
      if (selectedNodeId) {
        void loadSelectedAgentLens(selectedNodeId).catch(() => undefined);
        void loadSelectedAgentJobCard(selectedNodeId).catch(() => undefined);
      }
    }, 1100);
    return () => window.clearInterval(timer);
  }, [latestRun, loadIntegrationDirectory, loadMcpStatuses, loadMemoryDirectory, loadMemoryEntries, loadOutputBundle, loadRuns, loadSecretStatus, loadSelectedAgentActivity, loadSelectedAgentJobCard, loadSelectedAgentLens, loadSetupStatus, loadStorageDirectory, loadTimelineDirectory, loadWorkbenchSetupGuide, loadWorkbenchSummary, loadWorkspace, loadWorkspaceGuidance, loadWorkflowGuide, loadWorkflowSnapshots, running, selectedNodeId]);

  const saveProviderSecret = useCallback(async (key: string) => {
    const next = await api<SecretStatus>(`/api/config/secrets/${key}`, {
      method: 'PUT',
      body: JSON.stringify({ value: secretDrafts[key] ?? '' }),
    });
    setSecretStatus(next);
    setSecretDrafts((drafts) => ({ ...drafts, [key]: '' }));
    await Promise.all([loadRuntimeConfig(), loadWorkspace(), loadWorkbenchSetupGuide()]);
    setMessage(`${key} saved locally in .env.`);
  }, [loadRuntimeConfig, loadWorkbenchSetupGuide, loadWorkspace, secretDrafts]);

  const enableLocalVllmRuntime = useCallback(async () => {
    const next = await api<RuntimeConfig>('/api/config/runtime', {
      method: 'PUT',
      body: JSON.stringify({
        executionMode: 'real',
        vllmBaseUrl: runtimeConfig?.vllmBaseUrl ?? 'http://127.0.0.1:8000/v1',
        vllmModel: runtimeConfig?.vllmModel ?? 'Qwen/Qwen2.5-7B-Instruct',
      }),
    });
    setRuntimeConfig(next);
    await Promise.all([loadSetupStatus(), loadWorkbenchSetupGuide(), loadWorkspace(), loadWorkflowGuide()]);
    setMessage(`Local Qwen execution enabled with ${next.vllmModel}.`);
  }, [loadSetupStatus, loadWorkbenchSetupGuide, loadWorkspace, loadWorkflowGuide, runtimeConfig]);

  const loadArtifactContent = useCallback(async (artifact: RunArtifact) => {
    const next = await api<ArtifactContent>(`/api/runs/${artifact.runId}/artifacts/${artifact.id}`);
    setSelectedRunId(artifact.runId);
    setArtifactContent(next);
    setAgentActivityTab('outputs');
    setAppPage('outputs');
  }, []);

  const selectRunForOutputs = useCallback((runId: string) => {
    setSelectedRunId(runId);
    setArtifactContent(undefined);
    setSelectedAgentActivity(undefined);
    setOutputBundle(undefined);
    setAppPage('outputs');
  }, []);

  const runCodeSandbox = useCallback(async () => {
    if (!latestRun || !outputBundle) {
      setMessage('Run a workflow before using the code interpreter sandbox.');
      return;
    }
    setIsRunningSandbox(true);
    try {
      const result = await api<CodeSandboxResult>(`/api/runs/${latestRun.id}/sandbox/code`, {
        method: 'POST',
        body: JSON.stringify({
          code: codeSandboxCode,
          input: {
            goal: outputBundle.goal,
            stages: outputBundle.stages,
            artifacts: outputBundle.artifacts.map((artifact) => ({
              id: artifact.id,
              name: artifact.name,
              kind: artifact.kind,
              summary: artifact.summary,
            })),
            memoryWrites: outputBundle.memoryWrites.map((write) => ({
              id: write.id,
              storeId: write.storeId,
              summary: write.summary,
            })),
          },
          label: 'Code interpreter',
        }),
      });
      setRuns((items) => items.map((item) => (item.id === result.run.id ? result.run : item)));
      await loadOutputBundle(result.run.id);
      if (result.artifacts[0]) {
        await loadArtifactContent(result.artifacts[0]);
      }
      setMessage(`Code interpreter wrote ${result.artifacts.length} generated file${result.artifacts.length === 1 ? '' : 's'}.`);
    } finally {
      setIsRunningSandbox(false);
    }
  }, [codeSandboxCode, latestRun, loadArtifactContent, loadOutputBundle, outputBundle]);

  const createImageCanvasArtifact = useCallback(async () => {
    if (!latestRun || !outputBundle) {
      setMessage('Run a workflow before creating an image canvas.');
      return;
    }
    setIsCreatingImageCanvas(true);
    try {
      const result = await api<ImageCanvasResult>(`/api/runs/${latestRun.id}/sandbox/image-canvas`, {
        method: 'POST',
        body: JSON.stringify({
          title: 'Workflow image canvas',
          prompt: imageCanvasPrompt,
        }),
      });
      setRuns((items) => items.map((item) => (item.id === result.run.id ? result.run : item)));
      await loadOutputBundle(result.run.id);
      await loadArtifactContent(result.artifact);
      setMessage('Image canvas artifact created and added to the final output.');
    } finally {
      setIsCreatingImageCanvas(false);
    }
  }, [imageCanvasPrompt, latestRun, loadArtifactContent, loadOutputBundle, outputBundle]);

  const onNodesChange = useCallback(
    (changes: NodeChange<CanvasNode>[]) => {
      const agentChanges = changes.filter((change) => !('id' in change) || change.id !== 'final-output') as NodeChange<AgentNode>[];
      setNodes((items) => applyNodeChanges(agentChanges, items));
    },
    [],
  );
  const onEdgesChange = useCallback(
    (changes: EdgeChange<AgentEdge>[]) => {
      const workspaceChanges = changes.filter((change) => !('id' in change) || !change.id.startsWith('visual-'));
      setEdges((items) => applyEdgeChanges(workspaceChanges, items));
    },
    [],
  );
  const onConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) {
        return;
      }
      if (connection.source === 'final-output' || connection.target === 'final-output') {
        setAppPage('outputs');
        setMessage('The Final Output node collects run results automatically. Connect agents to each other on the canvas.');
        return;
      }
      setEdges((items) =>
        addEdge(
          decorateEdge({
            id: `edge-${Date.now().toString(36)}`,
            source: connection.source,
            target: connection.target,
            type: 'smoothstep',
            animated: true,
            data: {
              channel: 'context',
              payload: 'Compact context packet',
              guard: 'Upstream agent completed',
            },
          }),
          items,
        ),
      );
    },
    [],
  );

  const openChannelBuilder = useCallback((sourceId = selectedNodeId) => {
    const source = nodes.find((node) => node.id === sourceId) ?? nodes[0];
    const existingTargetId = source ? edges.find((edge) => edge.source === source.id)?.target : undefined;
    const target = nodes.find((node) => node.id === existingTargetId) ?? nodes.find((node) => source && node.id !== source.id);

    setChannelDraft((draft) => ({
      ...draft,
      sourceId: source?.id ?? draft.sourceId,
      targetId: target?.id ?? draft.targetId,
      payload: draft.payload || 'Share the useful context for the next agent.',
      guard: draft.guard || 'Source agent completed',
    }));
    setEditToolMode('channel');
    setShowSecondaryEditTools(true);
    setRightPanelTab('edit');
    setMessage(source ? `Choose what ${source.data.label} should share, then connect the agents.` : 'Choose two agents to connect.');
  }, [edges, nodes, selectedNodeId]);

  const buildDraftWorkspace = useCallback((): Workspace => ({
    ...workspace,
    nodes: nodes.map((node) => ({
      ...node,
      type: 'agent' as const,
      data: {
        ...node.data,
        topology: undefined,
      },
    })),
    edges: edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      type: edge.type,
      animated: edge.animated,
      label: edge.data ? `${edge.data.channel} · ${compactText(edge.data.payload)}` : edge.label,
      data: edge.data ?? { channel: 'context', payload: 'Compact context packet', guard: 'Upstream agent completed' },
    })) as GraphEdge[],
  }), [edges, nodes, workspace]);

  const saveWorkspaceGraph = useCallback(async () => {
    setIsSaving(true);
    try {
      const saved = await api<Workspace>('/api/workspaces/local', {
        method: 'PUT',
        body: JSON.stringify(buildDraftWorkspace()),
      });
      setWorkspace(saved);
      setSavedWorkspace(saved);
      setNodes(graphNodes(saved));
      setEdges(graphEdges(saved));
      setBackendWorkspaceMap(getWorkspaceVisibilityMap(saved));
      setBackendPlainWorkflowBrief(getPlainWorkflowBrief(saved));
      setBackendGuidedCanvasActions(getGuidedCanvasActions(saved));
      setBackendCanvasLens(getCanvasVisibilityLens(saved));
      setBackendWorkflowMap(getWorkspaceWorkflowMap(saved));
      setBackendAgentDirectory(getAgentWorkflowDirectory(saved));
      setBackendTimelineDirectory(getWorkspaceTimelineDirectory(saved));
      setBackendMemoryDirectory(getWorkspaceMemoryDirectory(saved, memoryEntries));
      setMessage('Saved workflow, agents, memory access, and handoffs.');
    } finally {
      setIsSaving(false);
    }
  }, [buildDraftWorkspace, memoryEntries]);

  const saveWorkflowSnapshot = useCallback(async () => {
    await saveWorkspaceGraph();
    const snapshot = await api<WorkflowSnapshot>('/api/workflows', {
      method: 'POST',
      body: JSON.stringify({ name: workspace.name }),
    });
    setWorkflowSnapshots((items) => [snapshot, ...items.filter((item) => item.id !== snapshot.id)]);
    setMessage(`Saved ${snapshot.name} to the local workflow library.`);
  }, [saveWorkspaceGraph, workspace.name]);

  const openWorkflowSnapshot = useCallback(async (snapshotId: string) => {
    const opened = await api<Workspace>(`/api/workflows/${snapshotId}/open`, { method: 'POST' });
    setWorkspace(opened);
    setSavedWorkspace(opened);
    setNodes(graphNodes(opened));
    setEdges(graphEdges(opened));
    setBackendWorkspaceMap(getWorkspaceVisibilityMap(opened));
    setBackendPlainWorkflowBrief(getPlainWorkflowBrief(opened));
    setBackendGuidedCanvasActions(getGuidedCanvasActions(opened));
    setBackendCanvasLens(getCanvasVisibilityLens(opened));
    setBackendWorkflowMap(getWorkspaceWorkflowMap(opened));
    setBackendAgentDirectory(getAgentWorkflowDirectory(opened));
    setBackendTimelineDirectory(getWorkspaceTimelineDirectory(opened));
    setBackendMemoryDirectory(getWorkspaceMemoryDirectory(opened, memoryEntries));
    setSelectedNodeId(opened.nodes[0]?.id ?? '');
    setSelectedEdgeId(undefined);
    setSelectedAgentActivity(undefined);
    setSelectedAgentLens(undefined);
    setAppPage('builder');
    await Promise.all([loadWorkflowSnapshots(), loadWorkflowGuide(), loadMcpStatuses(), loadIntegrationDirectory(), loadWorkspaceGuidance()]);
    setMessage(`Opened ${opened.name} from the local workflow library.`);
  }, [loadIntegrationDirectory, loadMcpStatuses, loadWorkspaceGuidance, loadWorkflowSnapshots, loadWorkflowGuide, memoryEntries]);

  const startRun = useCallback(async () => {
    await saveWorkspaceGraph();
    const run = await api<RunRecord>('/api/runs', {
      method: 'POST',
      body: JSON.stringify({ goal: workspace.objective }),
    });
    setSelectedRunId(run.id);
    setArtifactContent(undefined);
    setOutputBundle(undefined);
    setRuns((items) => [run, ...items]);
    setRightPanelTab('run');
    setAppPage('outputs');
      setMessage('Started workflow. Agent status, provider notes, generated files, and memory notes will update as the run progresses.');
  }, [saveWorkspaceGraph, workspace.objective]);

  const cancelLatestRun = useCallback(async () => {
    if (!latestRun) {
      return;
    }
    const run = await api<RunRecord>(`/api/runs/${latestRun.id}/cancel`, { method: 'POST' });
    setRuns((items) => items.map((item) => (item.id === run.id ? run : item)));
    setRightPanelTab('run');
    setMessage('Cancellation requested for the active run.');
  }, [latestRun]);

  const resumeLatestRun = useCallback(async () => {
    if (!latestRun) {
      return;
    }
    const run = await api<RunRecord>(`/api/runs/${latestRun.id}/resume`, { method: 'POST' });
    setRuns((items) => items.map((item) => (item.id === run.id ? run : item)));
    setRightPanelTab('run');
    setMessage('Resume requested. The runner will continue from the next incomplete level.');
  }, [latestRun]);

  const applyGuidedCanvasActionId = useCallback(async (actionId: GuidedCanvasAction['id']) => {
    setIsSaving(true);
    try {
      await api<Workspace>('/api/workspaces/local', {
        method: 'PUT',
        body: JSON.stringify(buildDraftWorkspace()),
      });
      const result = await api<AppliedGuidedCanvasAction>(`/api/workspaces/local/guided-actions/${actionId}/apply`, {
        method: 'POST',
        body: JSON.stringify({
          nodeId: selectedNode?.id,
          templateId: actionId === 'add-integration' ? 'project-files' : undefined,
        }),
      });
      const saved = result.workspace;
      setWorkspace(saved);
      setSavedWorkspace(saved);
      setNodes(graphNodes(saved));
      setEdges(graphEdges(saved));
      setBackendWorkspaceMap(getWorkspaceVisibilityMap(saved));
      setBackendPlainWorkflowBrief(getPlainWorkflowBrief(saved));
      setBackendGuidedCanvasActions(getGuidedCanvasActions(saved));
      setBackendCanvasLens(getCanvasVisibilityLens(saved));
      setBackendWorkflowMap(getWorkspaceWorkflowMap(saved));
      setBackendAgentDirectory(getAgentWorkflowDirectory(saved));
      setBackendTimelineDirectory(getWorkspaceTimelineDirectory(saved));
      setBackendMemoryDirectory(getWorkspaceMemoryDirectory(saved, memoryEntries));
      setSelectedNodeId(result.selectedNodeId ?? saved.nodes[0]?.id ?? '');
      setSelectedEdgeId(result.selectedEdgeId);
      setRightPanelTab(result.selectedEdgeId ? 'edit' : 'inspect');
      setAgentActivityTab(actionId === 'add-memory' ? 'memory' : 'reads');
      setShowSecondaryEditTools(false);
      setMessage(result.message);
      await Promise.all([loadWorkflowGuide(), loadWorkbenchSummary(), loadMemoryDirectory(), loadMcpStatuses()]);
    } finally {
      setIsSaving(false);
    }
  }, [buildDraftWorkspace, loadMcpStatuses, loadMemoryDirectory, loadWorkbenchSummary, loadWorkflowGuide, memoryEntries, selectedNode?.id]);

  const handleWorkflowGuideAction = useCallback((step: WorkspaceWorkflowGuide['steps'][number]) => {
    if (step.target === 'run') {
      void startRun();
      return;
    }
    if (step.target === 'profile') {
      setAppPage('profile');
      return;
    }
    if (step.target === 'project') {
      setIsGoalComposerOpen(true);
      return;
    }
    if (step.id === 'template') {
      void applyGuidedCanvasActionId(nodes.length < 2 ? 'add-agent' : 'connect-agents');
      return;
    }
    if (step.id === 'memory') {
      void applyGuidedCanvasActionId('add-memory');
      return;
    }
    void applyGuidedCanvasActionId('add-integration');
  }, [applyGuidedCanvasActionId, nodes.length, startRun]);

  const updateSelected = useCallback((patch: Partial<AgentData>) => {
    setNodes((items) =>
      items.map((node) => (node.id === selectedNodeId ? { ...node, data: { ...node.data, ...patch } } : node)),
    );
  }, [selectedNodeId]);

  const toggleSelectedSubAgents = useCallback(() => {
    if (!selectedNode) {
      return;
    }
    const enabled = !selectedNode.data.subAgentPolicy.enabled;
    updateSelected({
      subAgentPolicy: {
        ...selectedNode.data.subAgentPolicy,
        enabled,
        strategy: enabled && selectedNode.data.subAgentPolicy.strategy === 'off' ? 'auto' : selectedNode.data.subAgentPolicy.strategy,
        maxSubAgents: enabled ? Math.max(selectedNode.data.subAgentPolicy.maxSubAgents, 2) : 0,
        spawnWhen: selectedNode.data.subAgentPolicy.spawnWhen || 'Split separable work into temporary helpers when it reduces risk or latency.',
        inheritMemory: true,
      },
    });
    setMessage(enabled
      ? `${selectedNode.data.label} can now plan temporary helper agents when work can be split safely.`
      : `${selectedNode.data.label} will stay as a single agent.`);
  }, [selectedNode, updateSelected]);

  const updateSelectedEdge = useCallback((patch: Partial<GraphEdge['data']>) => {
    setEdges((items) =>
      items.map((edge) => {
        if (edge.id !== selectedEdgeId) {
          return edge;
        }
        const data = {
          channel: edge.data?.channel ?? 'context',
          payload: edge.data?.payload ?? 'Compact context packet',
          guard: edge.data?.guard ?? 'Upstream agent completed',
          ...patch,
        };
        return decorateEdge({
          ...edge,
          data,
          animated: data.channel === 'handoff' || data.channel === 'artifact' ? true : edge.animated,
        } as GraphEdge);
      }),
    );
  }, [selectedEdgeId]);

  const addChannelFromDraft = useCallback(() => {
    const sourceId = nodes.some((node) => node.id === channelDraft.sourceId) ? channelDraft.sourceId : nodes[0]?.id;
    const targetId = nodes.some((node) => node.id === channelDraft.targetId)
      ? channelDraft.targetId
      : nodes.find((node) => node.id !== sourceId)?.id;

    if (!sourceId || !targetId || sourceId === targetId) {
      setMessage('Choose two different agents before creating a channel.');
      return;
    }

    const id = `edge-${Date.now().toString(36)}`;
    const next = decorateEdge({
      id,
      source: sourceId,
	      target: targetId,
	      type: 'smoothstep',
	      animated: channelDraft.channel === 'handoff' || channelDraft.channel === 'artifact',
	      data: {
        channel: channelDraft.channel,
        payload: channelDraft.payload.trim() || 'Compact context packet',
        guard: channelDraft.guard.trim() || 'Source agent completed',
      },
    });
    setEdges((items) => [...items, next]);
    setSelectedEdgeId(id);
    setSelectedNodeId(targetId);
    setRightPanelTab('edit');
    setMessage('Created a visible context channel. Save the workspace to persist it.');
  }, [channelDraft, nodes]);

  const removeSelectedEdge = useCallback(() => {
    if (!selectedEdge) {
      return;
    }
    setEdges((items) => items.filter((edge) => edge.id !== selectedEdge.id));
    setSelectedEdgeId(undefined);
    setMessage('Removed the selected channel. Save the workspace to persist the change.');
  }, [selectedEdge]);

  const updateWorkspaceDraft = useCallback((patch: Partial<Workspace>) => {
    setWorkspace((current) => ({ ...current, ...patch }));
  }, []);

  const addAgent = useCallback((blueprintId: AgentBlueprintId = 'builder') => {
    const id = `agent-${Date.now().toString(36)}`;
    const nextNode = createAgentFromBlueprint(
      blueprintId,
      id,
      { x: 180 + nodes.length * 42, y: 180 + nodes.length * 32 },
      workspace.providers,
    ) as AgentNode;
    setNodes((items) => [...items, nextNode]);
    setSelectedNodeId(id);
    setSelectedEdgeId(undefined);
    setRightPanelTab('edit');
    setMessage(`Added ${nextNode.data.label}. Edit its purpose, model, memory, and capabilities in the inspector.`);
  }, [nodes.length, workspace.providers]);

  const openAgentStarterPalette = useCallback(() => {
    setEditToolMode('agent');
    setShowSecondaryEditTools(true);
    setSelectedEdgeId(undefined);
    setRightPanelTab('edit');
    setMessage('Choose an agent role to add to the canvas.');
  }, []);

  const arrangeCanvas = useCallback(() => {
    setNodes((items) => {
      const indegree = new Map(items.map((node) => [node.id, 0]));
      const outgoing = new Map(items.map((node) => [node.id, [] as string[]]));
      for (const edge of edges) {
        if (!indegree.has(edge.source) || !indegree.has(edge.target)) {
          continue;
        }
        indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
        outgoing.get(edge.source)?.push(edge.target);
      }

      const byId = new Map(items.map((node) => [node.id, node]));
      const remaining = new Set(items.map((node) => node.id));
      const levels: AgentNode[][] = [];
      while (remaining.size) {
        const ready = [...remaining]
          .filter((id) => (indegree.get(id) ?? 0) === 0)
          .sort((left, right) => (byId.get(left)?.position.y ?? 0) - (byId.get(right)?.position.y ?? 0));
        const levelIds = ready.length ? ready : [[...remaining][0]].filter((id): id is string => Boolean(id));
        levels.push(levelIds.map((id) => byId.get(id)).filter((node): node is AgentNode => Boolean(node)));
        for (const id of levelIds) {
          remaining.delete(id);
          for (const target of outgoing.get(id) ?? []) {
            indegree.set(target, Math.max(0, (indegree.get(target) ?? 0) - 1));
          }
        }
      }

      const positions = new Map<string, { x: number; y: number }>();
      levels.forEach((level, levelIndex) => {
        const yOffset = Math.max(0, (level.length - 1) * 82);
        level.forEach((node, rowIndex) => {
          positions.set(node.id, {
            x: 70 + levelIndex * 330,
            y: 145 + rowIndex * 164 - yOffset,
          });
        });
      });

      return items.map((node) => ({
        ...node,
        position: positions.get(node.id) ?? node.position,
      }));
    });
    setSelectedEdgeId(undefined);
    setMessage('Arranged the canvas left-to-right by context flow. Save the workspace to persist it.');
  }, [edges]);

  const applyCanvasToolbarAction = useCallback(() => {
    if (canvasToolbarActionId === 'add-agent') {
      openAgentStarterPalette();
      return;
    }
    if (canvasToolbarActionId === 'connect-agents') {
      openChannelBuilder();
      return;
    }
    if (canvasToolbarActionId === 'arrange') {
      arrangeCanvas();
      return;
    }
    if (canvasToolbarActionId === 'save-graph') {
      void saveWorkspaceGraph();
      return;
    }
    if (canvasToolbarActionId === 'save-dashboard') {
      void saveWorkflowSnapshot();
    }
  }, [arrangeCanvas, canvasToolbarActionId, openAgentStarterPalette, openChannelBuilder, saveWorkspaceGraph, saveWorkflowSnapshot]);

  const removeSelectedAgent = useCallback(() => {
    if (!selectedNode) {
      return;
    }
    if (nodes.length <= 1) {
      setMessage('Keep at least one agent in the workspace.');
      return;
    }
    const remaining = nodes.filter((node) => node.id !== selectedNode.id);
    setNodes(remaining);
    setEdges((items) => items.filter((edge) => edge.source !== selectedNode.id && edge.target !== selectedNode.id));
    setSelectedNodeId(remaining[0]?.id ?? '');
    setSelectedEdgeId(undefined);
    setMessage(`Removed ${selectedNode.data.label} and its connected handoffs. Save the workspace to persist it.`);
  }, [nodes, selectedNode]);

  const applyWorkflowPreset = useCallback(async (preset: WorkflowPresetId) => {
    setIsSaving(true);
    try {
      await api<Workspace>('/api/workspaces/local', {
        method: 'PUT',
        body: JSON.stringify(buildDraftWorkspace()),
      });
      const saved = await api<Workspace>(`/api/templates/workflows/${preset}/apply`, { method: 'POST' });
      setWorkspace(saved);
      setSavedWorkspace(saved);
      setNodes(graphNodes(saved));
      setEdges(graphEdges(saved));
      setBackendWorkspaceMap(getWorkspaceVisibilityMap(saved));
      setBackendPlainWorkflowBrief(getPlainWorkflowBrief(saved));
      setBackendGuidedCanvasActions(getGuidedCanvasActions(saved));
      setBackendCanvasLens(getCanvasVisibilityLens(saved));
      setBackendWorkflowMap(getWorkspaceWorkflowMap(saved));
      setBackendAgentDirectory(getAgentWorkflowDirectory(saved));
      setBackendTimelineDirectory(getWorkspaceTimelineDirectory(saved));
      setBackendMemoryDirectory(getWorkspaceMemoryDirectory(saved, memoryEntries));
      setSelectedNodeId(saved.nodes[0]?.id ?? 'agent-planner');
      setSelectedEdgeId(undefined);
      setSelectedAgentActivity(undefined);
      setSelectedAgentLens(undefined);
      setSelectedWorkflowPresetId(preset);
      const template = workflowTemplates.find((item) => item.id === preset);
      setMessage(`Applied ${template?.label ?? 'workflow template'} and kept the current project goal and notes.`);
    } finally {
      setIsSaving(false);
    }
  }, [buildDraftWorkspace, memoryEntries]);

  const modelCatalogOptions = useMemo(() => getModelCatalogOptions(workspace.providers), [workspace.providers]);
  const primaryModelCatalogOptions = modelCatalogOptions.slice(0, 6);
  const selectedAgentProvider = selectedNode
    ? workspace.providers.find((provider) => provider.id === selectedNode.data.modelProviderId)
    : undefined;
  const recommendedSetupOption = workbenchSetupGuide?.options.find((option) => option.id === workbenchSetupGuide.recommendedOptionId)
    ?? workbenchSetupGuide?.options.find((option) => option.primary)
    ?? workbenchSetupGuide?.options[0];
  const workflowPipelineGuides = useMemo<WorkflowPipelineGuide[]>(() => getWorkflowPipelineGuides(workspace.providers), [workspace.providers]);
  const workflowPipelineGuideById = useMemo(() => new Map(workflowPipelineGuides.map((guide) => [guide.id, guide])), [workflowPipelineGuides]);
  const selectedWorkflowTemplate = workflowTemplates.find((template) => template.id === selectedWorkflowPresetId) ?? workflowTemplates[0];
  const selectedWorkflowGuide = workflowPipelineGuideById.get(selectedWorkflowTemplate.id);
  const mcpSecretKeys = useMemo(() => {
    return Array.from(new Set(mcpConnectionTemplates.flatMap((template) => template.requiredEnvKeys))).sort();
  }, []);
  const integrationSecretRows = useMemo(() => {
    return mcpSecretKeys.map((key) => {
      const templates = mcpConnectionTemplates.filter((template) => template.requiredEnvKeys.includes(key));
      const names = templates.map((template) => template.name);
      const label = names.length === 1 ? names[0] : names.length ? `${names.join(' / ')} setting` : 'Capability setting';
      return {
        key,
        label,
        detail: names.length ? `Used by ${names.join(', ')}` : 'Used by a capability template',
      };
    });
  }, [mcpSecretKeys]);
  const integrationCardStatus = useCallback((template: typeof mcpConnectionTemplates[number]) => {
    if (template.requiredEnvKeys.length) {
      return 'Needs a saved setting';
    }
    if (template.category === 'files') {
      return 'Works with local project access';
    }
    if (template.category === 'code') {
      return 'Review before enabling tools';
    }
    if (template.category === 'remote') {
      return 'Needs a trusted server URL';
    }
    return 'Ready to review';
  }, []);
  const blueprintCapabilityLabel = useCallback((blueprint: typeof agentBlueprints[number]) => {
    if (blueprint.id === 'builder') {
      return 'Local builder';
    }
    if (blueprint.id === 'planner') {
      return 'Planning agent';
    }
    if (blueprint.id === 'reviewer') {
      return 'Review agent';
    }
    return 'Research agent';
  }, []);
  const guidedNextStep = workflowGuide?.steps.find((step) => step.status === 'current');
  const currentArtifactContent = artifactContent?.artifact.runId === latestRun?.id ? artifactContent : undefined;
  const finalArtifacts = (outputBundle?.artifacts ?? latestRun?.artifacts ?? []).slice().reverse();
  const finalArtifact = currentArtifactContent?.artifact ?? finalArtifacts[0];
  const runArtifactsForSummary = useMemo(() => outputBundle?.artifacts ?? latestRun?.artifacts ?? [], [latestRun?.artifacts, outputBundle?.artifacts]);
  const runRealityRows = useMemo(() => {
    return nodes.map((node) => {
      const artifacts = runArtifactsForSummary.filter((artifact) => artifact.nodeId === node.id);
      const latestArtifact = artifacts.at(-1);
      const limitations = artifacts.flatMap((artifact) => (
        Array.isArray(artifact.metadata?.limitations) ? artifact.metadata.limitations.filter((item): item is string => typeof item === 'string') : []
      ));
      const memoryWriteCount = (outputBundle?.memoryWrites ?? latestRun?.memoryWrites ?? []).filter((write) => write.nodeId === node.id).length;
      return {
        nodeId: node.id,
        label: node.data.label,
        mode: artifactModeLabel(latestArtifact?.metadata?.mode),
        provider: latestArtifact
          ? artifactProviderLabel(latestArtifact.metadata?.providerId, latestArtifact.metadata?.model ?? latestArtifact.metadata?.requestedModel)
          : userFacingModelSetupLabel(node),
        outputs: artifacts.length,
        memoryWriteCount,
        limitations: Array.from(new Set(limitations)),
      };
    });
  }, [latestRun?.memoryWrites, nodes, outputBundle?.memoryWrites, runArtifactsForSummary]);
  const fallbackAgentCount = runRealityRows.filter((row) => row.mode === 'Preview fallback').length;

  const draftWorkspace = useMemo((): Workspace => ({
      ...workspace,
      nodes: nodes.map((node) => ({
        ...node,
        type: 'agent' as const,
        data: {
          ...node.data,
          topology: undefined,
        },
      })),
      edges: edges.map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        type: edge.type,
        animated: edge.animated,
        label: typeof edge.label === 'string' ? edge.label : undefined,
        data: edge.data ?? { channel: 'context', payload: 'Compact context packet', guard: 'Upstream agent completed' },
      })) as GraphEdge[],
  }), [edges, nodes, workspace]);

  const selectedAgentEvents = useMemo(() => {
    if (!latestRun || !selectedNodeId) {
      return [];
    }
    return latestRun.events.filter((event) => event.nodeId === selectedNodeId).slice(-8).reverse();
  }, [latestRun, selectedNodeId]);

  const selectedAgentArtifacts = useMemo(() => {
    return latestRun?.artifacts.filter((artifact) => artifact.nodeId === selectedNodeId).slice(-4).reverse() ?? [];
  }, [latestRun, selectedNodeId]);

  const selectedArtifactContent = currentArtifactContent?.artifact.nodeId === selectedNodeId ? currentArtifactContent : undefined;

  const selectedAgentMemoryWrites = useMemo(() => {
    return latestRun?.memoryWrites.filter((write) => write.nodeId === selectedNodeId).slice(-4).reverse() ?? [];
  }, [latestRun, selectedNodeId]);

  const selectedAgentEdges = useMemo(() => {
    const incoming = edges.filter((edge) => edge.target === selectedNodeId);
    const outgoing = edges.filter((edge) => edge.source === selectedNodeId);
    return { incoming, outgoing };
  }, [edges, selectedNodeId]);

  const selectedAgentMemoryStores = useMemo(() => {
    if (!selectedNode) {
      return [];
    }
    return workspace.memoryStores.filter((memory) => selectedNode.data.memoryAccess.includes(memory.id));
  }, [selectedNode, workspace.memoryStores]);

  const selectedMcpStatusById = useMemo(() => {
    const entries = mcpStatuses
      .filter((status) => status.agentId === selectedNodeId)
      .map((status) => [status.connectionId, status] as const);
    return new Map(entries);
  }, [mcpStatuses, selectedNodeId]);

  const plainWorkflowBrief = useMemo(() => {
    return getPlainWorkflowBrief(draftWorkspace);
  }, [draftWorkspace]);

  const guidedCanvasActions = useMemo(() => {
    return getGuidedCanvasActions(draftWorkspace);
  }, [draftWorkspace]);

  const canvasLens = useMemo(() => {
    return getCanvasVisibilityLens(draftWorkspace);
  }, [draftWorkspace]);

  const workflowMap = useMemo(() => {
    return getWorkspaceWorkflowMap(draftWorkspace, latestRun);
  }, [draftWorkspace, latestRun]);

  const agentDirectory = useMemo(() => {
    return getAgentWorkflowDirectory(draftWorkspace, latestRun);
  }, [draftWorkspace, latestRun]);

  const agentJobCards = useMemo(() => {
    return getAgentJobCards(draftWorkspace, latestRun);
  }, [draftWorkspace, latestRun]);

  const connectionCards = useMemo(() => {
    return getConnectionHandoffCards(draftWorkspace);
  }, [draftWorkspace]);

  const displayedNodes = useMemo((): AgentNode[] => {
    const cardByNodeId = new Map(agentJobCards.map((card) => [card.nodeId, card]));
    const mcpStatusByConnectionId = new Map(mcpStatuses.map((status) => [status.connectionId, status]));
    return nodes.map((node) => ({
      ...node,
      data: {
        ...node.data,
        topology: {
          reads: cardByNodeId.get(node.id)?.counts.reads ?? edges.filter((edge) => edge.target === node.id).length,
          writes: cardByNodeId.get(node.id)?.counts.writes ?? edges.filter((edge) => edge.source === node.id).length,
          memoryStores: cardByNodeId.get(node.id)?.counts.memoryStores ?? node.data.memoryAccess.length,
          integrations: cardByNodeId.get(node.id)?.counts.integrations ?? node.data.mcpConnections.length,
          outputs: cardByNodeId.get(node.id)?.counts.outputs ?? latestRun?.artifacts.filter((artifact) => artifact.nodeId === node.id).length ?? 0,
          memoryWrites: cardByNodeId.get(node.id)?.counts.memoryWrites ?? latestRun?.memoryWrites.filter((write) => write.nodeId === node.id).length ?? 0,
          readLabels: cardByNodeId.get(node.id)?.reads.labels ?? [],
          writeLabels: cardByNodeId.get(node.id)?.writes.labels ?? [],
          memoryLabels: cardByNodeId.get(node.id)?.memory.stores.map((memory) => memory.name) ?? [],
          memoryLocationLabels: cardByNodeId.get(node.id)?.memory.stores.map((memory) => `${memory.kind} · ${memory.scope}`) ?? [],
          integrationLabels: cardByNodeId.get(node.id)?.integrations.connections.map((connection) => connection.name) ?? [],
          integrationStateLabels: node.data.mcpConnections.map((connection) => {
            const status = mcpStatusByConnectionId.get(connection.id)?.status ?? (connection.enabled ? 'enabled' : 'disabled');
            return `${connection.name}: ${status.replace('-', ' ')}`;
          }),
          outputSummary: cardByNodeId.get(node.id)?.outputs.summary ?? 'Waiting for a run.',
          helperSummary: cardByNodeId.get(node.id)?.helpers.summary.replace(/^Can spawn up to /, 'up to ').replace(/ helper agents.*$/, ' helpers') ?? 'solo',
        },
      },
    }));
  }, [agentJobCards, edges, latestRun, mcpStatuses, nodes]);

  const canvasNodes = useMemo((): CanvasNode[] => {
    const maxX = displayedNodes.length ? Math.max(...displayedNodes.map((node) => node.position.x)) : 420;
    const averageY = displayedNodes.length
      ? displayedNodes.reduce((total, node) => total + node.position.y, 0) / displayedNodes.length
      : 180;
    const finalNode: FinalOutputNode = {
      id: 'final-output',
      type: 'finalOutput',
      position: { x: maxX + 360, y: averageY },
      draggable: false,
      selectable: true,
      data: {
        label: outputBundle?.finalNode.label ?? 'Final Output',
        summary: outputBundle?.summary ?? 'Run the workflow and this node collects model outputs, memory notes, code files, image canvases, and review notes.',
        ready: outputBundle?.finalNode.ready ?? Boolean(latestRun?.artifacts.length || latestRun?.memoryWrites.length),
        artifactCount: latestRun?.artifacts.length ?? outputBundle?.artifacts.length ?? 0,
        memoryWriteCount: latestRun?.memoryWrites.length ?? outputBundle?.memoryWrites.length ?? 0,
        surfaces: outputBundle?.finalNode.surfaces ?? ['text', 'memory', 'review'],
        cards: outputBundle?.finalCanvas.cards.map((card) => ({
          id: card.id,
          label: card.label,
          status: card.status,
          detail: card.detail,
        })) ?? [
          {
            id: 'draft-output',
            label: 'Generated outputs',
            status: 'empty',
            detail: 'Run the workflow to collect model outputs and generated files.',
          },
          {
            id: 'draft-memory',
            label: 'Local memory',
            status: 'empty',
            detail: 'Agent memory notes will be saved to local stores.',
          },
          {
            id: 'draft-review',
            label: 'Review state',
            status: 'empty',
            detail: 'Reviewer notes and errors will appear after a run.',
          },
          {
            id: 'draft-workflow',
            label: 'Workflow path',
            status: 'empty',
            detail: 'The final node receives handoffs from terminal agents on the canvas.',
          },
        ],
      },
    };
    return [...displayedNodes, finalNode];
  }, [displayedNodes, latestRun, outputBundle]);

  const canvasEdges = useMemo((): AgentEdge[] => {
    const outgoingAgentIds = new Set(edges.map((edge) => edge.source));
    const terminalNodes = nodes.filter((node) => !outgoingAgentIds.has(node.id));
    const finalEdges = terminalNodes.map((node) => decorateEdge({
      id: `visual-${node.id}-final-output`,
      source: node.id,
      target: 'final-output',
      type: 'smoothstep',
      animated: true,
      label: 'generated file · final output',
      data: {
        channel: 'artifact',
        payload: 'Collect final model output, generated files, and memory summary',
        guard: 'Agent completed',
      },
    }));
    return [...edges, ...finalEdges].map((edge) => ({
      ...edge,
      className: `${edge.className ?? ''} ${selectedEdgeId === edge.id ? 'is-selected-edge' : ''}`.trim(),
      style: {
        ...edge.style,
        strokeWidth: selectedEdgeId === edge.id ? 4 : edge.style?.strokeWidth,
      },
    }));
  }, [edges, nodes, selectedEdgeId]);

  const hasUnsavedGraphDraft = useMemo(() => {
    return JSON.stringify(savedWorkspace.nodes) !== JSON.stringify(nodes) || JSON.stringify(graphEdges(savedWorkspace)) !== JSON.stringify(edges);
  }, [edges, nodes, savedWorkspace]);

  const hasUnsavedWorkspaceDraft = useMemo(() => {
    const savedMetadata = {
      id: savedWorkspace.id,
      name: savedWorkspace.name,
      objective: savedWorkspace.objective,
      description: savedWorkspace.description,
      providers: savedWorkspace.providers,
      memoryStores: savedWorkspace.memoryStores,
      guidedSuggestions: savedWorkspace.guidedSuggestions,
    };
    const draftMetadata = {
      id: workspace.id,
      name: workspace.name,
      objective: workspace.objective,
      description: workspace.description,
      providers: workspace.providers,
      memoryStores: workspace.memoryStores,
      guidedSuggestions: workspace.guidedSuggestions,
    };
    return hasUnsavedGraphDraft || JSON.stringify(savedMetadata) !== JSON.stringify(draftMetadata);
  }, [hasUnsavedGraphDraft, savedWorkspace, workspace]);

  const saveWorkspaceObjective = useCallback(async () => {
    const draft = buildDraftWorkspace();
    const comparableDraft = { ...draft, objective: savedWorkspace.objective, updatedAt: savedWorkspace.updatedAt };
    const graphChanged = JSON.stringify(comparableDraft) !== JSON.stringify(savedWorkspace);
    if (graphChanged) {
      await saveWorkspaceGraph();
      return;
    }

    setIsSaving(true);
    try {
      const result = await api<AppliedWorkspaceObjective>('/api/workspaces/local/objective', {
        method: 'PATCH',
        body: JSON.stringify({ objective: workspace.objective }),
      });
      setWorkspace(result.workspace);
      setSavedWorkspace(result.workspace);
      setNodes(graphNodes(result.workspace));
      setEdges(graphEdges(result.workspace));
      setBackendWorkspaceMap(getWorkspaceVisibilityMap(result.workspace));
      setBackendPlainWorkflowBrief(getPlainWorkflowBrief(result.workspace));
      setBackendGuidedCanvasActions(getGuidedCanvasActions(result.workspace));
      setBackendCanvasLens(getCanvasVisibilityLens(result.workspace));
      setBackendWorkflowMap(getWorkspaceWorkflowMap(result.workspace));
      setBackendAgentDirectory(getAgentWorkflowDirectory(result.workspace));
      setBackendTimelineDirectory(getWorkspaceTimelineDirectory(result.workspace));
      setBackendMemoryDirectory(getWorkspaceMemoryDirectory(result.workspace, memoryEntries));
      setMessage(result.message);
    } finally {
      setIsSaving(false);
    }
  }, [buildDraftWorkspace, memoryEntries, saveWorkspaceGraph, savedWorkspace, workspace.objective]);

  const displayedPlainWorkflowBrief = hasUnsavedWorkspaceDraft
    ? plainWorkflowBrief
    : backendPlainWorkflowBrief ?? plainWorkflowBrief;
  const displayedGuidedCanvasActions = hasUnsavedWorkspaceDraft
    ? guidedCanvasActions
    : backendGuidedCanvasActions ?? guidedCanvasActions;
  const displayedCanvasLens = hasUnsavedWorkspaceDraft
    ? canvasLens
    : backendCanvasLens ?? canvasLens;
  const canvasLensSummary = useMemo(() => {
    if (canvasLensView === 'memory') {
      const firstStore = displayedCanvasLens.memory[0];
      return firstStore
        ? `${firstStore.name} stores local memory for ${firstStore.agentLabels.slice(0, 3).join(', ') || 'no agents yet'}`
        : 'No local memory stores are attached to agents yet.';
    }
    if (canvasLensView === 'capabilities') {
      const firstIntegration = displayedCanvasLens.integrations[0];
      return firstIntegration
        ? `${firstIntegration.agentLabel} has ${firstIntegration.name} ${firstIntegration.enabled ? 'enabled' : 'attached but disabled'}`
        : 'No agent capabilities are attached yet.';
    }
    const firstChannel = displayedCanvasLens.context[0];
    return firstChannel
      ? `${firstChannel.sourceLabel} shares ${firstChannel.channel} with ${firstChannel.targetLabel}: ${firstChannel.payload}`
      : 'No visible handoffs yet.';
  }, [canvasLensView, displayedCanvasLens]);
  const openCanvasLensDetail = useCallback(() => {
    setIsCanvasFocusMode(false);
    if (canvasLensView === 'memory') {
      setWorkflowDetailView('memory');
      setAgentActivityTab('memory');
      setRightPanelTab('inspect');
      return;
    }
    if (canvasLensView === 'capabilities') {
      const firstIntegration = displayedCanvasLens.integrations[0];
      setSelectedNodeId(firstIntegration?.agentId ?? selectedNodeId);
      setAgentContractView('integrations');
      setWorkflowDetailView('integrations');
      setRightPanelTab('edit');
      return;
    }
    const firstChannel = displayedCanvasLens.context[0];
    if (firstChannel) {
      setSelectedEdgeId(firstChannel.id);
      setSelectedNodeId(firstChannel.targetId);
      setEditToolMode('channel');
      setShowSecondaryEditTools(true);
      setRightPanelTab('edit');
      return;
    }
    openChannelBuilder();
  }, [canvasLensView, displayedCanvasLens, openChannelBuilder, selectedNodeId]);
  const displayedWorkflowMap = hasUnsavedWorkspaceDraft
    ? workflowMap
    : backendWorkflowMap ?? workflowMap;
  const displayedAgentDirectory = hasUnsavedWorkspaceDraft
    ? agentDirectory
    : backendAgentDirectory ?? agentDirectory;
  const selectedAgentDirectoryRow = useMemo(() => {
    return displayedAgentDirectory.rows.find((row) => row.nodeId === selectedNodeId) ?? displayedAgentDirectory.rows[0];
  }, [displayedAgentDirectory.rows, selectedNodeId]);
  const displayedAgentJobCards = hasUnsavedWorkspaceDraft
    ? agentJobCards
    : backendAgentJobCards ?? agentJobCards;
  const displayedConnectionCards = hasUnsavedWorkspaceDraft
    ? connectionCards
    : backendConnectionCards ?? connectionCards;
  const displayedSelectedConnectionCard = selectedEdgeId
    ? displayedConnectionCards.find((card) => card.edgeId === selectedEdgeId) ?? connectionCards.find((card) => card.edgeId === selectedEdgeId)
    : undefined;
  const draftMemoryDirectory = useMemo(() => getWorkspaceMemoryDirectory(draftWorkspace, memoryEntries), [draftWorkspace, memoryEntries]);
  const draftStorageDirectory = useMemo(
    () => getWorkspaceStorageDirectory(draftWorkspace, runs, memoryEntries, workflowSnapshots.length),
    [draftWorkspace, memoryEntries, runs, workflowSnapshots.length],
  );
  const draftIntegrationDirectory = useMemo(() => getWorkspaceIntegrationDirectory(draftWorkspace, mcpStatuses), [draftWorkspace, mcpStatuses]);
  const displayedMemoryDirectory = hasUnsavedWorkspaceDraft
    ? draftMemoryDirectory
    : backendMemoryDirectory ?? draftMemoryDirectory;
  const displayedStorageDirectory = hasUnsavedWorkspaceDraft
    ? draftStorageDirectory
    : backendStorageDirectory ?? draftStorageDirectory;
  const displayedIntegrationDirectory = hasUnsavedWorkspaceDraft
    ? draftIntegrationDirectory
    : backendIntegrationDirectory ?? draftIntegrationDirectory;
  const draftSelectedAgentLens = useMemo(() => {
    return selectedNodeId ? getAgentWorkflowLens(draftWorkspace, selectedNodeId) : undefined;
  }, [draftWorkspace, selectedNodeId]);
  const displayedSelectedAgentLens = hasUnsavedWorkspaceDraft
    ? draftSelectedAgentLens
    : selectedAgentLens?.nodeId === selectedNodeId ? selectedAgentLens : draftSelectedAgentLens;
  const draftSelectedAgentJobCard = selectedNodeId
    ? agentJobCards.find((card) => card.nodeId === selectedNodeId)
    : undefined;
  const displayedSelectedAgentJobCard = hasUnsavedWorkspaceDraft
    ? draftSelectedAgentJobCard
    : selectedAgentJobCard?.nodeId === selectedNodeId
      ? selectedAgentJobCard
      : displayedAgentJobCards.find((card) => card.nodeId === selectedNodeId) ?? draftSelectedAgentJobCard;
  const displayedAgentEvents = selectedAgentActivity?.workflow.events.slice(-8).reverse() ?? selectedAgentEvents;
  const displayedAgentArtifacts = selectedAgentActivity?.outputs.artifacts.slice(-4).reverse() ?? selectedAgentArtifacts;
  const displayedAgentMemoryWrites = selectedAgentActivity?.memory.writes.slice(-4).reverse() ?? selectedAgentMemoryWrites;
  const displayedAgentMemoryStores = selectedAgentActivity?.memory.stores ?? displayedSelectedAgentLens?.memory.stores ?? selectedAgentMemoryStores;
  const displayedAgentMemoryStoreNames = useMemo(() => {
    return new Map(displayedAgentMemoryStores.map((memory) => [memory.id, memory.name] as const));
  }, [displayedAgentMemoryStores]);
  const workspaceMemoryStoreLabels = useMemo(() => {
    return new Map(workspace.memoryStores.map((memory) => [
      memory.id,
      `${memory.name} · ${memory.kind} · ${memory.scope}`,
    ] as const));
  }, [workspace.memoryStores]);
  const openSelectedAgentOutputs = useCallback(() => {
    setAgentActivityTab('outputs');
    const latestArtifact = displayedAgentArtifacts[0];
    if (latestArtifact) {
      void loadArtifactContent(latestArtifact);
    }
  }, [displayedAgentArtifacts, loadArtifactContent]);
  const displayedIncomingChannels = selectedAgentActivity?.context.readsFrom ?? displayedSelectedAgentLens?.context.readsFrom ?? selectedAgentEdges.incoming.map((edge) => ({
    id: edge.id,
    sourceId: edge.source,
    sourceLabel: nodes.find((node) => node.id === edge.source)?.data.label ?? edge.source,
    targetId: edge.target,
    targetLabel: nodes.find((node) => node.id === edge.target)?.data.label ?? edge.target,
    channel: edge.data?.channel ?? 'context',
    payload: edge.data?.payload ?? 'Context packet',
    guard: edge.data?.guard ?? 'No guard',
  }));
  const displayedOutgoingChannels = selectedAgentActivity?.context.writesTo ?? displayedSelectedAgentLens?.context.writesTo ?? selectedAgentEdges.outgoing.map((edge) => ({
    id: edge.id,
    sourceId: edge.source,
    sourceLabel: nodes.find((node) => node.id === edge.source)?.data.label ?? edge.source,
    targetId: edge.target,
    targetLabel: nodes.find((node) => node.id === edge.target)?.data.label ?? edge.target,
    channel: edge.data?.channel ?? 'context',
    payload: edge.data?.payload ?? 'Context packet',
    guard: edge.data?.guard ?? 'No guard',
  }));
  const displayedMcpConnections = selectedAgentActivity?.context.mcpConnections ?? displayedSelectedAgentLens?.integrations.connections ?? selectedNode?.data.mcpConnections ?? emptyMcpConnections;
  const displayedIntegrationToolResults = selectedAgentActivity?.context.integrationToolResults ?? [];
  const displayedActivityStatus = selectedAgentActivity?.workflow.status ?? displayedSelectedAgentLens?.acts.status ?? selectedNode?.data.status ?? 'idle';
  const displayedActivityPolicy = selectedAgentActivity?.context.policy ?? displayedSelectedAgentLens?.context.policy ?? selectedNode?.data.contextPolicy ?? '';
  const selectedAgentContractSummary = useMemo(() => {
    if (!selectedNode) {
      return { label: 'No agent selected', detail: 'Select an agent on the canvas.', action: 'Inspect' };
    }
    if (agentContractView === 'job') {
      return {
        label: 'Job',
        detail: displayedSelectedAgentJobCard?.goal ?? selectedNode.data.goal,
        action: 'Edit contract',
      };
    }
    if (agentContractView === 'acts') {
      return {
        label: 'Acts',
        detail: displayedSelectedAgentJobCard?.tools.labels.join(', ') || 'Memory recall, output notes',
        action: 'Show acts',
      };
    }
    if (agentContractView === 'reads') {
      return {
        label: 'Gets context',
        detail: displayedSelectedAgentJobCard?.reads.labels.join(', ') ?? (displayedIncomingChannels.length ? displayedIncomingChannels.map((channel) => channel.sourceLabel).join(', ') : 'Project goal'),
        action: 'Show sources',
      };
    }
    if (agentContractView === 'writes') {
      return {
        label: 'Sends context',
        detail: displayedSelectedAgentJobCard?.writes.labels.join(', ') ?? (displayedOutgoingChannels.length ? displayedOutgoingChannels.map((channel) => channel.targetLabel).join(', ') : 'Final output'),
        action: 'Show handoffs',
      };
    }
    if (agentContractView === 'memory') {
      return {
        label: 'Memory',
        detail: displayedSelectedAgentJobCard?.memory.stores.map((memory) => memory.name).join(', ') || (displayedAgentMemoryStores.length ? displayedAgentMemoryStores.map((memory) => memory.name).join(', ') : 'No memory attached'),
        action: 'Show memory',
      };
    }
    if (agentContractView === 'integrations') {
      return {
        label: 'Capabilities',
        detail: displayedMcpConnections.length ? displayedMcpConnections.map((connection) => `${connection.name}${connection.enabled ? ' on' : ' off'}`).join(', ') : 'No capabilities attached',
        action: displayedMcpConnections.length ? 'Show tools' : 'Add tools',
      };
    }
    if (agentContractView === 'outputs') {
      return {
        label: 'Outputs',
        detail: displayedSelectedAgentJobCard?.outputs.summary ?? (displayedAgentArtifacts.length ? `${displayedAgentArtifacts.length} saved` : statusLabels[displayedActivityStatus]),
        action: 'Open outputs',
      };
    }
    return {
      label: 'Helpers',
      detail: selectedNode.data.subAgentPolicy.enabled ? `${selectedNode.data.subAgentPolicy.strategy} · up to ${selectedNode.data.subAgentPolicy.maxSubAgents}` : 'Off',
      action: 'Toggle helpers',
    };
  }, [
    agentContractView,
    displayedActivityStatus,
    displayedAgentArtifacts.length,
    displayedAgentMemoryStores,
    displayedIncomingChannels,
    displayedMcpConnections,
    displayedOutgoingChannels,
    displayedSelectedAgentJobCard,
    selectedNode,
  ]);
  const openAgentContractView = useCallback((view: AgentContractView) => {
    setAgentContractView(view);
    if (!selectedNode) {
      return;
    }
    if (view === 'job') {
      setRightPanelTab('edit');
      return;
    }
    if (view === 'acts') {
      setAgentActivityTab('workflow');
      setRightPanelTab('inspect');
      return;
    }
    if (view === 'reads') {
      setAgentActivityTab('reads');
      setRightPanelTab('inspect');
      return;
    }
    if (view === 'writes') {
      setAgentActivityTab('writes');
      setRightPanelTab('inspect');
      return;
    }
    if (view === 'memory') {
      setAgentActivityTab('memory');
      setRightPanelTab('inspect');
      return;
    }
    if (view === 'integrations') {
      setAgentActivityTab('reads');
      setRightPanelTab('edit');
      return;
    }
    if (view === 'outputs') {
      openSelectedAgentOutputs();
      return;
    }
    toggleSelectedSubAgents();
  }, [openSelectedAgentOutputs, selectedNode, toggleSelectedSubAgents]);
  const openSelectedAgentContractView = useCallback(() => {
    openAgentContractView(agentContractView);
  }, [agentContractView, openAgentContractView]);
  const profileMcpRecommendations = useMemo<AgentMcpRecommendation[]>(() => {
    return profileMcpTargetAgent ? getAgentMcpRecommendations(draftWorkspace, profileMcpTargetAgent.id) : [];
  }, [draftWorkspace, profileMcpTargetAgent]);
  const selectedMcpRecommendations = useMemo<AgentMcpRecommendation[]>(() => {
    return selectedNodeId ? getAgentMcpRecommendations(draftWorkspace, selectedNodeId) : [];
  }, [draftWorkspace, selectedNodeId]);
  const primaryGuidedCanvasAction =
    displayedGuidedCanvasActions.find((action) => action.status === 'recommended')
    ?? displayedGuidedCanvasActions.find((action) => action.status === 'available')
    ?? displayedGuidedCanvasActions[0];
  const simpleTimeline = useMemo<SimpleWorkflowTimeline>(() => {
    return getSimpleWorkflowTimeline(draftWorkspace, latestRun);
  }, [draftWorkspace, latestRun]);
  const draftTimelineDirectory = useMemo(() => {
    return getWorkspaceTimelineDirectory(draftWorkspace, latestRun);
  }, [draftWorkspace, latestRun]);
  const displayedTimelineDirectory = hasUnsavedWorkspaceDraft
    ? draftTimelineDirectory
    : backendTimelineDirectory ?? draftTimelineDirectory;
  const displayedTimelineFocus = useMemo(() => {
    if (timelineFocusId === 'final-output') {
      return undefined;
    }
    return displayedTimelineDirectory.rows.find((row) => row.nodeId === timelineFocusId)
      ?? displayedTimelineDirectory.rows.find((row) => row.nodeId === selectedNodeId)
      ?? displayedTimelineDirectory.rows[0];
  }, [displayedTimelineDirectory.rows, selectedNodeId, timelineFocusId]);
  const timelineFocusValue = timelineFocusId === 'final-output'
    ? 'final-output'
    : displayedTimelineFocus?.nodeId ?? 'final-output';
  const isTimelineFinalFocused = timelineFocusValue === 'final-output';
  const importantRunEvents = useMemo(() => {
    return latestRun?.events
      .filter((event) => event.kind === 'system' || event.level === 'warning' || event.level === 'error')
      .slice()
      .reverse()
      .slice(0, 6) ?? [];
  }, [latestRun]);

  const saveSelectedAgent = useCallback(async () => {
    if (!selectedNode) {
      return;
    }

    const draft = buildDraftWorkspace();
    const savedAgent = savedWorkspace.nodes.find((node) => node.id === selectedNode.id);
    const graphChanged = JSON.stringify({
      ...draft,
      nodes: draft.nodes.map((node) => (node.id === selectedNode.id && savedAgent ? { ...node, data: savedAgent.data } : node)),
      updatedAt: savedWorkspace.updatedAt,
    }) !== JSON.stringify(savedWorkspace);

    if (graphChanged) {
      await saveWorkspaceGraph();
      return;
    }

    setIsSaving(true);
    try {
      const result = await api<AppliedAgentUpdate>(`/api/workspaces/local/agents/${selectedNode.id}`, {
        method: 'PATCH',
        body: JSON.stringify(selectedNode.data),
      });
      setWorkspace(result.workspace);
      setSavedWorkspace(result.workspace);
      setNodes(graphNodes(result.workspace));
      setEdges(graphEdges(result.workspace));
      setSelectedNodeId(result.nodeId);
      setBackendWorkspaceMap(getWorkspaceVisibilityMap(result.workspace));
      setBackendPlainWorkflowBrief(getPlainWorkflowBrief(result.workspace));
      setBackendGuidedCanvasActions(getGuidedCanvasActions(result.workspace));
      setBackendCanvasLens(getCanvasVisibilityLens(result.workspace));
      setBackendWorkflowMap(getWorkspaceWorkflowMap(result.workspace));
      setBackendAgentDirectory(getAgentWorkflowDirectory(result.workspace));
      setBackendTimelineDirectory(getWorkspaceTimelineDirectory(result.workspace));
      setBackendMemoryDirectory(getWorkspaceMemoryDirectory(result.workspace, memoryEntries));
      setMessage(result.message);
      await Promise.all([loadMcpStatuses(), loadIntegrationDirectory(), loadMemoryDirectory(), loadWorkspaceGuidance(), loadWorkbenchSummary()]);
    } finally {
      setIsSaving(false);
    }
  }, [
    buildDraftWorkspace,
    loadIntegrationDirectory,
    loadMcpStatuses,
    loadMemoryDirectory,
    loadWorkbenchSummary,
    loadWorkspaceGuidance,
    memoryEntries,
    saveWorkspaceGraph,
    savedWorkspace,
    selectedNode,
  ]);

  const toggleMemoryAccess = useCallback(async (storeId: string) => {
    if (!selectedNode) {
      return;
    }
    if (!hasUnsavedWorkspaceDraft) {
      try {
        const result = await api<AppliedMemoryStoreAccess>(`/api/workspaces/local/agents/${selectedNode.id}/memory/${storeId}/access`, {
          method: 'POST',
          body: JSON.stringify({ action: 'toggle' }),
        });
        setWorkspace(result.workspace);
        setSavedWorkspace(result.workspace);
        setNodes(graphNodes(result.workspace));
        setEdges(graphEdges(result.workspace));
        setSelectedNodeId(result.nodeId);
        setAgentActivityTab('memory');
        setMessage(result.message);
        await Promise.all([loadMemoryDirectory(), loadWorkspaceGuidance(), loadWorkbenchSummary()]);
        return;
      } catch {
        setMessage('Could not update memory access through the local API. Try saving the canvas, then attach memory again.');
        return;
      }
    }
    const next = selectedNode.data.memoryAccess.includes(storeId)
      ? selectedNode.data.memoryAccess.filter((id) => id !== storeId)
      : [...selectedNode.data.memoryAccess, storeId];
    updateSelected({ memoryAccess: next.length ? next : ['workspace-sqlite'] });
  }, [hasUnsavedWorkspaceDraft, loadMemoryDirectory, loadWorkbenchSummary, loadWorkspaceGuidance, selectedNode, updateSelected]);

  const toggleApprovedTool = useCallback((toolId: AgentData['approvedTools'][number]) => {
    if (!selectedNode) {
      return;
    }
    const current = selectedNode.data.approvedTools ?? ['memory.recall', 'output.note'];
    const next = current.includes(toolId)
      ? current.filter((id) => id !== toolId)
      : [...current, toolId];
    updateSelected({ approvedTools: next.length ? next : ['memory.recall'] });
  }, [selectedNode, updateSelected]);

  const updateMcpConnections = useCallback((connections: McpConnection[]) => {
    updateSelected({ mcpConnections: connections });
  }, [updateSelected]);

  const addMcpConnection = useCallback(async (templateId = 'project-files', agentId = selectedNodeId) => {
    const targetNode = nodes.find((node) => node.id === agentId);
    if (!targetNode) {
      setMessage('Choose an agent before adding a capability.');
      return;
    }
    if (!hasUnsavedWorkspaceDraft) {
      try {
        const result = await api<AppliedMcpConnectionTemplate>(`/api/workspaces/local/agents/${targetNode.id}/mcp-connections/${templateId}/attach`, {
          method: 'POST',
        });
        setWorkspace(result.workspace);
        setSavedWorkspace(result.workspace);
        setNodes(graphNodes(result.workspace));
        setEdges(graphEdges(result.workspace));
        setSelectedNodeId(result.nodeId);
        setRightPanelTab('edit');
        setAgentActivityTab('reads');
        setMessage(result.message);
        await Promise.all([loadMcpStatuses(), loadIntegrationDirectory(), loadWorkspaceGuidance(), loadWorkbenchSummary()]);
        return;
      } catch {
        setMessage('Could not attach that capability through the local API. Try saving the canvas, then add it again.');
        return;
      }
    }
    const template = mcpConnectionTemplates.find((item) => item.id === templateId) ?? mcpConnectionTemplates[0];
    const existing = targetNode.data.mcpConnections.find((connection) => connection.name === template.connection.name);
    if (existing) {
      setSelectedNodeId(targetNode.id);
      setRightPanelTab('edit');
      setAgentActivityTab('reads');
      setMessage(`${targetNode.data.label} already has ${existing.name}. Review or enable it in the inspector.`);
      return;
    }
    const connection = createMcpConnectionFromTemplate(templateId, `${targetNode.id}-mcp-${Date.now().toString(36)}`);
    setNodes((items) =>
      items.map((node) =>
        node.id === targetNode.id
          ? { ...node, data: { ...node.data, mcpConnections: [...node.data.mcpConnections, connection] } }
          : node,
      ),
    );
    setSelectedNodeId(targetNode.id);
    setRightPanelTab('edit');
    setAgentActivityTab('reads');
    setMessage(`Added ${connection.name} to ${targetNode.data.label}. Review it before enabling.`);
  }, [hasUnsavedWorkspaceDraft, loadIntegrationDirectory, loadMcpStatuses, loadWorkbenchSummary, loadWorkspaceGuidance, nodes, selectedNodeId]);

  const handleGuidedCanvasAction = useCallback(async (action: GuidedCanvasAction) => {
    await applyGuidedCanvasActionId(action.id);
  }, [applyGuidedCanvasActionId]);

  const applyCanvasGuideAction = useCallback(() => {
    if (canvasGuideActionId === 'inspect-sharing') {
      setRightPanelTab('inspect');
      setAgentActivityTab('reads');
      return;
    }
    if (canvasGuideActionId === 'inspect-memory') {
      setRightPanelTab('inspect');
      setAgentActivityTab('memory');
      return;
    }
    const action = canvasGuideActionId === 'next'
      ? primaryGuidedCanvasAction
      : displayedGuidedCanvasActions.find((item) => item.id === canvasGuideActionId);
    if (action) {
      void handleGuidedCanvasAction(action);
    }
  }, [canvasGuideActionId, displayedGuidedCanvasActions, handleGuidedCanvasAction, primaryGuidedCanvasAction]);

  const patchMcpConnection = useCallback(async (connectionId: string, patch: Partial<McpConnection>) => {
    if (!selectedNode) {
      return;
    }
    if (!hasUnsavedWorkspaceDraft) {
      try {
        const result = await api<AppliedMcpConnectionUpdate>(`/api/workspaces/local/agents/${selectedNode.id}/mcp-connections/${connectionId}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        });
        setWorkspace(result.workspace);
        setSavedWorkspace(result.workspace);
        setNodes(graphNodes(result.workspace));
        setEdges(graphEdges(result.workspace));
        setSelectedNodeId(result.nodeId);
        setRightPanelTab('edit');
        setAgentActivityTab('reads');
        setMessage(result.message);
        await Promise.all([loadMcpStatuses(), loadIntegrationDirectory(), loadWorkspaceGuidance(), loadWorkbenchSummary()]);
        return;
      } catch {
        setMessage('Could not update that capability through the local API. Try saving the canvas, then edit it again.');
        return;
      }
    }
    updateMcpConnections(
      selectedNode.data.mcpConnections.map((connection) =>
        connection.id === connectionId ? { ...connection, ...patch } : connection,
      ),
    );
  }, [hasUnsavedWorkspaceDraft, loadIntegrationDirectory, loadMcpStatuses, loadWorkbenchSummary, loadWorkspaceGuidance, selectedNode, updateMcpConnections]);

  const secondaryEditToolsOpen = showSecondaryEditTools || Boolean(selectedEdge);
  const visibleEditToolMode: EditToolMode = selectedEdge ? 'channel' : editToolMode;

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand__mark"><Workflow size={22} /></span>
          <div>
            <strong>AgentBuilder</strong>
            <span>Visual local agent workbench</span>
          </div>
        </div>
        <div className="topbar__metrics">
          <button
            type="button"
            className={workbenchSummary?.ready ? 'topbar__metric--ready' : 'topbar__metric--attention'}
            onClick={() => setAppPage(workbenchSummary?.ready ? 'builder' : 'profile')}
            title={workbenchSummary?.detail ?? `${nodes.length} agents · ${edges.length} handoffs`}
          >
            <CheckCircle2 size={16} /> {workbenchSummary?.ready ? 'Ready' : 'Setup needed'}
          </button>
        </div>
        <nav className="app-nav" aria-label="App pages">
          {([
            ['dashboard', LayoutDashboard, 'Dashboard'],
            ['builder', Workflow, 'Builder'],
            ['outputs', Sparkles, 'Outputs'],
            ['profile', UserRound, 'Profile'],
          ] as const).map(([page, Icon, label]) => (
            <button
              type="button"
              className={appPage === page ? 'is-active' : ''}
              onClick={() => setAppPage(page)}
              aria-pressed={appPage === page}
              key={page}
            >
              <Icon size={15} />
              {label}
            </button>
          ))}
        </nav>
        {appPage !== 'builder' ? (
          <button type="button" className="primary-button" onClick={startRun}>
            <Play size={16} /> Run workflow
          </button>
        ) : null}
      </header>

      {appPage === 'dashboard' ? (
        <section className="page-shell dashboard-page">
          <div className="page-hero">
            <div>
              <span>Local workflow library</span>
              <h1>{workspace.name}</h1>
              <p>{workspace.objective}</p>
            </div>
            <div className="page-hero__actions">
              <button type="button" className="quiet-button" onClick={saveWorkflowSnapshot}>
                <Save size={16} /> Save workflow
              </button>
              <button type="button" className="primary-button" onClick={() => setAppPage('builder')}>
                <Workflow size={16} /> Open builder
              </button>
            </div>
          </div>
          <div className="dashboard-grid">
            <section className="dashboard-panel dashboard-panel--wide continue-work-panel">
              <div className="section-label"><Workflow size={16} /> Continue Work</div>
              <div className="continue-work-grid" aria-label="Continue workflow from dashboard">
                <button type="button" onClick={() => setAppPage('builder')}>
                  <strong>Edit current canvas</strong>
                  <span>{nodes.length} agents · {edges.length} handoffs · goal {workspace.objective.trim() ? 'set' : 'needed'}</span>
                </button>
                <button type="button" onClick={() => latestRun ? selectRunForOutputs(latestRun.id) : setAppPage('outputs')}>
                  <strong>Review latest output</strong>
                  <span>{latestRun ? `${latestRun.status} · ${latestRun.artifacts.length} generated files · ${latestRun.memoryWrites.length} memory notes` : 'No run yet. Outputs will appear after the first run.'}</span>
                </button>
                <button type="button" onClick={saveWorkflowSnapshot}>
                  <strong>Save to workflow library</strong>
                  <span>{workflowSnapshots.length ? `${workflowSnapshots.length} saved locally` : 'Create the first reusable local workflow snapshot.'}</span>
                </button>
              </div>
              <div className="dashboard-library-picker" aria-label="Open local workflow or output">
                <label>
                  <span>Open saved workflow</span>
                  <select
                    value=""
                    onChange={(event) => {
                      if (event.target.value) {
                        void openWorkflowSnapshot(event.target.value);
                      }
                    }}
                  >
                    <option value="">Choose workflow...</option>
                    {workflowSnapshots.map((snapshot) => (
                      <option value={snapshot.id} key={snapshot.id}>
                        {snapshot.name} · {snapshot.nodeCount} agents · {snapshot.edgeCount} handoffs
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Open saved output</span>
                  <select
                    value=""
                    onChange={(event) => {
                      if (event.target.value) {
                        selectRunForOutputs(event.target.value);
                      }
                    }}
                  >
                    <option value="">Choose output...</option>
                    {runs.map((run) => (
                      <option value={run.id} key={run.id}>
                        {run.status} · {run.artifacts.length} generated files · {run.memoryWrites.length} memory notes
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </section>
            <section className="dashboard-panel dashboard-panel--wide">
              <div className="section-label"><GitBranch size={16} /> Current Workflow Map</div>
              <div className="dashboard-workflow-map">
                <div>
                  <small>{displayedWorkflowMap.goal.set ? 'Goal' : 'Goal needed'}</small>
                  <strong>{displayedWorkflowMap.goal.text}</strong>
                  <span>{displayedWorkflowMap.headline}</span>
                </div>
                <div className="dashboard-workflow-map__steps">
                  {displayedWorkflowMap.path.slice(0, 5).map((step) => (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedNodeId(step.nodeId);
                        setSelectedEdgeId(undefined);
                        setRightPanelTab('inspect');
                        setAgentActivityTab('reads');
                        setAppPage('builder');
                      }}
                      key={step.nodeId}
                    >
                      <b>{step.index}</b>
                      <span>
                        <strong>{step.label}</strong>
                        <small>{step.action}</small>
                      </span>
                    </button>
                  ))}
                  <button type="button" onClick={() => setAppPage('outputs')}>
                    <b>{displayedWorkflowMap.path.length + 1}</b>
                    <span>
                      <strong>{displayedWorkflowMap.finalOutput.label}</strong>
                      <small>{displayedWorkflowMap.finalOutput.summary}</small>
                    </span>
                  </button>
                </div>
              </div>
            </section>
            {workbenchSummary ? (
              <section className="dashboard-panel dashboard-panel--wide">
                <div className="section-label"><CheckCircle2 size={16} /> Workbench Summary</div>
                <div className="summary-hero">
                  <div>
                    <strong>{workbenchSummary.headline}</strong>
                    <span>{workbenchSummary.detail}</span>
                  </div>
                  <small>{workbenchSummary.counts.agents} agents · {workbenchSummary.counts.channels} handoffs · {workbenchSummary.counts.memoryStores} memory stores · {workbenchSummary.counts.mcpLinks} capabilities</small>
                </div>
                <div className="summary-card-grid">
                  {workbenchSummary.cards.map((card) => (
                    <button
                      type="button"
                      className={`summary-card summary-card--${card.status}`}
                      onClick={() => setAppPage(card.actionTarget)}
                      key={card.id}
                    >
                      <strong>{card.label}</strong>
                      <span>{card.detail}</span>
                      <small>{card.status === 'needs-attention' ? 'needs attention' : card.status}</small>
                    </button>
                  ))}
                </div>
              </section>
            ) : null}
            <section className="dashboard-panel dashboard-panel--wide">
              <div className="section-label"><Sparkles size={16} /> Start Here</div>
              <div className="guided-path">
                <button type="button" onClick={() => setAppPage('builder')}>
                  <b>1</b>
                  <span>
                    <strong>Describe the project goal</strong>
                    <small>Use the Builder project panel for the one overarching goal every agent should work toward.</small>
                  </span>
                </button>
                <button type="button" onClick={() => setAppPage('builder')}>
                  <b>2</b>
                  <span>
                    <strong>Choose or edit the workflow</strong>
                    <small>Pick a starter, move agents on the canvas, and connect them with visible handoffs.</small>
                  </span>
                </button>
                <button type="button" onClick={() => setAppPage('profile')}>
                  <b>3</b>
                  <span>
                    <strong>Add only needed accounts or capabilities</strong>
                    <small>Account keys and capability settings stay local. You can still run in preview mode without them.</small>
                  </span>
                </button>
                <button type="button" onClick={() => setAppPage('outputs')}>
                  <b>4</b>
                  <span>
                    <strong>Run and inspect the final canvas</strong>
                    <small>Generated files, memory notes, helper agents, code, and image canvases are persisted per run.</small>
                  </span>
                </button>
              </div>
            </section>
            <section className="dashboard-panel dashboard-panel--wide">
              <details className="dashboard-disclosure workflow-starter-catalog">
                <summary>
                  <span><Store size={16} /> Workflow Starters</span>
                  <small>{workflowTemplates.length} reusable patterns for research, building, review, memory, and capabilities.</small>
                </summary>
                <div className="implementation-grid">
                  {workflowTemplates.map((template) => {
                    const guide = workflowPipelineGuideById.get(template.id);
                    return (
                      <button type="button" onClick={() => {
                        void applyWorkflowPreset(template.id);
                        setAppPage('builder');
                      }} key={template.id}>
                        <b>{template.shortLabel}</b>
                        <strong>{template.label}</strong>
                        <span>{template.description}</span>
                        <small>{template.exampleGoal}</small>
                        {guide ? (
                          <>
                            <div className="pipeline-guide-label">Pipeline path</div>
                            <div className="pipeline-step-strip">
                              {guide.steps.map((step) => (
                                <em key={`${guide.id}-${step.index}-${step.agent}`}>
                                  <strong>{step.index}. {step.agent}</strong>
                                  <span>{step.provider}</span>
                                </em>
                              ))}
                            </div>
                            <small>{guide.finalCanvas}</small>
                          </>
                        ) : null}
                        <div className="recipe-row">
                          {template.integrations.map((integration) => (
                            <em key={`${template.id}-${integration.agent}-${integration.templateId}`}>
                              {integration.agent}: {mcpConnectionTemplates.find((item) => item.id === integration.templateId)?.name ?? integration.templateId}
                            </em>
                          ))}
                        </div>
                        <small>{template.memoryPlan}</small>
                        <div className="recipe-row recipe-row--surfaces">
                          {template.outputSurfaces.map((surface) => (
                            <em key={`${template.id}-${surface}`}>{surface}</em>
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </details>
            </section>
            <section className="dashboard-panel dashboard-panel--wide">
              <div className="section-label"><LayoutDashboard size={16} /> Saved Workflows</div>
              <div className="workflow-library-list">
                {workflowSnapshots.length ? workflowSnapshots.slice(0, 8).map((snapshot) => (
                  <button type="button" onClick={() => openWorkflowSnapshot(snapshot.id)} key={snapshot.id}>
                    <strong>{snapshot.name}</strong>
                    <span>{snapshot.objective}</span>
                    <small>{snapshot.nodeCount} agents · {snapshot.edgeCount} handoffs · {snapshot.memoryStoreCount} memory stores · {snapshot.mcpConnectionCount} capabilities</small>
                  </button>
                )) : (
                  <div>
                    <strong>No saved workflows yet</strong>
                    <span>Save the current builder canvas here so you can reopen it later from local storage.</span>
                  </div>
                )}
              </div>
            </section>
            <section className="dashboard-panel">
              <div className="section-label"><CircleDashed size={16} /> Recent Runs</div>
              <div className="compact-list">
                {runs.length ? runs.slice(0, 6).map((run) => (
                  <button type="button" onClick={() => selectRunForOutputs(run.id)} key={run.id}>
                    <strong>{run.status} · {runModeLabels[run.executionMode]}</strong>
                    <span>{run.goal}</span>
                    <small>{run.artifacts.length} generated files · {run.memoryWrites.length} memory notes</small>
                  </button>
                )) : (
                  <div>
                    <strong>No runs yet</strong>
                    <span>Run a workflow to create local outputs and memory entries.</span>
                  </div>
                )}
              </div>
            </section>
            <section className="dashboard-panel">
              <div className="section-label"><Database size={16} /> Local Storage</div>
              <div className="storage-stats">
                <div><strong>{workspace.memoryStores.length}</strong><span>memory stores</span></div>
                <div><strong>{memoryEntries.length}</strong><span>saved writes</span></div>
                <div><strong>{latestRun?.artifacts.length ?? 0}</strong><span>generated files</span></div>
              </div>
              <details className="local-data-locations">
                <summary>
                  <strong>Local data locations</strong>
                  <span>{displayedStorageDirectory.summary}</span>
                </summary>
                <div className="local-data-location-list" aria-label="Local data storage locations">
                  {displayedStorageDirectory.rows.map((row) => (
                    <button
                      type="button"
                      onClick={() => {
                        if (row.id === 'run-artifacts') {
                          setAppPage('outputs');
                          return;
                        }
                        if (row.id === 'memory-entries') {
                          setSelectedNodeId(nodes[0]?.id);
                          setAgentActivityTab('memory');
                          setRightPanelTab('inspect');
                          setAppPage('builder');
                        }
                      }}
                      key={row.id}
                    >
                      <strong>{row.label}</strong>
                      <span>{row.location}</span>
                      <small>{row.contains}</small>
                    </button>
                  ))}
                </div>
              </details>
            </section>
          </div>
        </section>
      ) : null}

      {appPage === 'outputs' ? (
        <section className="page-shell outputs-page">
          <div className="page-hero">
            <div>
              <span>Final task canvas</span>
              <h1>{outputBundle ? outputBundle.finalNode.label : latestRun ? `${latestRun.status} run` : 'No output yet'}</h1>
              <p>{outputBundle?.summary ?? latestRun?.goal ?? 'Build or open a workflow, run it, then inspect the completed agent outputs here.'}</p>
            </div>
            <button type="button" className="primary-button" onClick={startRun}>
              <Play size={16} /> Run again
            </button>
          </div>
          <div className="output-workbench">
            <section className="output-preview output-result-panel">
              <div className="section-label"><Sparkles size={16} /> Final Result</div>
              <div className="output-run-strip">
                <div>
                  <strong>{latestRun?.status ?? 'Not run yet'}</strong>
                  <span>{latestRun?.goal ?? workspace.objective}</span>
                </div>
                <details className="output-run-history">
                  <summary>
                    <strong>Run history and stats</strong>
                    <small>{finalArtifacts.length} generated files · {(outputBundle?.memoryWrites ?? latestRun?.memoryWrites ?? []).length} memory notes · {latestRun?.errors.length ?? 0} errors</small>
                  </summary>
                  <select
                    id="run-history"
                    value={latestRun?.id ?? ''}
                    onChange={(event) => selectRunForOutputs(event.target.value)}
                    disabled={!runs.length}
                  >
                    {runs.length ? runs.map((run) => (
                      <option value={run.id} key={run.id}>
                        {run.status} · {runModeLabels[run.executionMode]} · {new Date(run.startedAt).toLocaleString()}
                      </option>
                    )) : (
                      <option value="">No runs yet</option>
                    )}
                  </select>
                </details>
              </div>
              {latestRun ? (
                <div className="run-truth-panel" aria-label="Real versus preview agent run summary">
                  <div>
                    <strong>What actually ran</strong>
                    <span>
                      {latestRun.executionMode === 'real'
                        ? fallbackAgentCount
                          ? `${fallbackAgentCount} agent${fallbackAgentCount === 1 ? '' : 's'} used preview fallback because a key or provider was missing.`
                          : 'All agents with outputs used configured real providers.'
                        : 'This was a preview run. No model/provider credentials were required.'}
                    </span>
                  </div>
                  <div className="run-truth-grid">
                    {runRealityRows.map((row) => (
                      <button
                        type="button"
                        className={row.mode === 'Real model' ? 'is-real' : row.mode === 'Preview fallback' ? 'is-fallback' : ''}
                        onClick={() => {
                          setSelectedNodeId(row.nodeId);
                          setAgentActivityTab(row.outputs ? 'outputs' : row.memoryWriteCount ? 'memory' : 'workflow');
                          setRightPanelTab('inspect');
                          setAppPage('builder');
                        }}
                        key={row.nodeId}
                      >
                        <strong>{row.label}</strong>
                        <span>{row.mode}</span>
                        <small>{row.provider}</small>
                        <em>{row.outputs} files · {row.memoryWriteCount} notes</em>
                        {row.limitations.length ? <em>{row.limitations[0]}</em> : null}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              {finalArtifacts.length ? (
                <>
                  <div className="artifact-picker artifact-picker--compact">
                    {finalArtifacts.slice(0, 6).map((artifact) => (
                      <button
                        type="button"
                        className={finalArtifact?.id === artifact.id ? 'is-selected' : ''}
                        onClick={() => loadArtifactContent(artifact)}
                        key={artifact.id}
                      >
                        <strong>{artifact.name}</strong>
                        <span>{artifact.kind} · {artifact.summary}</span>
                      </button>
                    ))}
                  </div>
                  <div className="final-artifact final-artifact--large">
                    <strong>{finalArtifact?.name ?? 'Select an output'}</strong>
                    {currentArtifactContent?.dataUrl ? (
                      <img src={currentArtifactContent.dataUrl} alt={currentArtifactContent.artifact.name} />
                    ) : currentArtifactContent?.content ? (
                      <pre>{currentArtifactContent.content}</pre>
                    ) : finalArtifact ? (
                      <>
                        <p>{finalArtifact.summary}</p>
                        <button type="button" className="quiet-button" onClick={() => loadArtifactContent(finalArtifact)}>
                          Open this output
                        </button>
                      </>
                    ) : null}
                  </div>
                </>
              ) : (
                <div className="empty-output">
                  <strong>No generated output yet</strong>
                  <span>Run the workflow and the final node will collect model outputs, code interpreter results, image canvases, and memory summaries here.</span>
                </div>
              )}
            </section>
            <section className="output-canvas">
              <div className="section-label"><Workflow size={16} /> Completed Workflow</div>
              <div className="output-agent-lane">
                {outputBundle?.stages.length ? outputBundle.stages.map((stage, index) => (
                  <button
                    type="button"
                    className={`output-agent-card output-agent-card--${stage.status} ${selectedNodeId === stage.nodeId ? 'is-selected' : ''}`}
                    onClick={() => {
                      setSelectedNodeId(stage.nodeId);
                      setAgentActivityTab(stage.artifactIds.length ? 'outputs' : stage.memoryWriteIds.length ? 'memory' : 'workflow');
                      setRightPanelTab('inspect');
                      setAppPage('builder');
                    }}
                    key={stage.nodeId}
                  >
                    <span>{index + 1}</span>
                    <strong>{stage.label}</strong>
                    <small>{stage.status} · {stage.artifactIds.length} files · {stage.memoryWriteIds.length} notes · {stage.spawnedSubAgents.length ? `${stage.spawnedSubAgents.length} helpers planned` : stage.canSpawnSubAgents ? 'helpers allowed' : 'single agent'}</small>
                  </button>
                )) : latestRun ? simpleTimeline.stages.map((stage) => (
                  <button
                    type="button"
                    className={`output-agent-card output-agent-card--${stage.status} ${selectedNodeId === stage.nodeId ? 'is-selected' : ''}`}
                    onClick={() => {
                      setSelectedNodeId(stage.nodeId);
                      setAgentActivityTab(stage.artifactCount ? 'outputs' : stage.memoryWriteCount ? 'memory' : 'workflow');
                      setRightPanelTab('inspect');
                      setAppPage('builder');
                    }}
                    key={stage.nodeId}
                  >
                    <span>{stage.index}</span>
                    <strong>{stage.label}</strong>
                    <small>{stage.status} · {stage.artifactCount} files · {stage.memoryWriteCount} notes</small>
                  </button>
                )) : nodes.map((node, index) => (
                  <div className="output-agent-card" key={node.id}>
                    <span>{index + 1}</span>
                    <strong>{node.data.label}</strong>
                    <small>waiting for first run</small>
                  </div>
                ))}
                <div className="output-agent-card output-agent-card--final">
                  <span>✓</span>
                  <strong>Final Output</strong>
                  <small>{outputBundle ? `${outputBundle.finalNode.surfaces.join(', ')} outputs` : `${finalArtifacts.length} generated files ready for review`}</small>
                </div>
              </div>
              {outputBundle ? (
                <div className="final-canvas-summary" aria-label="Final output canvas summary">
                  <div>
                    <strong>{outputBundle.finalCanvas.headline}</strong>
                    <span>{outputBundle.finalCanvas.detail}</span>
                  </div>
                  <div className="final-canvas-card-grid">
                    {outputBundle.finalCanvas.cards.map((card) => {
                      const firstArtifact = card.artifactIds
                        .map((artifactId) => outputBundle.artifacts.find((artifact) => artifact.id === artifactId))
                        .find((artifact): artifact is RunArtifact => Boolean(artifact));
                      return (
                        <button
                          type="button"
                          className={`final-canvas-card final-canvas-card--${card.status}`}
                          onClick={() => {
                            if (firstArtifact) {
                              void loadArtifactContent(firstArtifact);
                              return;
                            }
                            if (card.memoryWriteIds.length) {
                              setAppPage('outputs');
                            }
                          }}
                          key={card.id}
                        >
                          <strong>{card.label}</strong>
                          <span>{card.detail}</span>
                          <small>{card.kind} · {card.status}</small>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </section>
            <section className="output-preview">
              <div className="section-label"><Database size={16} /> Memory Written</div>
              <div className="compact-list">
                <div className="memory-explainer">
                  <strong>How memory is used next time</strong>
                  <span>These are project memory notes. Later agents with access to the same store receive recent summaries as recall context.</span>
                </div>
                {(outputBundle?.memoryWrites ?? latestRun?.memoryWrites)?.length ? (outputBundle?.memoryWrites ?? latestRun?.memoryWrites ?? []).slice().reverse().slice(0, 8).map((write) => (
                  <div key={write.id}>
                    <strong>{nodes.find((node) => node.id === write.nodeId)?.data.label ?? write.nodeId}</strong>
                    <span>{write.summary}</span>
                    <small>Stored in {workspaceMemoryStoreLabels.get(write.storeId) ?? write.storeId}</small>
                  </div>
                )) : (
                  <div>
                    <strong>No memory notes yet</strong>
                    <span>Each run can store compact local memory for later workflows.</span>
                  </div>
                )}
              </div>
            </section>
            <section className="output-preview output-tools-panel">
              <details open>
                <summary>
                  <span><ShieldCheck size={16} /> Create more outputs</span>
                  <small>Code interpreter, image canvas, and run folder policy</small>
                </summary>
              {outputBundle ? (
                <div className="surface-list">
                  {outputBundle.sandbox.surfaces.map((surface) => (
                    <div className={`surface-row ${surface.ready ? 'is-ready' : ''}`} key={surface.kind}>
                      <strong>{surface.label}</strong>
                      <span>{surface.detail}</span>
                      <small>{surface.ready ? 'ready' : 'not used yet'}</small>
                    </div>
                  ))}
                  <div className="surface-policy">
                    <strong>Run folder</strong>
                    <code>{outputBundle.sandbox.root}</code>
                    {outputBundle.sandbox.policies.slice(0, 3).map((policy) => (
                      <span key={policy}>{policy}</span>
                    ))}
                  </div>
                  <div className="sandbox-runner">
                    <strong>Code interpreter</strong>
                    <span>Runs a constrained JavaScript snippet against the output bundle and writes generated files back to this run.</span>
                    <textarea value={codeSandboxCode} onChange={(event) => setCodeSandboxCode(event.target.value)} />
                    <button type="button" className="quiet-button" onClick={runCodeSandbox} disabled={isRunningSandbox}>
                      {isRunningSandbox ? <RotateCw size={15} /> : <Play size={15} />}
                      {isRunningSandbox ? 'Running sandbox' : 'Run sandbox'}
                    </button>
                  </div>
                  <div className="sandbox-runner">
                    <strong>Image canvas</strong>
                    <span>Creates a previewable local SVG image for the final output canvas.</span>
                    <textarea value={imageCanvasPrompt} onChange={(event) => setImageCanvasPrompt(event.target.value)} />
                    <button type="button" className="quiet-button" onClick={createImageCanvasArtifact} disabled={isCreatingImageCanvas}>
                      {isCreatingImageCanvas ? <RotateCw size={15} /> : <Sparkles size={15} />}
                      {isCreatingImageCanvas ? 'Creating image' : 'Create image canvas'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="empty-output">
                  <strong>Sandbox pending</strong>
                  <span>Run a workflow to create the per-run output bundle and sandbox policy surface.</span>
                </div>
              )}
              </details>
            </section>
          </div>
        </section>
      ) : null}

      {appPage === 'profile' ? (
        <section className="page-shell profile-page">
          <div className="page-hero">
            <div>
              <span>Profile and capabilities</span>
              <h1>Accounts, local models, agent capabilities</h1>
              <p>Non-secret workflow data stays local. Account keys are saved to `.env`; local Qwen runs on this GPU machine when available.</p>
            </div>
            <div className="profile-setup-picker" aria-label="Profile setup area">
              <label>
                <span>Show setup</span>
                <select value={profileSetupView} onChange={(event) => setProfileSetupView(event.target.value as ProfileSetupView)}>
                  <option value="run">How runs start</option>
                  <option value="accounts">Account keys</option>
                  <option value="capabilities">Agent capabilities</option>
                  <option value="all">Everything</option>
                </select>
              </label>
              <button type="button" className="primary-button" onClick={() => setAppPage('builder')}>
                <Workflow size={16} /> Back to builder
              </button>
            </div>
          </div>
          <div className="profile-grid">
            {profileSetupView === 'accounts' || profileSetupView === 'all' ? (
            <>
            <section className="dashboard-panel">
              <div className="section-label"><KeyRound size={16} /> Connected Accounts</div>
              <div className="profile-key-list">
                {workspace.providers.filter((provider) => provider.requiresApiKey && provider.envKey).map((provider) => (
                  <div className="secret-editor" key={provider.id}>
                    <div>
                      <strong>{provider.name}</strong>
                      <span>{secretStatus?.keys.find((item) => item.key === provider.envKey)?.configured ? 'Configured locally' : 'Not configured yet'}</span>
                      <details>
                        <summary>Technical name</summary>
                        <code>{provider.envKey}</code>
                      </details>
                    </div>
                    <input
                      type="password"
                      value={secretDrafts[provider.envKey ?? ''] ?? ''}
                      onChange={(event) => setSecretDrafts((drafts) => ({ ...drafts, [provider.envKey ?? '']: event.target.value }))}
                      placeholder="Paste API key"
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      className="quiet-button"
                      disabled={!secretDrafts[provider.envKey ?? '']?.trim()}
                      onClick={() => saveProviderSecret(provider.envKey ?? '')}
                    >
                      Save key
                    </button>
                  </div>
                ))}
              </div>
            </section>
            <section className="dashboard-panel">
              <div className="section-label"><Network size={16} /> Capability Settings</div>
              <div className="profile-key-list">
                {integrationSecretRows.length ? integrationSecretRows.map((row) => (
                  <div className="secret-editor" key={row.key}>
                    <div>
                      <strong>{row.label}</strong>
                      <span>{secretStatus?.keys.find((item) => item.key === row.key)?.configured ? 'Configured locally' : 'Not configured yet'} · {row.detail}</span>
                      <details>
                        <summary>Technical name</summary>
                        <code>{row.key}</code>
                      </details>
                    </div>
                    <input
                      type="password"
                      value={secretDrafts[row.key] ?? ''}
                      onChange={(event) => setSecretDrafts((drafts) => ({ ...drafts, [row.key]: event.target.value }))}
                      placeholder="Save local setting"
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      className="quiet-button"
                      disabled={!secretDrafts[row.key]?.trim()}
                      onClick={() => saveProviderSecret(row.key)}
                    >
                      Save setting
                    </button>
                  </div>
                )) : (
                  <div className="empty-output">
                    <strong>No capability settings needed</strong>
                    <span>Capability templates that need local credentials will appear here.</span>
                  </div>
                )}
              </div>
            </section>
            </>
            ) : null}
            {profileSetupView === 'capabilities' || profileSetupView === 'all' ? (
            <section className="dashboard-panel dashboard-panel--wide">
              <div className="section-label"><Store size={16} /> Agent Capabilities</div>
              <div className="mcp-target-picker">
                <label>
                  Give tools to
                  <select value={profileMcpTargetAgent?.id ?? ''} onChange={(event) => setProfileMcpTargetAgentId(event.target.value)}>
                    {nodes.map((node) => (
                      <option value={node.id} key={node.id}>{node.data.label}</option>
                    ))}
                  </select>
                </label>
                <span>
                  {profileMcpTargetAgent
                    ? `${profileMcpTargetAgent.data.mcpConnections.length} configured · ${profileMcpTargetAgent.data.mcpConnections.filter((connection) => connection.enabled).length} enabled`
                    : 'Add an agent in the Builder first.'}
                </span>
              </div>
              <div className="mcp-recommendation-strip" aria-label="Recommended capabilities for selected agent">
                <div>
                  <strong>Recommended for {profileMcpTargetAgent?.data.label ?? 'selected agent'}</strong>
                  <span>Start with these, then browse more only when the agent needs another tool.</span>
                </div>
                <div className="mcp-recommendation-list">
                  {profileMcpRecommendations.slice(0, 3).map((recommendation) => (
                    <button
                      type="button"
                      className={`mcp-recommendation mcp-recommendation--${recommendation.status}`}
                      onClick={() => {
                        void addMcpConnection(recommendation.templateId, profileMcpTargetAgent?.id);
                        setAppPage('builder');
                      }}
                      disabled={!profileMcpTargetAgent || recommendation.status === 'attached'}
                      key={recommendation.templateId}
                    >
                      <strong>{recommendation.name}</strong>
                      <span>{recommendation.reason}</span>
                      <small>
                        {recommendation.status === 'needs-secret'
                          ? `Needs ${recommendation.requiredEnvKeys.join(', ')}`
                          : recommendation.status}
                      </small>
                    </button>
                  ))}
                </div>
              </div>
              <details className="mcp-store-catalog">
                <summary>
                  <strong>More capabilities</strong>
                  <span>{mcpConnectionTemplates.length} templates for files, browser, GitHub, databases, and local tools.</span>
                </summary>
                <div className="mcp-store-grid">
                  {mcpConnectionTemplates.map((template) => (
                    <button type="button" onClick={() => {
                      void addMcpConnection(template.id, profileMcpTargetAgent?.id);
                      setAppPage('builder');
                    }} disabled={!profileMcpTargetAgent} key={template.id}>
                      <strong>{template.name}</strong>
                      <span>{template.summary}</span>
                      <small>{integrationCardStatus(template)}</small>
                    </button>
                  ))}
                </div>
              </details>
            </section>
            ) : null}
            {profileSetupView === 'run' || profileSetupView === 'all' ? (
            <section className="dashboard-panel">
              <div className="section-label"><Cpu size={16} /> How Runs Start</div>
              <div className="runtime-simple">
                <strong>{workbenchSetupGuide?.headline ?? localEngineLabel}</strong>
                <span>{workbenchSetupGuide?.detail ?? 'Preview works everywhere. Use local Qwen when this machine has GPU support.'}</span>
                <div className="run-setup-readiness" aria-label="Run mode readiness">
                  <span className="is-ready">
                    <strong>Preview</strong>
                    <small>Ready now</small>
                  </span>
                  <span className={vllmReady ? 'is-ready' : 'needs-setup'}>
                    <strong>Local Qwen</strong>
                    <small>{vllmReady ? 'GPU ready' : 'Needs GPU'}</small>
                  </span>
                  <span className={configuredApiKeyCount ? 'is-ready' : 'needs-setup'}>
                    <strong>Accounts</strong>
                    <small>{configuredApiKeyCount ? `${configuredApiKeyCount} saved` : 'Optional'}</small>
                  </span>
                </div>
                <label className="setup-option-list" aria-label="Execution choices">
                  <span>Choose how to run</span>
                  <select
                    value={recommendedSetupOption?.id ?? 'preview'}
                    onChange={(event) => {
                      const option = workbenchSetupGuide?.options.find((item) => item.id === event.target.value);
                      if (option?.id === 'preview') {
                        setAppPage('builder');
                        return;
                      }
                      if (option?.id === 'local-qwen' && option.status === 'available') {
                        void enableLocalVllmRuntime();
                        return;
                      }
                      setAppPage('profile');
                    }}
                  >
                    {(workbenchSetupGuide?.options ?? []).map((option) => (
                      <option value={option.id} key={option.id}>
                        {option.label} · {option.primary ? 'recommended' : option.status}
                      </option>
                    ))}
                  </select>
                  <small>{recommendedSetupOption?.detail ?? 'Preview mode works without a GPU or API key.'}</small>
                </label>
                {recommendedSetupOption ? (
                  <button
                    type="button"
                    className="setup-option-action"
                    onClick={() => {
                      if (recommendedSetupOption.id === 'preview') {
                        setAppPage('builder');
                        return;
                      }
                      if (recommendedSetupOption.id === 'local-qwen' && recommendedSetupOption.status === 'available') {
                        void enableLocalVllmRuntime();
                        return;
                      }
                      setAppPage('profile');
                    }}
                    disabled={recommendedSetupOption.id === 'local-qwen' && recommendedSetupOption.status === 'ready'}
                  >
                    {recommendedSetupOption.actionLabel}
                  </button>
                ) : null}
                <div className="local-model-summary" aria-label="Local model summary">
                  <span>
                    <strong>Local Qwen model</strong>
                    <small>{runtimeConfig?.vllmModel ?? 'Qwen/Qwen2.5-7B-Instruct'} on this machine when available.</small>
                  </span>
                  <button type="button" className="quiet-button" onClick={enableLocalVllmRuntime} disabled={!runtimeConfig || !vllmReady || runtimeConfig.requestedExecutionMode === 'real'}>
                    {runtimeConfig?.requestedExecutionMode === 'real' ? 'Enabled' : 'Use local Qwen'}
                  </button>
                </div>
                <details className="model-choice-strip" aria-label="Model choices">
                  <summary className="model-choice-strip__head">
                    <span>
                      <strong>Model choices</strong>
                      <small>Optional: inspect Qwen, API, and router-backed model choices.</small>
                    </span>
                  </summary>
                  <div className="model-choice-grid">
                    {primaryModelCatalogOptions.map((option) => (
                      <details className={`model-choice model-choice--${option.setup}`} key={option.id}>
                        <summary>
                          <span>
                            <strong>{option.label}</strong>
                            <small>{option.bestFor.slice(0, 2).join(' · ')}</small>
                          </span>
                          <b>{option.badge}</b>
                        </summary>
                        <p>{option.detail}</p>
                        <div>
                          <span>{option.providerName}</span>
                          <code>{option.modelName}</code>
                        </div>
                        {option.limitations.length ? (
                          <small>{option.limitations.join(' ')}</small>
                        ) : null}
                      </details>
                    ))}
                  </div>
                </details>
                <details className="remote-access-help">
                  <summary>
                    <strong>Remote browser access</strong>
                    <span>Use this only when the workbench is running on a rented GPU machine.</span>
                  </summary>
                  <div>
                    <span>{setupStatus?.access.note ?? 'Keep the tunnel open on your own computer, then open the local browser URL.'}</span>
                    <code>{setupStatus?.access.remoteTunnelCommand}</code>
                  </div>
                </details>
              </div>
            </section>
            ) : null}
          </div>
        </section>
      ) : null}

      {appPage === 'builder' ? (
      <section className={`workspace ${isCanvasFocusMode ? 'workspace--canvas-focus' : ''}`}>
        <aside className="left-panel">
	          <section className="panel-block project-block builder-project-rail">
	            <div className="section-label section-label--between">
	              <span><Target size={16} /> Builder</span>
		              <button
		                type="button"
		                className="section-label__action"
		                onClick={() => setAppPage('profile')}
		              >
		                Profile
		              </button>
	            </div>
            {(
              <>
                <div className="workflow-runthrough" aria-label="How this workflow runs">
                  <div>
                    <strong>How this workflow runs</strong>
                    <span>One project goal moves through agents, handoffs, memory, and final outputs.</span>
                  </div>
                  <button type="button" onClick={() => setIsGoalComposerOpen(true)}>
                    <b>1</b>
                    <span>
                      <strong>Set goal</strong>
                      <small>Describe the final result.</small>
                    </span>
                  </button>
                  <button type="button" onClick={() => {
                    setWorkflowDetailView('agents');
                    setSelectedNodeId(nodes[0]?.id);
                  }}>
                    <b>2</b>
                    <span>
                      <strong>Check agents</strong>
                      <small>See what each agent gets, sends, remembers, and outputs.</small>
                    </span>
                  </button>
                  <button type="button" onClick={startRun}>
                    <b>3</b>
                    <span>
                      <strong>Run workflow</strong>
                      <small>Real models run when configured; missing providers fall back to preview.</small>
                    </span>
                  </button>
                  <button type="button" onClick={() => setAppPage('outputs')}>
                    <b>4</b>
                    <span>
                      <strong>Open outputs</strong>
                      <small>Review generated files, memory notes, code, and canvas results.</small>
                    </span>
                  </button>
                </div>
                <details
                  className={`guided-goal-card project-goal-composer ${isGoalComposerOpen ? 'is-open' : 'is-compact'}`}
                  open={isGoalComposerOpen}
                  onToggle={(event) => setIsGoalComposerOpen(event.currentTarget.open)}
                  aria-label="Project goal composer"
                >
                  <summary>
                    <span className="project-goal-composer__copy">
                      <small>Project goal</small>
                      <strong>{workspace.objective.trim() || 'What should this workflow accomplish?'}</strong>
                    </span>
                    <b>{isGoalComposerOpen ? 'Close' : 'Edit'}</b>
                  </summary>
                  <textarea
                    value={workspace.objective}
                    onChange={(event) => updateWorkspaceDraft({ objective: event.target.value })}
                    placeholder="Describe the final outcome. Planner, Builder, Reviewer, helper agents, memory, and capabilities all work from this."
                  />
                  <div className="project-goal-composer__meta" aria-label="Project workflow status">
                    <small>
                      {nodes.length} agents · {edges.length} handoffs · {workspace.memoryStores.length} memory stores · {latestRun ? `${latestRun.status} output` : 'no run yet'}
                    </small>
                    <small>
                      Local storage: SQLite memory notes and workspace records · generated files in data/artifacts
                    </small>
                  </div>
                  <div className="project-goal-composer__actions">
                    <button type="button" className="quiet-button" onClick={saveWorkspaceObjective} disabled={isSaving}>
                      {isSaving ? <RotateCw size={16} /> : <Save size={16} />} {hasUnsavedWorkspaceDraft ? 'Save goal' : 'Saved'}
                    </button>
                    <button type="button" className="primary-button" onClick={startRun}>
                      <Play size={16} /> Run workflow
                    </button>
                  </div>
                </details>
                <details className="starter-choice-card" aria-label="Workflow starter selector">
                  <summary className="starter-choice-card__head">
                    <span>
                      <strong>Workflow starter</strong>
                      <small>{selectedWorkflowGuide ? `${selectedWorkflowGuide.steps.map((step) => step.agent).join(' -> ')} -> Final Output` : selectedWorkflowTemplate.shortLabel}</small>
                    </span>
                    <b>Change</b>
                  </summary>
                  <label>
                    Pattern
                    <select
                      value={selectedWorkflowPresetId}
                      onChange={(event) => {
                        const preset = event.target.value as WorkflowPresetId;
                        setSelectedWorkflowPresetId(preset);
                        void applyWorkflowPreset(preset);
                      }}
                    >
                      {workflowTemplates.map((template) => (
                        <option value={template.id} key={template.id}>
                          {template.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="starter-choice-card__summary" aria-label="Selected workflow starter summary">
                    <span>{selectedWorkflowGuide ? `${selectedWorkflowGuide.steps.map((step) => step.agent).join(' -> ')} -> Final Output` : selectedWorkflowTemplate.description}</span>
                    <small>{selectedWorkflowTemplate.integrations.length} capabilities · {selectedWorkflowTemplate.outputSurfaces.join(', ')} outputs · {selectedWorkflowTemplate.memoryPlan}</small>
                  </div>
                </details>
	                <div className="builder-next-action-strip" aria-label="Next workflow step">
	                  <span>
	                    <small>{workflowGuide?.readyToRun ? 'Ready' : 'Next'}</small>
	                    <strong>{workflowGuide?.readyToRun ? 'Run the workflow' : guidedNextStep?.label ?? primaryGuidedCanvasAction?.label ?? 'Shape the canvas'}</strong>
	                  </span>
	                  <button
	                    type="button"
	                    className="quiet-button"
	                    onClick={() => {
	                      if (workflowGuide?.readyToRun || !guidedNextStep) {
	                        void startRun();
	                        return;
	                      }
	                      handleWorkflowGuideAction(guidedNextStep);
	                    }}
	                  >
	                    {workflowGuide?.readyToRun || !guidedNextStep ? <Play size={15} /> : <Plus size={15} />}
	                    {workflowGuide?.readyToRun || !guidedNextStep ? 'Run' : guidedNextStep.actionLabel ?? 'Next'}
	                  </button>
	                </div>
	                <details className="guided-left-more workflow-directory-panel" aria-label="Workflow details">
		                  <summary className="workflow-directory-panel__head">
		                    <strong>More</strong>
		                    <span>{nodes.length} agents · {edges.length} handoffs · memory and outputs.</span>
		                  </summary>
	                  <div className="workflow-directory-picker" aria-label="Workflow details view picker">
	                    <label>
	                      <span>Show</span>
	                      <select value={workflowDetailView} onChange={(event) => setWorkflowDetailView(event.target.value as WorkflowDetailView)}>
	                        <option value="agents">Agents · {displayedAgentDirectory.counts.agents}</option>
	                        <option value="timeline">Timeline · {displayedTimelineDirectory.counts.artifacts} files</option>
	                        <option value="workflow">Run-through · {displayedWorkflowMap.path.length}</option>
	                        <option value="memory">Memory · {displayedMemoryDirectory.counts.stores}</option>
                        <option value="integrations">Capabilities · {displayedIntegrationDirectory.counts.enabled}</option>
	                        <option value="storage">Storage · {displayedStorageDirectory.counts.artifacts} files</option>
	                        <option value="canvas">Guide · {displayedGuidedCanvasActions.length}</option>
	                      </select>
	                    </label>
	                  </div>
                  <div className="workflow-directory-surface">
                {workflowDetailView === 'agents' ? (
                <section className="workflow-directory-view workflow-directory-view--agents">
                  <div className="workflow-directory-view__head">
                    <strong>Agent directory</strong>
                    <span>{displayedAgentDirectory.counts.agents} agents · {displayedAgentDirectory.counts.withMemory} with memory</span>
                  </div>
                  <div className="agent-directory-select" aria-label="Agent workflow directory">
                    <label>
                      <span>Inspect agent</span>
                      <select
                        value={selectedAgentDirectoryRow?.nodeId ?? ''}
                        onChange={(event) => {
                          setSelectedNodeId(event.target.value);
                          setSelectedEdgeId(undefined);
                          setAgentActivityTab('workflow');
                          setRightPanelTab('inspect');
                        }}
                      >
                        {displayedAgentDirectory.rows.map((row) => (
                          <option value={row.nodeId} key={row.nodeId}>
                            {row.index}. {row.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="agent-directory-summary" aria-label="Selected agent workflow summary">
                      <b>{selectedAgentDirectoryRow?.index ?? 0}</b>
                      <span>
                        <strong>{selectedAgentDirectoryRow?.label ?? 'No agent selected'}</strong>
                        <small>{selectedAgentDirectoryRow?.act ?? displayedAgentDirectory.summary}</small>
                      </span>
                    </div>
                    {selectedAgentDirectoryRow ? (
                      <div className="agent-directory-pills" aria-label={`${selectedAgentDirectoryRow.label} workflow links`}>
                        <span title={`Gets context from ${selectedAgentDirectoryRow.reads}`}>Gets: {selectedAgentDirectoryRow.reads}</span>
                        <span title={`Sends context to ${selectedAgentDirectoryRow.writes}`}>Sends: {selectedAgentDirectoryRow.writes}</span>
                        <span title={`Memory ${selectedAgentDirectoryRow.memory}`}>Memory: {selectedAgentDirectoryRow.memory}</span>
                        <span title={`Capabilities ${selectedAgentDirectoryRow.integrations}`}>Tools: {selectedAgentDirectoryRow.integrations}</span>
                      </div>
                    ) : null}
                  </div>
                </section>
                ) : null}
                {workflowDetailView === 'timeline' ? (
                <section className="workflow-directory-view workflow-directory-view--timeline">
                  <div className="workflow-directory-view__head">
                    <strong>Timeline directory</strong>
                    <span>{displayedTimelineDirectory.counts.agents} stages · {displayedTimelineDirectory.counts.artifacts} generated files</span>
                  </div>
                  <div className="timeline-directory-table" aria-label="Workflow timeline directory">
                    <div className="timeline-directory-table__head">
                      <strong>{displayedTimelineDirectory.headline}</strong>
                      <span>{displayedTimelineDirectory.summary}</span>
                    </div>
                    {displayedTimelineDirectory.rows.map((row) => (
                      <button
                        type="button"
                        className={selectedNodeId === row.nodeId ? 'is-selected' : ''}
                        onClick={() => {
                          setSelectedNodeId(row.nodeId);
                          setSelectedEdgeId(undefined);
                          setAgentActivityTab('workflow');
                          setRightPanelTab('run');
                        }}
                        key={row.id}
                      >
                        <b>{row.index}</b>
                        <span>
                          <strong>{row.label}</strong>
                          <small>{row.detail}</small>
                        </span>
                        <em>{row.status}</em>
                        <em>{row.outputs}</em>
                        <em>{row.memory}</em>
                        <em>{row.errors}</em>
                      </button>
                    ))}
                    <button
                      type="button"
                      className="timeline-directory-table__final"
                      onClick={() => setAppPage('outputs')}
                    >
                      <b>{displayedTimelineDirectory.rows.length + 1}</b>
                      <span>
                        <strong>{displayedTimelineDirectory.finalOutput.label}</strong>
                        <small>{displayedTimelineDirectory.finalOutput.detail}</small>
                      </span>
                      <em>{displayedTimelineDirectory.finalOutput.status}</em>
                      <em>{displayedTimelineDirectory.finalOutput.surfaces.join(', ')}</em>
                    </button>
                  </div>
                </section>
                ) : null}
                {workflowDetailView === 'memory' ? (
                <section className="workflow-directory-view workflow-directory-view--memory">
                  <div className="workflow-directory-view__head">
                    <strong>Memory directory</strong>
                    <span>{displayedMemoryDirectory.counts.stores} memory stores · {displayedMemoryDirectory.counts.writes} saved notes</span>
                  </div>
                  <div className="memory-directory-table" aria-label="Local memory directory">
                    <div className="memory-directory-table__head">
                      <strong>{displayedMemoryDirectory.headline}</strong>
                      <span>{displayedMemoryDirectory.summary}</span>
                    </div>
                    {displayedMemoryDirectory.rows.map((row) => (
                      <button
                        type="button"
                        onClick={() => {
                          setAgentActivityTab('memory');
                          setRightPanelTab('inspect');
                        }}
                        key={row.id}
                      >
                        <span>
                          <strong>{row.name}</strong>
                          <small>{row.location}</small>
                        </span>
                        <em>Read by: {row.readers}</em>
                        <em>Written by: {row.writers}</em>
                        <em>{row.savedWrites} saved · {row.lastWrite}</em>
                      </button>
                    ))}
                  </div>
                </section>
                ) : null}
                {workflowDetailView === 'storage' ? (
                <section className="workflow-directory-view workflow-directory-view--storage">
                  <div className="workflow-directory-view__head">
                    <strong>Storage directory</strong>
                    <span>{displayedStorageDirectory.counts.memoryWrites} memory notes · {displayedStorageDirectory.counts.artifacts} generated files</span>
                  </div>
                  <div className="storage-directory-table" aria-label="Local storage directory">
                    <div className="storage-directory-table__head">
                      <strong>{displayedStorageDirectory.headline}</strong>
                      <span>{displayedStorageDirectory.summary}</span>
                    </div>
                    {displayedStorageDirectory.rows.map((row) => (
                      <button
                        type="button"
                        onClick={() => {
                          if (row.id === 'run-artifacts') {
                            setAppPage('outputs');
                            return;
                          }
                          if (row.id === 'memory-entries') {
                            setAgentActivityTab('memory');
                            setRightPanelTab('inspect');
                          }
                        }}
                        key={row.id}
                      >
                        <span>
                          <strong>{row.label}</strong>
                          <small>{row.location}</small>
                        </span>
                        <em>{row.kind}</em>
                        <em>{row.count} saved</em>
                        <em>{row.inspectableFrom}</em>
                        <small>{row.contains}</small>
                      </button>
                    ))}
                  </div>
                </section>
                ) : null}
                {workflowDetailView === 'integrations' ? (
                <section className="workflow-directory-view workflow-directory-view--integrations">
                  <div className="workflow-directory-view__head">
                    <strong>Capability directory</strong>
                    <span>{displayedIntegrationDirectory.counts.connections} attached · {displayedIntegrationDirectory.counts.enabled} enabled</span>
                  </div>
                  <div className="integration-directory-table" aria-label="Capability directory">
                    <div className="integration-directory-table__head">
                      <strong>{displayedIntegrationDirectory.headline}</strong>
                      <span>{displayedIntegrationDirectory.summary}</span>
                    </div>
                    {displayedIntegrationDirectory.rows.length ? displayedIntegrationDirectory.rows.map((row) => (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedNodeId(row.agentId);
                          setSelectedEdgeId(undefined);
                          setAgentActivityTab('reads');
                          setRightPanelTab('inspect');
                        }}
                        key={row.id}
                      >
                        <span>
                          <strong>{row.agentLabel}: {row.name}</strong>
                          <small>{row.kind} · {row.category} · {row.status}</small>
                        </span>
                        <em>Access: {row.permissions}</em>
                        <em>{row.setup}</em>
                      </button>
                    )) : (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMcpTargetAgentId(selectedNode?.id ?? nodes[0]?.id ?? '');
                          setAppPage('profile');
                        }}
                      >
                        <span>
                          <strong>No capabilities attached</strong>
                          <small>Add project files, local tools, or a trusted tool server.</small>
                        </span>
                        <em>Open capabilities</em>
                      </button>
                    )}
                  </div>
                </section>
                ) : null}
                {workflowDetailView === 'workflow' ? (
                <section className="workflow-directory-view workflow-directory-view--workflow">
                  <div className="workflow-directory-view__head">
                    <strong>Workflow map</strong>
                    <span>{displayedWorkflowMap.path.length} agents {'->'} final output</span>
                  </div>
                  <div className="guided-workflow-map" aria-label="Workflow map summary">
                    <div>
                      <small>{displayedWorkflowMap.goal.set ? 'Project goal' : 'Goal needed'}</small>
                      <strong>{displayedWorkflowMap.goal.text}</strong>
                      <span>{displayedWorkflowMap.headline}</span>
                    </div>
                    <div className="guided-workflow-map__path">
                      {displayedWorkflowMap.path.slice(0, 5).map((step) => (
                        <button
                          type="button"
                          className={selectedNodeId === step.nodeId ? 'is-selected' : ''}
                          onClick={() => {
                            setSelectedNodeId(step.nodeId);
                            setSelectedEdgeId(undefined);
                            setAgentActivityTab('reads');
                            setRightPanelTab('inspect');
                          }}
                          key={step.nodeId}
                        >
                          <b>{step.index}</b>
                          <span>
                            <strong>{step.label}</strong>
                            <small>{step.reads.join(', ')} {'->'} {step.writes.join(', ')} · {step.tools.slice(0, 2).join(', ')}</small>
                          </span>
                        </button>
                      ))}
                      <button type="button" onClick={() => setAppPage('outputs')}>
                        <b>{displayedWorkflowMap.path.length + 1}</b>
                        <span>
                          <strong>{displayedWorkflowMap.finalOutput.label}</strong>
                          <small>{displayedWorkflowMap.finalOutput.ready ? 'ready' : displayedWorkflowMap.finalOutput.surfaces.join(', ')}</small>
                        </span>
                      </button>
                    </div>
                  </div>
                </section>
                ) : null}
                {workflowDetailView === 'canvas' ? (
                <>
                <section className="workflow-directory-view workflow-directory-view--guide">
                  <div className="workflow-directory-view__head">
                    <strong>Canvas setup</strong>
                    <span>{nodes.length} agents · {edges.length} handoffs · {workspace.memoryStores.length} memory stores</span>
                  </div>
                  <div className="canvas-setup-summary" aria-label="Workflow in plain English">
                    <strong>{displayedWorkflowMap.goal.text}</strong>
                    <span>{displayedPlainWorkflowBrief.agents}</span>
                    <small>{displayedPlainWorkflowBrief.context}</small>
                  </div>
                  <div className="canvas-action-picker" aria-label="Canvas action picker">
                    <label>
                      <span>Canvas action</span>
                      <select value={canvasGuideActionId} onChange={(event) => setCanvasGuideActionId(event.target.value)}>
                        <option value="next">Recommended: {primaryGuidedCanvasAction?.label ?? 'Review canvas'}</option>
                        {displayedGuidedCanvasActions.map((action) => (
                          <option value={action.id} key={action.id}>
                            {action.label} · {action.status}
                          </option>
                        ))}
                        <option value="inspect-sharing">Inspect sharing</option>
                        <option value="inspect-memory">Inspect memory</option>
                      </select>
                    </label>
                    <button type="button" className="quiet-button quiet-button--compact" onClick={applyCanvasGuideAction}>
                      Apply
                    </button>
                  </div>
                </section>
                </>
                ) : null}
                  </div>
                </details>
              </>
            )}
            {showBuilderStatus ? (
              <div className="builder-status-row" aria-live="polite">
                <strong>Status</strong>
                <span>{message}</span>
              </div>
            ) : null}
          </section>

        </aside>

        <section className="graph-stage">
          <div className="graph-toolbar">
            <div>
              <strong>Workflow canvas</strong>
              <button
                type="button"
                className="graph-goal-chip"
                onClick={() => setIsGoalComposerOpen(true)}
                aria-label="Edit project goal"
              >
                <Target size={12} />
                <span>{workspace.objective.trim() || 'Set the project goal'}</span>
                <b>Edit goal</b>
              </button>
              <span>
                {displayedCanvasLens.counts.context} handoffs · {displayedCanvasLens.counts.memory} memory stores · {displayedCanvasLens.counts.integrations} capabilities
              </span>
            </div>
            <div className="channel-summary-strip" aria-label="Handoff color summary">
              <strong>{edges.length} handoffs</strong>
              {(['context', 'handoff', 'artifact', 'critique', 'approval'] as ChannelKind[]).map((channel) => (
                <span title={channelActionLabels[channel]} key={channel}>
                  <i style={{ background: channelColors[channel] }} />
                  <b>{channelActionLabels[channel]}</b>
                </span>
              ))}
            </div>
            <div className="canvas-lens-picker" aria-label="Canvas lens picker">
              <span>Show</span>
              <div className="canvas-lens-picker__row">
                <select value={canvasLensView} onChange={(event) => setCanvasLensView(event.target.value as CanvasLensView)}>
                  <option value="sharing">Handoffs · {displayedCanvasLens.counts.context}</option>
                  <option value="memory">Memory · {displayedCanvasLens.counts.memory}</option>
                  <option value="capabilities">Capabilities · {displayedCanvasLens.counts.integrations}</option>
                </select>
                <button type="button" onClick={openCanvasLensDetail}>
                  Open {canvasLensView}
                </button>
              </div>
              <small>{canvasLensSummary}</small>
            </div>
            <div className="graph-toolbar__actions">
              <button
                type="button"
                className={isCanvasFocusMode ? 'is-active' : ''}
                onClick={() => setIsCanvasFocusMode((value) => !value)}
                aria-pressed={isCanvasFocusMode}
                aria-label={isCanvasFocusMode ? 'Show setup panels' : 'Focus canvas'}
              >
                {isCanvasFocusMode ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                {isCanvasFocusMode ? 'Panels' : 'Focus'}
              </button>
              <div className="canvas-toolbar-action-picker" aria-label="Canvas toolbar action picker">
                <select value={canvasToolbarActionId} onChange={(event) => setCanvasToolbarActionId(event.target.value)}>
                  <option value="add-agent">Add agent</option>
                  <option value="connect-agents">Add handoff</option>
                  <option value="arrange">Arrange canvas</option>
                  <option value="save-graph">{hasUnsavedWorkspaceDraft ? 'Save workflow' : 'Workflow saved'}</option>
                  <option value="save-dashboard">Save to dashboard</option>
                </select>
                <button
                  type="button"
                  onClick={applyCanvasToolbarAction}
                  disabled={isSaving && (canvasToolbarActionId === 'save-graph' || canvasToolbarActionId === 'save-dashboard')}
                  aria-label="Apply canvas toolbar action"
                >
                  {canvasToolbarActionId === 'add-agent' ? <Plus size={16} />
                    : canvasToolbarActionId === 'connect-agents' ? <GitBranch size={16} />
                      : canvasToolbarActionId === 'arrange' ? <Layers3 size={16} />
                        : canvasToolbarActionId === 'save-dashboard' ? <LayoutDashboard size={16} />
                          : isSaving ? <RotateCw size={16} /> : <Save size={16} />}
                  Apply
                </button>
              </div>
            </div>
          </div>
          <ReactFlow
            nodes={canvasNodes}
            edges={canvasEdges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_, node) => {
              if (node.id === 'final-output') {
                setAppPage('outputs');
                return;
              }
              setSelectedNodeId(node.id);
              setSelectedEdgeId(undefined);
              setRightPanelTab('inspect');
            }}
            onEdgeClick={(_, edge) => {
              if (edge.id.startsWith('visual-') || edge.target === 'final-output') {
                setAppPage('outputs');
                return;
              }
              setSelectedEdgeId(edge.id);
              setRightPanelTab('edit');
            }}
            fitView
            minZoom={0.35}
            maxZoom={1.5}
          >
            <Background color="#b8c4cc" gap={22} size={1} />
            <Controls position="bottom-left" />
            <MiniMap position="bottom-right" nodeStrokeWidth={3} pannable zoomable />
          </ReactFlow>
        </section>

        <aside className="right-panel">
          <div className="selected-agent-strip">
            {selectedNode ? (
              <>
                <div className="selected-agent-strip__identity">
                  <strong>{selectedNode.data.label}</strong>
                  <span>
                    <i className={`status-dot status-dot--${displayedActivityStatus}`} />
                    {statusLabels[displayedActivityStatus]} · {selectedNode.data.role}
                  </span>
                </div>
              </>
            ) : (
              <div>
                <strong>No agent selected</strong>
                <span>Select an agent on the canvas to edit or inspect it.</span>
              </div>
            )}
          </div>
          <nav className="right-tabs" aria-label="Agent workspace modes">
            {([
              ['inspect', Sparkles, 'Inspect'],
              ['edit', GitBranch, 'Edit'],
              ['run', CircleDashed, 'Run'],
            ] as const).map(([tab, Icon, label]) => (
              <button
                type="button"
                className={rightPanelTab === tab ? 'is-active' : ''}
                onClick={() => setRightPanelTab(tab)}
                aria-pressed={rightPanelTab === tab}
                key={tab}
              >
                <Icon size={15} />
                {label}
              </button>
            ))}
          </nav>

          <details
            className={`panel-block secondary-edit-tools ${rightPanelTab === 'edit' ? '' : 'is-hidden'}`}
            open={secondaryEditToolsOpen}
            onToggle={(event) => setShowSecondaryEditTools(event.currentTarget.open)}
          >
            <summary>
              <span>{visibleEditToolMode === 'agent' ? <Plus size={15} /> : <GitBranch size={15} />} {visibleEditToolMode === 'agent' ? 'Add agent' : 'Connect agents'}</span>
              <small>{visibleEditToolMode === 'agent' ? 'Choose one role to add to the workflow.' : 'Choose what context moves between two agents.'}</small>
            </summary>
            <div className="secondary-edit-tools__switch" aria-label="Canvas tool mode">
              <button
                type="button"
                className={visibleEditToolMode === 'agent' ? 'is-active' : ''}
                onClick={() => {
                  setEditToolMode('agent');
                  setSelectedEdgeId(undefined);
                }}
              >
                <Plus size={14} /> Agent
              </button>
              <button
                type="button"
                className={visibleEditToolMode === 'channel' ? 'is-active' : ''}
                onClick={() => {
                  setEditToolMode('channel');
                  openChannelBuilder();
                }}
              >
                <GitBranch size={14} /> Handoff
              </button>
            </div>
            {visibleEditToolMode === 'agent' ? (
            <section className="agent-blueprints">
              <div className="section-label"><Plus size={16} /> Add agent</div>
              <p className="agent-blueprint-help">Choose an agent role, then connect it to the agents it should read from or write to.</p>
              <div className="agent-blueprint-list">
                {agentBlueprints.map((blueprint) => (
                  <button type="button" onClick={() => addAgent(blueprint.id)} key={blueprint.id}>
                    <strong>{blueprint.label}</strong>
                    <span>{blueprint.summary}</span>
                    <small>{blueprintCapabilityLabel(blueprint)}</small>
                  </button>
                ))}
              </div>
            </section>
            ) : null}

            {visibleEditToolMode === 'channel' ? (
            <section className="channel-inspector">
              <div className="section-label"><GitBranch size={16} /> Handoffs</div>
              <div className="channel-create">
                <div className="inspector-subhead">
                  <strong>Add a handoff</strong>
                  <span>No canvas dragging needed</span>
                </div>
                <div className="inspector-grid">
                  <label>
                    From
                    <select
                      value={nodes.some((node) => node.id === channelDraft.sourceId) ? channelDraft.sourceId : nodes[0]?.id ?? ''}
                      onChange={(event) => setChannelDraft((draft) => ({ ...draft, sourceId: event.target.value }))}
                    >
                      {nodes.map((node) => (
                        <option value={node.id} key={node.id}>{node.data.label}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    To
                    <select
                      value={nodes.some((node) => node.id === channelDraft.targetId) ? channelDraft.targetId : nodes[1]?.id ?? nodes[0]?.id ?? ''}
                      onChange={(event) => setChannelDraft((draft) => ({ ...draft, targetId: event.target.value }))}
                    >
                      {nodes.map((node) => (
                        <option value={node.id} key={node.id}>{node.data.label}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <label>
                  What gets passed
                  <select
                    value={channelDraft.channel}
                    onChange={(event) => setChannelDraft((draft) => ({ ...draft, channel: event.target.value as ChannelKind }))}
                  >
                    <option value="context">Context summary</option>
                    <option value="handoff">Handoff</option>
                    <option value="artifact">Generated file</option>
                    <option value="critique">Critique</option>
                    <option value="approval">Approval</option>
                  </select>
                </label>
                <label>
                  What the next agent receives
                  <textarea
                    value={channelDraft.payload}
                    onChange={(event) => setChannelDraft((draft) => ({ ...draft, payload: event.target.value }))}
                  />
                </label>
                <label>
                  When this handoff happens
                  <textarea
                    value={channelDraft.guard}
                    onChange={(event) => setChannelDraft((draft) => ({ ...draft, guard: event.target.value }))}
                  />
                </label>
                <button type="button" className="quiet-button full-button" onClick={addChannelFromDraft}>
                  <Plus size={15} /> Add handoff
                </button>
              </div>
              {edges.length ? (
                <label className="existing-share-picker" aria-label="Existing handoffs">
                  Existing handoffs
                  <select
                    value={selectedEdge?.id ?? ''}
                    onChange={(event) => {
                      const edge = edges.find((item) => item.id === event.target.value);
                      setSelectedEdgeId(edge?.id);
                      if (edge?.target) {
                        setSelectedNodeId(edge.target);
                      }
                    }}
                  >
                    <option value="">Choose a handoff to edit</option>
                    {edges.map((edge) => {
                      const sourceLabel = nodes.find((node) => node.id === edge.source)?.data.label ?? edge.source;
                      const targetLabel = nodes.find((node) => node.id === edge.target)?.data.label ?? edge.target;
                      return (
                        <option value={edge.id} key={edge.id}>
                          {sourceLabel} to {targetLabel} · {edge.data?.channel ?? 'context'}
                        </option>
                      );
                    })}
                  </select>
                  <small>Select any visible line without needing to click it on the canvas.</small>
                </label>
              ) : null}
              {selectedEdge ? (
                <>
                  <div className="connection-handoff-card" aria-label="Selected connection handoff">
                    <div>
                      <small>{displayedSelectedConnectionCard?.channelLabel ?? 'Handoff'}</small>
                      <strong>
                        {displayedSelectedConnectionCard?.title ?? `${nodes.find((node) => node.id === selectedEdge.source)?.data.label ?? selectedEdge.source} -> ${nodes.find((node) => node.id === selectedEdge.target)?.data.label ?? selectedEdge.target}`}
                      </strong>
                      <span>{displayedSelectedConnectionCard?.payload ?? selectedEdge.data?.payload ?? 'Shared context'}</span>
                    </div>
                    <div className="connection-handoff-card__guard">
                      <b>When</b>
                      <span>{displayedSelectedConnectionCard?.guard ?? selectedEdge.data?.guard ?? 'Source agent completes'}</span>
                    </div>
                  </div>
                  <div className="channel-summary">
                    <strong>{displayedSelectedConnectionCard?.directionLabel ?? `${nodes.find((node) => node.id === selectedEdge.source)?.data.label ?? selectedEdge.source} -> ${nodes.find((node) => node.id === selectedEdge.target)?.data.label ?? selectedEdge.target}`}</strong>
                    <span>{selectedEdge.data?.channel ?? 'context'} handoff</span>
                  </div>
                  <label>
                    What gets passed
                    <select
                      value={selectedEdge.data?.channel ?? 'context'}
                      onChange={(event) => updateSelectedEdge({ channel: event.target.value as ChannelKind })}
                    >
                      <option value="context">Context summary</option>
                      <option value="handoff">Handoff</option>
                      <option value="artifact">Generated file</option>
                      <option value="critique">Critique</option>
                      <option value="approval">Approval</option>
                    </select>
                  </label>
                  <label>
                    What the next agent receives
                    <textarea
                      value={selectedEdge.data?.payload ?? ''}
                      onChange={(event) => updateSelectedEdge({ payload: event.target.value })}
                    />
                  </label>
                  <label>
                    When this handoff happens
                    <textarea
                      value={selectedEdge.data?.guard ?? ''}
                      onChange={(event) => updateSelectedEdge({ guard: event.target.value })}
                    />
                  </label>
                  <button type="button" className="danger-button" onClick={removeSelectedEdge}>
                    <Trash2 size={15} /> Remove handoff
                  </button>
                </>
              ) : (
                <p>Select a line on the canvas or choose an existing handoff to edit it.</p>
              )}
            </section>
            ) : null}
          </details>

          <section className={`panel-block inspector ${rightPanelTab === 'edit' ? '' : 'is-hidden'}`}>
            <div className="section-label"><ShieldCheck size={16} /> Edit agent</div>
            {selectedNode ? (
              <>
                <div className="inspector-subhead">
                  <strong>{selectedNode.data.label}</strong>
                  <div className="inspector-subhead__actions">
                    <button type="button" className="quiet-button quiet-button--compact" onClick={() => void saveSelectedAgent()} disabled={isSaving}>
                      <Save size={14} /> Save
                    </button>
                    <button type="button" className="danger-button danger-button--compact" onClick={removeSelectedAgent}>
                      <Trash2 size={14} /> Remove
                    </button>
                  </div>
                </div>
                <label>
                  Name
                  <input value={selectedNode.data.label} onChange={(event) => updateSelected({ label: event.target.value })} />
                </label>
                <label>
                  Purpose
                  <textarea value={selectedNode.data.purpose} onChange={(event) => updateSelected({ purpose: event.target.value })} />
                </label>
                <label>
                  Agent goal
                  <textarea value={selectedNode.data.goal} onChange={(event) => updateSelected({ goal: event.target.value })} />
                </label>
                <div className="agent-runtime-summary" aria-label="Agent model setup summary">
                  <span>
                    <strong>Model setup</strong>
                    <small>{userFacingModelSetupLabel(selectedNode, selectedAgentProvider?.name)}</small>
                  </span>
                  <button type="button" className="quiet-button quiet-button--compact" onClick={() => setAppPage('profile')}>
                    Profile
                  </button>
                </div>
                <label className="memory-store-picker" aria-label="Agent memory storage picker">
                  Memory storage
                  <select
                    value=""
                    onChange={(event) => {
                      if (event.target.value) {
                        void toggleMemoryAccess(event.target.value);
                      }
                    }}
                  >
                    <option value="">Attach a local memory store</option>
                    {workspace.memoryStores.map((memory) => (
                      <option value={memory.id} key={memory.id}>
                        {selectedNode.data.memoryAccess.includes(memory.id) ? 'Attached: ' : ''}
                        {memory.name} · {memory.kind} · {memory.scope}
                      </option>
                    ))}
                  </select>
                  <small>
                    {selectedAgentMemoryStores.length
                      ? `Stored in ${selectedAgentMemoryStores.map((memory) => `${memory.name} (${memory.kind})`).join(', ')}.`
                      : 'No local memory store attached yet.'}
                  </small>
                </label>
                <label className="agent-capability-picker" aria-label="Agent capability picker">
                  Capability
                  <select
                    value=""
                    onChange={(event) => {
                      if (event.target.value) {
                        void addMcpConnection(event.target.value);
                      }
                    }}
                  >
                    <option value="">Give this agent a capability</option>
                    {selectedMcpRecommendations.slice(0, 6).map((recommendation) => (
                      <option
                        value={recommendation.templateId}
                        disabled={recommendation.status === 'attached'}
                        key={recommendation.templateId}
                      >
                        {recommendation.name} · {recommendation.status === 'attached' ? 'Attached' : recommendation.status === 'needs-secret' ? 'Needs account key' : 'Available'}
                      </option>
                    ))}
                  </select>
                  <small>
                    {selectedNode.data.mcpConnections.length
                      ? `${selectedNode.data.mcpConnections.length} attached: ${selectedNode.data.mcpConnections.slice(0, 3).map((connection) => connection.name).join(', ')}.`
                      : 'Add project files, browser, GitHub, database, or local tool access only when this agent needs it.'}
                  </small>
                </label>
                <details className="inspector-dropdown memory-picker">
                  <summary>
                    <span>
                      <strong>Memory access</strong>
                      <small>{selectedNode.data.memoryAccess.length} memory store{selectedNode.data.memoryAccess.length === 1 ? '' : 's'} · where this agent can read and write local context</small>
                    </span>
                  </summary>
                  {workspace.memoryStores.map((memory) => (
                    <label className="check-row" key={memory.id}>
                      <input
                        type="checkbox"
                        checked={selectedNode.data.memoryAccess.includes(memory.id)}
                        onChange={() => void toggleMemoryAccess(memory.id)}
                      />
                      <span>
                        <strong>{memory.name}</strong>
                        <small>Stored in {memory.kind} · {memory.scope} · {memory.permissions.join(', ')}</small>
                      </span>
                    </label>
                  ))}
                </details>
                <details className="inspector-dropdown tool-access-picker">
                  <summary>
                    <span>
                      <strong>Allowed tools</strong>
                      <small>{(selectedNode.data.approvedTools ?? []).length} approved · local capabilities this agent may request</small>
                    </span>
                  </summary>
	                  {agentToolCatalog
	                    .filter((tool) => !tool.advanced || selectedNode.data.approvedTools?.includes(tool.id))
	                    .map((tool) => (
                      <label className="check-row" key={tool.id}>
                        <input
                          type="checkbox"
                          checked={(selectedNode.data.approvedTools ?? []).includes(tool.id)}
                          onChange={() => toggleApprovedTool(tool.id)}
                        />
                        <span>
                          <strong>{tool.label}</strong>
                          <small>{tool.summary}</small>
                        </span>
                      </label>
                    ))}
                </details>
                <details className="inspector-dropdown mcp-editor" open={agentContractView === 'integrations'}>
                  <summary>
                    <span>
                      <strong>Capabilities</strong>
                      <small>{selectedNode.data.mcpConnections.length} configured · project tools available to this agent</small>
                    </span>
                  </summary>
	                  <div className="agent-integration-picker" aria-label="Recommended capability picker">
	                    <div>
	                      <strong>Give {selectedNode.data.label} a capability</strong>
		                      <span>Pick from trusted project capabilities. Setup details stay in Profile.</span>
	                    </div>
                    {selectedMcpRecommendations.slice(0, 4).map((recommendation) => (
                      <button
                        type="button"
                        className={`agent-integration-picker__option agent-integration-picker__option--${recommendation.status}`}
                        onClick={() => void addMcpConnection(recommendation.templateId)}
                        disabled={recommendation.status === 'attached'}
                        key={recommendation.templateId}
                      >
                        <Network size={13} />
                        <span>
                          <strong>{recommendation.name}</strong>
                          <small>{recommendation.reason}</small>
                        </span>
                        <em>{recommendation.status === 'needs-secret' ? 'needs key' : recommendation.status}</em>
                      </button>
                    ))}
                    <button
                      type="button"
                      className="agent-integration-store-link"
                      onClick={() => {
                        setProfileMcpTargetAgentId(selectedNode.id);
                        setAppPage('profile');
                      }}
                    >
                      <Store size={13} />
                      <span>Browse more capabilities for {selectedNode.data.label}</span>
                    </button>
                  </div>
                  {selectedNode.data.mcpConnections.length ? (
                    <div className="agent-integration-current" aria-label="Current agent capabilities">
                      {selectedNode.data.mcpConnections.map((connection) => {
                        const status = selectedMcpStatusById.get(connection.id);
                        return (
                          <button
                            type="button"
                            className={`agent-integration-current__row ${connection.enabled ? 'is-enabled' : ''}`}
                            onClick={() => void patchMcpConnection(connection.id, { enabled: !connection.enabled })}
                            key={connection.id}
                          >
                            <i />
                            <span>
                              <strong>{connection.name}</strong>
                              <small>{connection.enabled ? 'Enabled' : 'Disabled'} · {status?.status ?? 'not checked'}</small>
                            </span>
                            <em>{connection.category}</em>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="agent-integration-empty">
                      <strong>No capabilities attached yet</strong>
                      <span>Add one only when this agent needs project files, browser/GitHub/database access, or a trusted tool server.</span>
                    </div>
                  )}
		                </details>
              </>
            ) : (
              <p>Select an agent to edit its workflow role, memory, and capabilities.</p>
            )}
          </section>

          <section className={`panel-block selected-agent-brief ${rightPanelTab === 'inspect' ? '' : 'is-hidden'}`}>
            <div className="section-label"><Sparkles size={16} /> Selected Agent</div>
            {selectedNode ? (
              <>
                <div className="agent-brief-hero">
                  <div>
                    <strong>{selectedNode.data.label}</strong>
                    <span>{selectedNode.data.purpose}</span>
                  </div>
                  <button type="button" className="quiet-button" onClick={() => setRightPanelTab('edit')}>
                    Edit
                  </button>
                </div>
                <div className="agent-glance-strip" aria-label="Selected agent workflow at a glance">
                  <button type="button" onClick={() => openAgentContractView('reads')}>
                    <b>Gets</b>
                    <span>{displayedIncomingChannels.length ? displayedIncomingChannels.map((channel) => channel.sourceLabel).join(', ') : 'Project goal'}</span>
                  </button>
                  <button type="button" onClick={() => openAgentContractView('writes')}>
                    <b>Sends</b>
                    <span>{displayedOutgoingChannels.length ? displayedOutgoingChannels.map((channel) => channel.targetLabel).join(', ') : 'Final output'}</span>
                  </button>
                  <button type="button" onClick={() => openAgentContractView('memory')}>
                    <b>Saves</b>
                    <span>{displayedAgentMemoryStores.length ? displayedAgentMemoryStores.map((memory) => memory.name).join(', ') : 'No memory'}</span>
                  </button>
                  <button type="button" onClick={() => openAgentContractView('outputs')}>
                    <b>Outputs</b>
                    <span>{displayedAgentArtifacts.length ? `${displayedAgentArtifacts.length} files` : 'After run'}</span>
                  </button>
                </div>
                <div className="agent-contract-picker" aria-label="Selected agent detail picker">
                  <label>
                    <span>Show</span>
                    <select value={agentContractView} onChange={(event) => setAgentContractView(event.target.value as AgentContractView)}>
                      {(Object.keys(agentContractLabels) as AgentContractView[]).map((view) => (
                        <option value={view} key={view}>{agentContractLabels[view]}</option>
                      ))}
                    </select>
                  </label>
                  <button type="button" className="agent-contract-summary" onClick={openSelectedAgentContractView}>
                    <b>{selectedAgentContractSummary.label}</b>
                    <span>{selectedAgentContractSummary.detail}</span>
                    <em>{selectedAgentContractSummary.action}</em>
                  </button>
                  <div className="agent-contract-shortcuts" aria-label="Open selected agent details">
                    {(['acts', 'reads', 'writes', 'memory'] as AgentContractView[]).map((view) => (
                      <button
                        type="button"
                        className={agentContractView === view ? 'is-active' : ''}
                        onClick={() => openAgentContractView(view)}
                        key={view}
                      >
                        {agentContractLabels[view]}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <p>Select an agent to see what it does, what it reads, and where it writes.</p>
            )}
          </section>

          <section className={`panel-block agent-activity ${rightPanelTab === 'inspect' ? '' : 'is-hidden'}`} aria-label="Selected agent activity details">
            {selectedNode ? (
              <div className="agent-activity-surface">
                <div className="agent-activity-head">
                  <span>
                    <strong>Agent view</strong>
                    <small>{displayedAgentEvents.length} events · {displayedAgentArtifacts.length} files · {displayedAgentMemoryWrites.length} memory notes</small>
                  </span>
                  <em>{selectedAgentActivity ? 'Saved run' : 'Draft'}</em>
                </div>
                <div className="run-assets">
                  <div>
                    <strong>{displayedAgentEvents.length}</strong>
                    <span>events</span>
                  </div>
                  <div>
                    <strong>{displayedAgentArtifacts.length}</strong>
                      <span>files</span>
                  </div>
                  <div>
                    <strong>{displayedAgentMemoryWrites.length}</strong>
                      <span>memory notes</span>
                  </div>
                </div>
                <div className="activity-source">
                  <span>{selectedAgentActivity ? `Saved run · ${selectedAgentActivity.runId}` : 'Draft canvas view'}</span>
                </div>
                <label className="agent-activity-select agent-activity-select--large" aria-label="Agent activity view">
                  <span>Show</span>
                  <select value={agentActivityTab} onChange={(event) => setAgentActivityTab(event.target.value as AgentActivityTab)}>
                    {(['workflow', 'reads', 'writes', 'outputs', 'memory'] as AgentActivityTab[]).map((tab) => (
                      <option value={tab} key={tab}>{agentActivityLabels[tab]}</option>
                    ))}
                  </select>
                </label>
                {agentActivityTab === 'workflow' ? (
                  <div className="asset-list">
                    <div>
                      <strong>Status</strong>
                      <span>
                        {displayedActivityStatus} · {selectedAgentActivity?.workflow.lifecycle ?? selectedNode.data.lifecycle} · can run with {(selectedAgentActivity?.workflow.parallelism ?? selectedNode.data.parallelism)} peer stage{(selectedAgentActivity?.workflow.parallelism ?? selectedNode.data.parallelism) === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div>
                      <strong>Sub-agents</strong>
                      <span>
                        {(selectedAgentActivity?.workflow.subAgentPolicy ?? selectedNode.data.subAgentPolicy).enabled
                          ? `${(selectedAgentActivity?.workflow.subAgentPolicy ?? selectedNode.data.subAgentPolicy).strategy} · up to ${(selectedAgentActivity?.workflow.subAgentPolicy ?? selectedNode.data.subAgentPolicy).maxSubAgents} helpers`
                          : 'Disabled for this agent'}
                      </span>
                    </div>
                    <div>
                      <strong>Policy</strong>
                      <span>{displayedActivityPolicy}</span>
                    </div>
                    {displayedAgentEvents.length ? displayedAgentEvents.map((event) => (
                      <div key={event.id}>
                        <strong>{event.kind}</strong>
                        <span>{event.message}</span>
                      </div>
                    )) : (
                      <div>
                        <strong>No run events yet</strong>
                        <span>Start the workflow to see this agent queue, run, publish, and hand off work.</span>
                      </div>
                    )}
                  </div>
                ) : null}
                {agentActivityTab === 'reads' ? (
                  <div className="asset-list">
                    <div>
                      <strong>Gets context from</strong>
                      <span>{displayedIncomingChannels.length ? displayedIncomingChannels.map((channel) => channel.sourceLabel).join(', ') : 'No upstream agents'}</span>
                    </div>
                    {displayedIncomingChannels.map((channel) => (
                      <div key={channel.id}>
                        <strong>Received {channel.channel}</strong>
                        <span>From {channel.sourceLabel}: {channel.payload} · {channel.guard}</span>
                      </div>
                    ))}
                    {displayedMcpConnections.map((connection) => (
                      <div key={connection.id}>
                        <strong>{connection.name}</strong>
                        <span>{connection.enabled ? 'enabled' : 'disabled'} capability · {connection.kind} · {connection.permissions.join(', ')}</span>
                      </div>
                    ))}
                    {displayedIntegrationToolResults.length ? displayedIntegrationToolResults.map((result) => {
                      const artifact = result.artifactIds
                        .map((artifactId) => displayedAgentArtifacts.find((item) => item.id === artifactId))
                        .find(Boolean);
                      return artifact ? (
                        <button type="button" className="asset-button" key={result.id} onClick={() => loadArtifactContent(artifact)}>
                          <strong>{result.connectionName} · {result.toolName}</strong>
                          <span>{result.status} · {result.summary}</span>
                        </button>
                      ) : (
                        <div key={result.id}>
                          <strong>{result.connectionName} · {result.toolName}</strong>
                          <span>{result.status} · {result.summary}{result.limitation ? ` · ${result.limitation}` : ''}</span>
                        </div>
                      );
                    }) : (
                      <div>
                        <strong>Capability tools</strong>
                        <span>Run this workflow to see which enabled capabilities execute tools and which still need setup.</span>
                      </div>
                    )}
                  </div>
                ) : null}
                {agentActivityTab === 'writes' ? (
                  <div className="asset-list">
                    <div>
                      <strong>Sends context to</strong>
                      <span>{displayedOutgoingChannels.length ? displayedOutgoingChannels.map((channel) => channel.targetLabel).join(', ') : 'No downstream agents'}</span>
                    </div>
                    {displayedOutgoingChannels.map((channel) => (
                      <div key={channel.id}>
                        <strong>Sends {channel.channel}</strong>
                        <span>To {channel.targetLabel}: {channel.payload} · {channel.guard}</span>
                      </div>
                    ))}
                    {!displayedOutgoingChannels.length ? (
                      <div>
                        <strong>No outgoing context yet</strong>
                        <span>Connect this agent to a downstream agent or final output to show its handoffs here.</span>
                      </div>
                    ) : null}
                  </div>
                ) : null}
                {agentActivityTab === 'outputs' ? (
                  <div className="asset-list">
                    {displayedAgentArtifacts.length ? displayedAgentArtifacts.map((artifact) => (
                      <button type="button" className="asset-button" key={artifact.id} onClick={() => loadArtifactContent(artifact)}>
                        <strong>{artifact.name}</strong>
                        <span>{artifact.kind} · {artifact.summary}</span>
                      </button>
                    )) : (
                      <div>
                        <strong>No outputs yet</strong>
                            <span>Model outputs and generated files will appear here after this agent completes work.</span>
                      </div>
                    )}
                    {selectedArtifactContent ? (
                      <div className="artifact-content">
                        <strong>{selectedArtifactContent.artifact.name}{selectedArtifactContent.truncated ? ' · truncated' : ''}</strong>
                        {selectedArtifactContent.dataUrl ? (
                          <img src={selectedArtifactContent.dataUrl} alt={selectedArtifactContent.artifact.name} />
                        ) : (
                          <pre>{selectedArtifactContent.content}</pre>
                        )}
                      </div>
                    ) : null}
                  </div>
                ) : null}
                {agentActivityTab === 'memory' ? (
                  <div className="asset-list">
                    {displayedAgentMemoryStores.map((memory) => (
                      <div key={memory.id}>
                        <strong>{memory.name}</strong>
                        <span>Stored in {memory.kind} · {memory.scope} · {memory.permissions.join(', ')} · {memory.retention}</span>
                      </div>
                    ))}
                    {displayedAgentMemoryWrites.length ? displayedAgentMemoryWrites.map((write) => (
                      <button
                        type="button"
                        className="asset-button"
                        key={write.id}
                        onClick={() => {
                          const artifact = write.artifactIds
                            .map((artifactId) => displayedAgentArtifacts.find((item) => item.id === artifactId))
                            .find(Boolean);
                          if (artifact) {
                            void loadArtifactContent(artifact);
                            setAgentActivityTab('outputs');
                          }
                        }}
                      >
                        <strong>{displayedAgentMemoryStoreNames.get(write.storeId) ?? write.storeId}</strong>
                        <span>
                          {write.summary}
                              {write.artifactIds.length ? ` · source ${write.artifactIds.length} file${write.artifactIds.length === 1 ? '' : 's'}` : ''}
                          {typeof write.metadata?.characterCount === 'number' ? ` · ${write.metadata.characterCount} chars` : ''}
                        </span>
                      </button>
                    )) : (
                      <div>
                            <strong>No memory notes yet</strong>
                            <span>Persisted memory notes from this agent will appear after a run.</span>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            ) : (
              <p>Select an agent to inspect its reads, writes, outputs, and handoffs.</p>
            )}
          </section>

          <section className={`panel-block run-panel ${rightPanelTab === 'run' ? '' : 'is-hidden'}`}>
            <div className="section-label"><CircleDashed size={16} /> Run Timeline</div>
            <div className="timeline-story-board" aria-label="Simple overall timeline">
              <div className="timeline-story-board__head">
                <span>
                  <strong>{displayedTimelineDirectory.headline}</strong>
                  <small>{displayedTimelineDirectory.summary}</small>
                </span>
                <button
                  type="button"
                  className="quiet-button"
                  onClick={() => {
                    setWorkflowDetailView('timeline');
                  }}
                >
                  Open directory
                </button>
              </div>
              <div className="timeline-story-steps" aria-label="Workflow stage path">
                {displayedTimelineDirectory.rows.map((row) => (
                  <button
                    type="button"
                    className={timelineFocusValue === row.nodeId ? 'is-selected' : ''}
                    onClick={() => setTimelineFocusId(row.nodeId)}
                    key={row.id}
                  >
                    <b>{row.index}</b>
                    <span>{row.label}</span>
                  </button>
                ))}
                <button
                  type="button"
                  className={isTimelineFinalFocused ? 'is-selected' : ''}
                  onClick={() => setTimelineFocusId('final-output')}
                >
                  <b>{displayedTimelineDirectory.rows.length + 1}</b>
                  <span>Final</span>
                </button>
              </div>
              <label className="timeline-story-select">
                <span>Show stage</span>
                <select value={timelineFocusValue} onChange={(event) => setTimelineFocusId(event.target.value)}>
                  {displayedTimelineDirectory.rows.map((row) => (
                    <option value={row.nodeId} key={row.id}>
                      {row.index}. {row.label} · {row.status}
                    </option>
                  ))}
                  <option value="final-output">
                    {displayedTimelineDirectory.rows.length + 1}. {displayedTimelineDirectory.finalOutput.label} · {displayedTimelineDirectory.finalOutput.status}
                  </option>
                </select>
              </label>
              {isTimelineFinalFocused ? (
                <button
                  type="button"
                  className={`timeline-story-detail timeline-story-detail--final timeline-story-detail--${displayedTimelineDirectory.finalOutput.status}`}
                  onClick={() => setAppPage('outputs')}
                >
                  <b>{displayedTimelineDirectory.rows.length + 1}</b>
                  <span>
                    <strong>{displayedTimelineDirectory.finalOutput.label}</strong>
                    <small>{displayedTimelineDirectory.finalOutput.detail}</small>
                  </span>
                  <em>{displayedTimelineDirectory.finalOutput.status}</em>
                  <em>{displayedTimelineDirectory.finalOutput.surfaces.join(', ')}</em>
                </button>
              ) : displayedTimelineFocus ? (
                  <button
                    type="button"
                    className={`timeline-story-detail timeline-story-detail--${displayedTimelineFocus.status} ${selectedNodeId === displayedTimelineFocus.nodeId ? 'is-selected' : ''}`}
                    onClick={() => {
                      setSelectedNodeId(displayedTimelineFocus.nodeId);
                      setAgentActivityTab(displayedTimelineFocus.outputs !== 'no outputs' ? 'outputs' : displayedTimelineFocus.memory !== 'no memory writes' ? 'memory' : 'workflow');
                      setRightPanelTab('inspect');
                    }}
                  >
                    <b>{displayedTimelineFocus.index}</b>
                    <span>
                      <strong>{displayedTimelineFocus.label}</strong>
                      <small>{displayedTimelineFocus.detail}</small>
                    </span>
                    <em>{displayedTimelineFocus.handoff}</em>
                    <em>{displayedTimelineFocus.outputs}</em>
                    <em>{displayedTimelineFocus.memory}</em>
                  </button>
              ) : null}
            </div>
            {latestRun ? (
              <>
                <div className="run-summary">
                  <strong>{latestRun.status}</strong>
                  <span>{latestRun.goal}</span>
                </div>
                {running ? (
                  <button type="button" className="secondary-button" onClick={cancelLatestRun}>
                    Cancel run
                  </button>
                ) : null}
                {latestRun.status === 'cancelled' || latestRun.status === 'failed' ? (
                  <button type="button" className="secondary-button" onClick={resumeLatestRun}>
                    Resume run
                  </button>
                ) : null}
                <details className="run-log-details">
                  <summary>Run log</summary>
                  <div className="event-list">
                    {importantRunEvents.map((event) => (
                      <div className={`event-row event-row--${event.level}`} key={event.id}>
                        <CheckCircle2 size={14} />
                        <span>{event.message}</span>
                      </div>
                    ))}
                  </div>
                </details>
                <div className="run-assets">
                  <div>
                    <strong>{latestRun.artifacts.length}</strong>
                    <span>generated files</span>
                  </div>
                  <div>
                    <strong>{latestRun.memoryWrites.length}</strong>
                    <span>memory notes</span>
                  </div>
                  <div>
                    <strong>{latestRun.errors.length}</strong>
                    <span>errors</span>
                  </div>
                </div>
              </>
            ) : (
              <div className="run-empty-state">
                <strong>No runs yet</strong>
                <span>This timeline shows the planned agent path. Start the workflow to collect real statuses, generated files, and memory notes.</span>
                <button type="button" className="primary-button" onClick={startRun}>
                  <Play size={16} /> Run workflow
                </button>
              </div>
            )}
          </section>
        </aside>
      </section>
      ) : null}
    </main>
  );
}

export default App;
