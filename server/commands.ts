import { nanoid } from 'nanoid';
import {
  type AgentData,
  type GraphEdge,
  type GraphNode,
  type MemoryStore,
  type Workspace,
  cloneWorkspace,
} from '../shared/orchestration';

type CommandResult =
  | { kind: 'workspace'; workspace: Workspace; message: string }
  | { kind: 'run'; goal: string; message: string };

function readArg(input: string, key: string): string | undefined {
  const match = input.match(new RegExp(`${key}=("([^"]+)"|'([^']+)'|([^\\s]+))`, 'i'));
  return match?.[2] ?? match?.[3] ?? match?.[4];
}

function readBoolean(input: string, key: string, fallback = false): boolean {
  const value = readArg(input, key);
  if (!value) return fallback;
  return ['true', 'yes', '1', 'on'].includes(value.toLowerCase());
}

function findNode(workspace: Workspace, name: string): GraphNode | undefined {
  const normalized = name.trim().toLowerCase();
  return workspace.nodes.find(
    (node) => node.id.toLowerCase() === normalized || node.data.label.toLowerCase() === normalized,
  );
}

function chooseProvider(input: string, model: string) {
  const haystack = `${input} ${model}`.toLowerCase();
  if (haystack.includes('ollama') || haystack.includes('local') || haystack.includes('llama') || haystack.includes('qwen')) {
    return {
      modelProviderId: 'ollama',
      modelMode: 'local-open-source' as const,
      requiresGpu: readBoolean(input, 'gpu', true),
    };
  }
  if (haystack.includes('openrouter') || haystack.includes('/')) {
    return { modelProviderId: 'openrouter', modelMode: 'open-router' as const, requiresGpu: false };
  }
  if (haystack.includes('gemini') || haystack.includes('google')) {
    return { modelProviderId: 'google', modelMode: 'closed-api' as const, requiresGpu: false };
  }
  return { modelProviderId: 'openai', modelMode: 'closed-api' as const, requiresGpu: false };
}

export function applyCommand(workspace: Workspace, command: string): CommandResult {
  const trimmed = command.trim();
  const next = cloneWorkspace(workspace);

  if (trimmed.startsWith('/goal')) {
    const objective = trimmed.replace(/^\/goal\s*/i, '').trim();
    next.objective = objective || next.objective;
    next.nodes = next.nodes.map((node) =>
      node.id === 'agent-planner'
        ? { ...node, data: { ...node.data, goal: `Decompose and route: ${next.objective}` } }
        : node,
    );
    return { kind: 'workspace', workspace: next, message: 'Updated the workspace goal and planner brief.' };
  }

  if (trimmed.startsWith('/agent')) {
    const label = readArg(trimmed, 'name') ?? `Agent ${next.nodes.length + 1}`;
    const modelName = readArg(trimmed, 'model') ?? 'gpt-4.1-mini';
    const purpose = readArg(trimmed, 'purpose') ?? 'Handle a specialized part of the orchestration graph.';
    const memory = readArg(trimmed, 'memory') ?? 'workspace-sqlite';
    const provider = chooseProvider(trimmed, modelName);
    const node: GraphNode = {
      id: `agent-${nanoid(8)}`,
      type: 'agent',
      position: { x: 120 + (next.nodes.length % 4) * 280, y: 120 + Math.floor(next.nodes.length / 4) * 240 },
      data: {
        label,
        role: readArg(trimmed, 'role') ?? 'Specialist agent',
        purpose,
        goal: readArg(trimmed, 'goal') ?? purpose,
        modelProviderId: provider.modelProviderId,
        modelName,
        modelMode: provider.modelMode,
        requiresGpu: provider.requiresGpu,
        status: 'idle',
        memoryAccess: memory.split(',').map((item) => item.trim()).filter(Boolean),
        tools: (readArg(trimmed, 'tools') ?? 'interpreter').split(',').map((item) => item.trim()).filter(Boolean),
        contextPolicy: readArg(trimmed, 'context') ?? 'Receives only the compact context required for its assigned task.',
        lifecycle: readArg(trimmed, 'lifecycle') === 'persistent' ? 'persistent' : 'on-demand',
        parallelism: Number(readArg(trimmed, 'parallelism') ?? 2),
      } satisfies AgentData,
    };
    next.nodes.push(node);
    return { kind: 'workspace', workspace: next, message: `Added ${label} to the graph.` };
  }

  if (trimmed.startsWith('/connect')) {
    const connection = trimmed.replace(/^\/connect\s*/i, '');
    const [sourceRaw, rest] = connection.split('->').map((part) => part.trim());
    const targetRaw = rest?.split(/\s+/)[0];
    const source = sourceRaw ? findNode(next, sourceRaw.replaceAll('"', '')) : undefined;
    const target = targetRaw ? findNode(next, targetRaw.replaceAll('"', '')) : undefined;
    if (!source || !target) {
      return { kind: 'workspace', workspace: next, message: 'Could not find both agents for that connection.' };
    }
    const channel = readArg(trimmed, 'channel') ?? 'context';
    const edge: GraphEdge = {
      id: `edge-${nanoid(8)}`,
      source: source.id,
      target: target.id,
      type: 'smoothstep',
      animated: true,
      label: channel,
      data: {
        channel: channel === 'handoff' || channel === 'artifact' || channel === 'critique' || channel === 'approval' ? channel : 'context',
        payload: readArg(trimmed, 'payload') ?? 'Compact context packet',
        guard: readArg(trimmed, 'guard') ?? 'Allowed when upstream work is complete',
      },
    };
    next.edges.push(edge);
    return { kind: 'workspace', workspace: next, message: `Connected ${source.data.label} to ${target.data.label}.` };
  }

  if (trimmed.startsWith('/memory')) {
    const name = readArg(trimmed, 'name') ?? `Memory ${next.memoryStores.length + 1}`;
    const kind = readArg(trimmed, 'kind') ?? 'vector';
    const scope = readArg(trimmed, 'scope') ?? 'project';
    const memory: MemoryStore = {
      id: `memory-${nanoid(8)}`,
      name,
      kind: kind === 'sqlite' || kind === 'file' || kind === 'ephemeral' ? kind : 'vector',
      scope: scope === 'workspace' || scope === 'agent' || scope === 'run' ? scope : 'project',
      description: readArg(trimmed, 'description') ?? 'User-defined memory store available to selected agents.',
      permissions: ['read', 'write', 'retrieve'],
      retention: readArg(trimmed, 'retention') ?? 'Project scoped',
    };
    next.memoryStores.push(memory);
    return { kind: 'workspace', workspace: next, message: `Added ${name} memory.` };
  }

  if (trimmed.startsWith('/run')) {
    const goal = trimmed.replace(/^\/run\s*/i, '').trim() || next.objective;
    return { kind: 'run', goal, message: 'Started a simulated orchestration run.' };
  }

  return {
    kind: 'workspace',
    workspace: next,
    message: 'Unknown command. Try /goal, /agent, /connect, /memory, or /run.',
  };
}
