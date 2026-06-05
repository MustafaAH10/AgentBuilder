import type { Workspace } from '../shared/orchestration';
import type { RuntimeEnvironment, SecretStatus, SetupStatus } from './config';

export type WorkbenchSetupOption = {
  id: 'preview' | 'local-qwen' | 'api-keys';
  label: string;
  status: 'ready' | 'available' | 'needs-setup';
  detail: string;
  actionLabel: string;
  actionTarget: 'builder' | 'profile' | 'setup';
  primary: boolean;
};

export type WorkbenchSetupGuide = {
  headline: string;
  detail: string;
  recommendedOptionId: WorkbenchSetupOption['id'];
  options: WorkbenchSetupOption[];
  notes: string[];
};

export function getWorkbenchSetupGuide(
  workspace: Workspace,
  runtime: RuntimeEnvironment,
  setup: SetupStatus,
  secrets: SecretStatus,
): WorkbenchSetupGuide {
  const vllmReady = setup.checks.some((check) => check.id === 'vllm' && check.status === 'ready');
  const localRealReady = runtime.requestedExecutionMode === 'real' && vllmReady;
  const apiKeyCount = secrets.keys.filter((key) => key.configured && /OPENAI|OPENROUTER|GOOGLE/.test(key.key)).length;
  const apiAgents = workspace.nodes.filter((node) => {
    const provider = workspace.providers.find((item) => item.id === node.data.modelProviderId);
    return provider?.requiresApiKey;
  }).length;
  const recommendedOptionId: WorkbenchSetupOption['id'] = localRealReady
    ? 'local-qwen'
    : apiKeyCount
      ? 'api-keys'
      : 'preview';

  const options: WorkbenchSetupOption[] = [
    {
      id: 'preview',
      label: 'Preview run',
      status: 'ready',
      detail: 'Works on any machine and keeps the workflow editable while providers are missing.',
      actionLabel: 'Run preview',
      actionTarget: 'builder',
      primary: recommendedOptionId === 'preview',
    },
    {
      id: 'local-qwen',
      label: 'Local Qwen',
      status: localRealReady ? 'ready' : vllmReady ? 'available' : 'needs-setup',
      detail: localRealReady
        ? `Ready for local GPU-backed agents with ${runtime.vllmModel}.`
        : vllmReady
          ? 'Local Qwen is reachable. Enable it when you want real local runs.'
          : runtime.gpu.available
            ? 'Use this when local Qwen is running on the GPU box.'
            : 'Needs a GPU box with local Qwen running.',
      actionLabel: localRealReady ? 'Enabled' : vllmReady ? 'Use local Qwen' : 'Review setup',
      actionTarget: vllmReady ? 'profile' : 'setup',
      primary: recommendedOptionId === 'local-qwen',
    },
    {
      id: 'api-keys',
      label: 'API keys',
      status: apiKeyCount ? 'ready' : apiAgents ? 'needs-setup' : 'available',
      detail: apiKeyCount
        ? `${apiKeyCount} provider key${apiKeyCount === 1 ? '' : 's'} saved locally for API-backed agents.`
        : apiAgents
          ? `${apiAgents} API-backed agent${apiAgents === 1 ? '' : 's'} need local keys before real API calls.`
          : 'Optional for workflows that use hosted planner, reviewer, or router agents.',
      actionLabel: apiKeyCount ? 'Keys saved' : 'Add keys',
      actionTarget: 'profile',
      primary: recommendedOptionId === 'api-keys',
    },
  ];

  return {
    headline: recommendedOptionId === 'local-qwen'
      ? 'Local execution is ready'
      : recommendedOptionId === 'api-keys'
        ? 'API execution is ready'
        : 'Preview mode is ready',
    detail: recommendedOptionId === 'preview'
      ? 'You can design, save, and test the workflow now. Add local Qwen or API keys later for real model calls.'
      : 'You can run from the browser and still fall back to preview when a provider is unavailable.',
    recommendedOptionId,
    options,
    notes: [
      'Secrets stay in .env and are never returned to the browser.',
      'Local memory and run artifacts remain inspectable in SQLite and data/artifacts.',
    ],
  };
}
