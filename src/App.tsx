import '@xyflow/react/dist/style.css';
import {
  Background,
  Controls,
  MiniMap,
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
  Boxes,
  BrainCircuit,
  CheckCircle2,
  CircleDashed,
  Cloud,
  Cpu,
  Database,
  GitBranch,
  KeyRound,
  Layers3,
  MemoryStick,
  Network,
  Play,
  Plus,
  RotateCw,
  Save,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
  Workflow,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  type AgentData,
  type GraphEdge,
  type RunRecord,
  type Workspace,
  createSeedWorkspace,
} from '../shared/orchestration';
import './App.css';

type AgentNode = Node<AgentData, 'agent'>;
type AgentEdge = Edge<GraphEdge['data']>;

const statusLabels: Record<AgentData['status'], string> = {
  idle: 'Idle',
  queued: 'Queued',
  running: 'Running',
  waiting: 'Waiting',
  complete: 'Complete',
  failed: 'Failed',
};

function AgentCard({ data, selected }: NodeProps<AgentNode>) {
  const modeIcon = data.modelMode === 'local-open-source' ? <Cpu size={15} /> : data.modelMode === 'open-router' ? <Network size={15} /> : <Cloud size={15} />;

  return (
    <section className={`agent-node ${selected ? 'is-selected' : ''} status-${data.status}`}>
      <div className="agent-node__top">
        <span className="agent-node__icon">{modeIcon}</span>
        <span className="agent-node__status">{statusLabels[data.status]}</span>
      </div>
      <h3>{data.label}</h3>
      <p>{data.role}</p>
      <div className="agent-node__meta">
        <span>{data.modelName}</span>
        <span>{data.lifecycle}</span>
      </div>
      <div className="agent-node__chips">
        <span>{data.memoryAccess.length} memory</span>
        <span>{data.tools.length} tools</span>
        <span>x{data.parallelism}</span>
      </div>
    </section>
  );
}

const nodeTypes = { agent: AgentCard };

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
  return workspace.edges as AgentEdge[];
}

