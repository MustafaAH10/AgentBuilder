import type { Workspace } from '../shared/orchestration';
import type { McpConnectionStatus } from './mcpStatus';

export type WorkspaceDiagnostic = {
  id: string;
  label: string;
  status: 'ready' | 'warning' | 'blocked';
  detail: string;
};

export type WorkspaceDiagnostics = {
  ready: boolean;
  checks: WorkspaceDiagnostic[];
};

export function getWorkspaceDiagnostics(workspace: Workspace, mcpStatuses: McpConnectionStatus[]): WorkspaceDiagnostics {
  const checks: WorkspaceDiagnostic[] = [
    {
      id: 'goal',
      label: 'Project goal',
      status: workspace.objective.trim().length >= 12 ? 'ready' : 'blocked',
      detail: workspace.objective.trim().length >= 12 ? 'Goal is set.' : 'Add an overarching goal before running.',
    },
    {
      id: 'agents',
      label: 'Agents',
      status: workspace.nodes.length ? 'ready' : 'blocked',
      detail: workspace.nodes.length ? `${workspace.nodes.length} agents on the canvas.` : 'Add at least one agent.',
    },
    {
      id: 'channels',
      label: 'Context channels',
      status: workspace.nodes.length <= 1 || workspace.edges.length ? 'ready' : 'warning',
      detail: workspace.edges.length ? `${workspace.edges.length} channels connect agents.` : 'Connect agents to show context flow.',
    },
    {
      id: 'memory',
      label: 'Memory access',
      status: workspace.nodes.every((node) => node.data.memoryAccess.length) ? 'ready' : 'warning',
      detail: workspace.nodes.every((node) => node.data.memoryAccess.length)
        ? 'Every agent has at least one memory store.'
        : 'Some agents do not have memory access.',
    },
  ];

  const providerIssues = workspace.nodes
    .map((node) => {
      const provider = workspace.providers.find((item) => item.id === node.data.modelProviderId);
      return provider && provider.status !== 'ready' ? `${node.data.label}: ${provider.name} is ${provider.status}` : undefined;
    })
    .filter(Boolean) as string[];

  checks.push({
    id: 'providers',
    label: 'Model providers',
    status: providerIssues.length ? 'warning' : 'ready',
    detail: providerIssues.length ? providerIssues.slice(0, 3).join('; ') : 'Selected providers are ready or have dry-run fallback.',
  });

  const enabledMcpIssues = mcpStatuses.filter((status) => status.status === 'missing-config' || status.status === 'unreachable');
  checks.push({
    id: 'mcp',
    label: 'Integrations',
    status: enabledMcpIssues.length ? 'warning' : 'ready',
    detail: enabledMcpIssues.length
      ? enabledMcpIssues.map((status) => `${status.connectionId}: ${status.status}`).slice(0, 3).join('; ')
      : 'Enabled integrations are configured or disabled safely.',
  });

  return {
    ready: checks.every((check) => check.status !== 'blocked'),
    checks,
  };
}
