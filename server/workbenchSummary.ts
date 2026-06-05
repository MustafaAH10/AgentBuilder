import type { RunRecord, Workspace, WorkspaceVisibilityMap } from '../shared/orchestration';
import type { SetupStatus } from './config';
import type { WorkspaceDiagnostics } from './workspaceDiagnostics';
import type { WorkspaceWorkflowGuide } from './workflowGuide';

export type WorkbenchSummaryCard = {
  id: 'goal' | 'canvas' | 'memory' | 'integrations' | 'runtime' | 'outputs';
  label: string;
  status: 'ready' | 'needs-attention' | 'available';
  detail: string;
  actionTarget: 'builder' | 'profile' | 'outputs';
};

export type WorkbenchSummary = {
  ready: boolean;
  headline: string;
  detail: string;
  cards: WorkbenchSummaryCard[];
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

function countLabel(count: number, singular: string, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function getWorkbenchSummary(
  workspace: Workspace,
  visibility: WorkspaceVisibilityMap,
  setup: SetupStatus,
  diagnostics: WorkspaceDiagnostics,
  workflowGuide: WorkspaceWorkflowGuide,
  latestRun?: RunRecord,
): WorkbenchSummary {
  const mcpLinks = workspace.nodes.reduce((total, node) => total + node.data.mcpConnections.length, 0);
  const enabledMcpLinks = workspace.nodes.reduce(
    (total, node) => total + node.data.mcpConnections.filter((connection) => connection.enabled).length,
    0,
  );
  const goalReady = workspace.objective.trim().length >= 12;
  const graphReady = workspace.nodes.length >= 2 && workspace.edges.length > 0;
  const memoryReady = workspace.nodes.every((node) => node.data.memoryAccess.length > 0);
  const latestArtifacts = latestRun?.artifacts.length ?? 0;
  const latestMemoryWrites = latestRun?.memoryWrites.length ?? 0;
  const ready = diagnostics.ready && workflowGuide.readyToRun;

  return {
    ready,
    headline: ready ? 'Workbench ready' : 'Workbench needs attention',
    detail: ready
      ? 'Set a goal, edit the canvas, run, and inspect outputs from the browser.'
      : workflowGuide.summary,
    counts: {
      agents: workspace.nodes.length,
      channels: visibility.channels.length,
      memoryStores: workspace.memoryStores.length,
      memoryWrites: latestMemoryWrites,
      mcpLinks,
      enabledMcpLinks,
      artifacts: latestArtifacts,
    },
    cards: [
      {
        id: 'goal',
        label: 'Project goal',
        status: goalReady ? 'ready' : 'needs-attention',
        detail: goalReady ? 'The workflow has one clear overarching goal.' : 'Add the outcome this workflow should accomplish.',
        actionTarget: 'builder',
      },
      {
        id: 'canvas',
        label: 'Canvas',
        status: graphReady ? 'ready' : 'needs-attention',
        detail: graphReady
          ? `${workspace.nodes.length} agents connected by ${visibility.channels.length} visible channels.`
          : 'Add agents and visible context channels.',
        actionTarget: 'builder',
      },
      {
        id: 'memory',
        label: 'Memory',
        status: memoryReady ? 'ready' : 'needs-attention',
        detail: memoryReady
          ? `${countLabel(workspace.memoryStores.length, 'local store')}; ${countLabel(latestMemoryWrites, 'write')} in the latest run.`
          : 'Attach memory stores to each agent.',
        actionTarget: 'builder',
      },
      {
        id: 'integrations',
        label: 'Integrations',
        status: mcpLinks ? 'available' : 'needs-attention',
        detail: mcpLinks
          ? `${mcpLinks} integration links configured; ${enabledMcpLinks} enabled.`
          : 'Add integrations only to agents that need outside context.',
        actionTarget: 'profile',
      },
      {
        id: 'runtime',
        label: 'Runtime',
        status: setup.ready ? 'ready' : 'available',
        detail: setup.ready ? setup.summary : 'Preview mode is available while local/API execution is configured.',
        actionTarget: 'profile',
      },
      {
        id: 'outputs',
        label: 'Outputs',
        status: latestRun ? 'available' : 'needs-attention',
        detail: latestRun
          ? `${latestRun.status}; ${countLabel(latestArtifacts, 'artifact')} and ${countLabel(latestMemoryWrites, 'memory write')} in the latest run.`
          : 'Run the workflow to create the final output canvas.',
        actionTarget: 'outputs',
      },
    ],
  };
}