function App() {
  const [workspace, setWorkspace] = useState<Workspace>(() => createSeedWorkspace());
  const [nodes, setNodes] = useState<AgentNode[]>(() => graphNodes(createSeedWorkspace()));
  const [edges, setEdges] = useState<AgentEdge[]>(() => graphEdges(createSeedWorkspace()));
  const [selectedNodeId, setSelectedNodeId] = useState<string>('agent-planner');
  const [command, setCommand] = useState('/goal Build a local-first SaaS engineering swarm');
  const [message, setMessage] = useState('Local workspace loaded. Backend sync starts automatically.');
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const selectedNode = nodes.find((node) => node.id === selectedNodeId);
  const latestRun = runs[0];
  const running = latestRun?.status === 'running' || latestRun?.status === 'queued';

  const loadWorkspace = useCallback(async () => {
    const next = await api<Workspace>('/api/workspaces/local');
    setWorkspace(next);
    setNodes(graphNodes(next));
    setEdges(graphEdges(next));
  }, []);

  const loadRuns = useCallback(async () => {
    const next = await api<RunRecord[]>('/api/runs');
    setRuns(next);
  }, []);

  useEffect(() => {
    void loadWorkspace().catch(() => setMessage('Backend is not reachable yet. Start with npm run dev.'));
    void loadRuns().catch(() => undefined);
  }, [loadRuns, loadWorkspace]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadRuns();
      if (running) {
        void loadWorkspace();
      }
    }, 1100);
    return () => window.clearInterval(timer);
  }, [loadRuns, loadWorkspace, running]);

  const onNodesChange = useCallback(
    (changes: NodeChange<AgentNode>[]) => setNodes((items) => applyNodeChanges(changes, items)),
    [],
  );
  const onEdgesChange = useCallback(
    (changes: EdgeChange<AgentEdge>[]) => setEdges((items) => applyEdgeChanges(changes, items)),
    [],
  );
  const onConnect = useCallback(
    (connection: Connection) =>
      setEdges((items) =>
        addEdge(
          {
            ...connection,
            type: 'smoothstep',
            animated: true,
            label: 'context',
            data: {
              channel: 'context',
              payload: 'Compact context packet',
              guard: 'Upstream agent completed',
            },
          },
          items,
        ),
      ),
    [],
  );

  const saveWorkspaceGraph = useCallback(async () => {
    setIsSaving(true);
    const next: Workspace = {
      ...workspace,
      nodes: nodes.map((node) => ({ ...node, type: 'agent' as const })),
      edges: edges.map((edge) => ({
        ...edge,
        data: edge.data ?? { channel: 'context', payload: 'Compact context packet', guard: 'Upstream agent completed' },
      })) as GraphEdge[],
    };
    const saved = await api<Workspace>('/api/workspaces/local', {
      method: 'PUT',
      body: JSON.stringify(next),
    });
    setWorkspace(saved);
    setNodes(graphNodes(saved));
    setEdges(graphEdges(saved));
    setIsSaving(false);
    setMessage('Saved graph, agents, memory access, and context channels.');
  }, [edges, nodes, workspace]);

  const runCommand = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      const result = await api<{ message: string; workspace: Workspace; run?: RunRecord }>('/api/commands', {
        method: 'POST',
        body: JSON.stringify({ command }),
      });
      setMessage(result.message);
      setWorkspace(result.workspace);
      setNodes(graphNodes(result.workspace));
      setEdges(graphEdges(result.workspace));
      setCommand('');
      await loadRuns();
    },
    [command, loadRuns],
  );

  const startRun = useCallback(async () => {
    await saveWorkspaceGraph();
    const run = await api<RunRecord>('/api/runs', {
      method: 'POST',
      body: JSON.stringify({ goal: workspace.objective }),
    });
    setRuns((items) => [run, ...items]);
    setMessage('Started simulated orchestration. Agents will move through queued, running, and complete states.');
  }, [saveWorkspaceGraph, workspace.objective]);

  const updateSelected = useCallback((patch: Partial<AgentData>) => {
    setNodes((items) =>
      items.map((node) => (node.id === selectedNodeId ? { ...node, data: { ...node.data, ...patch } } : node)),
    );
  }, [selectedNodeId]);

  const providerCounts = useMemo(() => {
    return workspace.providers.map((provider) => ({
      provider,
      agents: nodes.filter((node) => node.data.modelProviderId === provider.id).length,
    }));
  }, [nodes, workspace.providers]);

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand__mark"><Workflow size={22} /></span>
          <div>
            <strong>AgentBuilder</strong>
            <span>Local orchestration studio</span>
          </div>
        </div>
        <div className="topbar__metrics">
          <span><BrainCircuit size={16} /> {nodes.length} agents</span>
          <span><GitBranch size={16} /> {edges.length} channels</span>
          <span><Database size={16} /> {workspace.memoryStores.length} memories</span>
        </div>
        <button type="button" className="primary-button" onClick={startRun}>
          <Play size={16} /> Run graph
        </button>
      </header>

      <section className="workspace">
        <aside className="left-panel">
          <section className="panel-block objective-block">
            <div className="section-label"><Sparkles size={16} /> Goal</div>
            <h1>{workspace.name}</h1>
            <p>{workspace.objective}</p>
          </section>

          <section className="panel-block command-block">
            <div className="section-label"><TerminalSquare size={16} /> Commands</div>
            <form onSubmit={runCommand}>
              <input
                value={command}
                onChange={(event) => setCommand(event.target.value)}
                placeholder="/agent name=&quot;Analyst&quot; model=qwen2.5:7b local gpu=true"
              />
              <button type="submit" title="Run command"><Zap size={16} /></button>
            </form>
            <div className="command-list">
              {workspace.commandSuggestions.slice(0, 6).map((item) => (
                <button type="button" key={item} onClick={() => setCommand(item)}>
                  {item}
                </button>
              ))}
            </div>
            <p className="system-message">{message}</p>
          </section>

          <section className="panel-block">
            <div className="section-label"><Boxes size={16} /> Model Providers</div>
            <div className="provider-list">
              {providerCounts.map(({ provider, agents }) => (
                <div className="provider-row" key={provider.id}>
                  <span className={`provider-kind provider-kind--${provider.kind}`}>
                    {provider.kind === 'local' ? <Cpu size={15} /> : provider.kind === 'router' ? <Network size={15} /> : <Cloud size={15} />}
                  </span>
                  <div>
                    <strong>{provider.name}</strong>
                    <span>{agents} agents · {provider.status}</span>
                  </div>
                  {provider.requiresApiKey ? <KeyRound size={15} /> : <MemoryStick size={15} />}
                </div>
              ))}
            </div>
          </section>
        </aside>

        <section className="graph-stage">
          <div className="graph-toolbar">
            <div>
              <strong>Pipeline canvas</strong>
              <span>Drag agents, connect handles, then save.</span>
            </div>
            <div className="graph-toolbar__actions">
              <button type="button" onClick={() => setCommand('/agent name="New Specialist" model=gpt-4.1-mini purpose="Handle a focused task"')}>
                <Plus size={16} /> Agent
              </button>
              <button type="button" onClick={saveWorkspaceGraph} disabled={isSaving}>
                {isSaving ? <RotateCw size={16} /> : <Save size={16} />} Save
              </button>
            </div>
          </div>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_, node) => setSelectedNodeId(node.id)}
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
          <section className="panel-block inspector">
            <div className="section-label"><ShieldCheck size={16} /> Agent Inspector</div>
            {selectedNode ? (
              <>
                <label>
                  Name
                  <input value={selectedNode.data.label} onChange={(event) => updateSelected({ label: event.target.value })} />
                </label>
                <label>
                  Purpose
                  <textarea value={selectedNode.data.purpose} onChange={(event) => updateSelected({ purpose: event.target.value })} />
                </label>
                <label>
                  Model
                  <select
                    value={selectedNode.data.modelProviderId}
                    onChange={(event) => {
                      const provider = workspace.providers.find((item) => item.id === event.target.value);
                      updateSelected({
                        modelProviderId: event.target.value,
                        modelName: provider?.models[0] ?? selectedNode.data.modelName,
                        modelMode: provider?.kind === 'local' ? 'local-open-source' : provider?.kind === 'router' ? 'open-router' : 'closed-api',
                        requiresGpu: provider?.requiresGpu ?? false,
                      });
                    }}
                  >
                    {workspace.providers.map((provider) => (
                      <option value={provider.id} key={provider.id}>{provider.name}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Context Policy
                  <textarea value={selectedNode.data.contextPolicy} onChange={(event) => updateSelected({ contextPolicy: event.target.value })} />
                </label>
                <div className="inspector-grid">
                  <label>
                    Lifecycle
                    <select value={selectedNode.data.lifecycle} onChange={(event) => updateSelected({ lifecycle: event.target.value as AgentData['lifecycle'] })}>
                      <option value="persistent">Persistent</option>
                      <option value="on-demand">On demand</option>
                      <option value="ephemeral">Ephemeral</option>
                    </select>
                  </label>
                  <label>
                    Parallelism
                    <input
                      type="number"
                      min={1}
                      max={32}
                      value={selectedNode.data.parallelism}
                      onChange={(event) => updateSelected({ parallelism: Number(event.target.value) })}
                    />
                  </label>
                </div>
              </>
            ) : (
              <p>Select an agent to edit its runtime contract.</p>
            )}
          </section>

          <section className="panel-block">
            <div className="section-label"><Layers3 size={16} /> Memory Access</div>
            <div className="memory-list">
              {workspace.memoryStores.map((memory) => (
                <div className="memory-row" key={memory.id}>
                  <Database size={16} />
                  <div>
                    <strong>{memory.name}</strong>
                    <span>{memory.kind} · {memory.scope} · {memory.permissions.join(', ')}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="panel-block run-panel">
            <div className="section-label"><CircleDashed size={16} /> Run Timeline</div>
            {latestRun ? (
              <>
                <div className="run-summary">
                  <strong>{latestRun.status}</strong>
                  <span>{latestRun.goal}</span>
                </div>
                <div className="event-list">
                  {latestRun.events.slice().reverse().slice(0, 9).map((event) => (
                    <div className={`event-row event-row--${event.level}`} key={event.id}>
                      <CheckCircle2 size={14} />
                      <span>{event.message}</span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p>No runs yet. Start the graph to exercise the local manager.</p>
            )}
          </section>
        </aside>
      </section>
    </main>
  );
}

export default App;
