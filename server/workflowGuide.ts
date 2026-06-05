import type { Workspace } from '../shared/orchestration';
import type { SetupStatus } from './config';
import type { WorkspaceDiagnostics } from './workspaceDiagnostics';

export type WorkflowGuideStep = {
  id: string;
  label: string;
  status: 'done' | 'current' | 'upcoming';
  detail: string;
  actionLabel?: string;
  target: 'project' | 'profile' | 'canvas' | 'run';
};

export type WorkspaceWorkflowGuide = {
  readyToRun: boolean;
  summary: string;
  steps: WorkflowGuideStep[];
};

export function getWorkspaceWorkflowGuide(
  workspace: Workspace,
  setup: SetupStatus,
  diagnostics: WorkspaceDiagnostics,
): WorkspaceWorkflowGuide {
  const goalReady = workspace.objective.trim().length >= 12;
  const graphReady = workspace.nodes.length >= 2 && workspace.edges.length > 0;
  const memoryReady = workspace.nodes.every((node) => node.data.memoryAccess.length > 0);
  const readyToRun = diagnostics.ready;

  const rawSteps: Array<Omit<WorkflowGuideStep, 'status'>> = [
    {
      id: 'goal',
      label: 'Set the project goal',
      detail: goalReady ? 'The overarching goal is ready.' : 'Write the outcome this workflow should accomplish.',
      actionLabel: goalReady ? undefined : 'Edit goal',
      target: 'project',
    },
    {
      id: 'template',
      label: 'Choose or edit a workflow',
      detail: graphReady ? `${workspace.nodes.length} agents and ${workspace.edges.length} channels are on the canvas.` : 'Add an agent or connect the current agents to build the canvas.',
      actionLabel: graphReady ? undefined : 'Build canvas',
      target: 'canvas',
    },
    {
      id: 'memory',
      label: 'Confirm memory access',
      detail: memoryReady ? 'Every agent has a memory store.' : 'Attach at least one memory store to each agent.',
      actionLabel: memoryReady ? undefined : 'Review memory',
      target: 'canvas',
    },
    {
      id: 'runtime',
      label: 'Optional real execution',
      detail: setup.ready
        ? setup.summary
        : 'Preview fallback is available now. Add API keys or enable local Qwen from Profile when you want real model calls.',
      target: 'profile',
    },
    {
      id: 'run',
      label: 'Run and inspect agents',
      detail: readyToRun ? 'The workflow can run now; preview fallback remains available if a provider is missing.' : 'Resolve blocked items before running.',
      actionLabel: readyToRun ? 'Run graph' : undefined,
      target: 'run',
    },
  ];

  const firstUnfinishedIndex = rawSteps.findIndex((step) => Boolean(step.actionLabel) && step.id !== 'run');
  const currentIndex = firstUnfinishedIndex === -1 ? rawSteps.length - 1 : firstUnfinishedIndex;

  const steps = rawSteps.map((step, index): WorkflowGuideStep => ({
    ...step,
    status: index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'upcoming',
  }));

  return {
    readyToRun,
    summary: readyToRun ? 'Ready to run from the browser.' : steps[currentIndex]?.detail ?? 'Review the workspace setup.',
    steps,
  };
}
