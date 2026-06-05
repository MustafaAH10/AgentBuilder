import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { mcpConnectionTemplates, type ModelProvider, type Workspace } from '../shared/orchestration';

export type RuntimeEnvironment = {
  apiKeys: Record<string, boolean>;
  gpu: {
    available: boolean;
    summary: string;
  };
  versions: {
    node: string;
    python?: string;
    vllm?: string;
  };
  vllmInstalled: boolean;
  vllmBaseUrl: string;
  vllmModel: string;
  requestedExecutionMode: 'dry-run' | 'real';
};

export type RuntimeSettings = {
  executionMode: 'dry-run' | 'real';
  vllmBaseUrl: string;
  vllmModel: string;
};

export type SetupStatus = {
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

const providerSecretKeys = ['OPENAI_API_KEY', 'OPENROUTER_API_KEY', 'GOOGLE_API_KEY'] as const;
const editableSecretKeys = [
  ...providerSecretKeys,
  ...Array.from(new Set(mcpConnectionTemplates.flatMap((template) => template.requiredEnvKeys))),
] as const;
export type EditableSecretKey = string;

export type SecretStatus = {
  envPath: string;
  keys: Array<{
    key: EditableSecretKey;
    configured: boolean;
  }>;
};

const setupStatusCacheMs = 5000;
const runtimeEnvironmentCacheMs = 5000;
const providerReachabilityCacheMs = 5000;
let setupStatusCache: { value: SetupStatus; expiresAt: number } | undefined;
let runtimeEnvironmentCache: { value: RuntimeEnvironment; expiresAt: number } | undefined;
let providerReachabilityCache:
  | {
      vllmBaseUrl: string;
      vllmReachable: boolean;
      expiresAt: number;
    }
  | undefined;

function loadDotEnv() {
  const envPath = join(process.cwd(), '.env');
  if (!existsSync(envPath)) {
    return;
  }

  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const separator = trimmed.indexOf('=');
    if (separator === -1) {
      continue;
    }

    const key = trimmed.slice(0, separator).trim();
    const rawValue = trimmed.slice(separator + 1).trim();
    const value = rawValue.replace(/^['"]|['"]$/g, '');
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadDotEnv();

export function getRuntimeEnvironment(): RuntimeEnvironment {
  const now = Date.now();
  if (runtimeEnvironmentCache && runtimeEnvironmentCache.expiresAt > now) {
    return runtimeEnvironmentCache.value;
  }

  const vllmInstall = detectVllmInstall();
  const env: RuntimeEnvironment = {
    apiKeys: {
      OPENAI_API_KEY: Boolean(process.env.OPENAI_API_KEY),
      OPENROUTER_API_KEY: Boolean(process.env.OPENROUTER_API_KEY),
      GOOGLE_API_KEY: Boolean(process.env.GOOGLE_API_KEY),
    },
    gpu: detectGpu(),
    versions: {
      node: process.version,
      python: detectVersion('python3', ['--version']),
      vllm: vllmInstall.version,
    },
    vllmInstalled: vllmInstall.installed,
    vllmBaseUrl: process.env.VLLM_BASE_URL ?? 'http://127.0.0.1:8000/v1',
    vllmModel: process.env.VLLM_MODEL ?? 'Qwen/Qwen2.5-7B-Instruct',
    requestedExecutionMode: process.env.AGENTBUILDER_EXECUTION_MODE === 'real' ? 'real' : 'dry-run',
  };

  runtimeEnvironmentCache = { value: env, expiresAt: now + runtimeEnvironmentCacheMs };
  return env;
}

export function getSetupStatus(): SetupStatus {
  const now = Date.now();
  if (setupStatusCache && setupStatusCache.expiresAt > now) {
    return setupStatusCache.value;
  }

  const env = getRuntimeEnvironment();
  const { vllmReachable } = getProviderReachability(env);
  const nodeReady = Boolean(env.versions.node);
  const pythonReady = Boolean(env.versions.python);
  const vllmPackageReady = env.vllmInstalled;
  const realMode = env.requestedExecutionMode === 'real';

  const checks: SetupStatus['checks'] = [
    {
      id: 'gpu',
      label: 'GPU',
      status: env.gpu.available ? 'ready' : 'missing',
      detail: env.gpu.summary,
    },
    {
      id: 'node',
      label: 'Node.js',
      status: nodeReady ? 'ready' : 'missing',
      detail: env.versions.node || 'Node.js is required for the local app.',
    },
    {
      id: 'python',
      label: 'Python',
      status: pythonReady ? 'ready' : 'missing',
      detail: env.versions.python ?? 'Python is required for vLLM setup.',
    },
    {
      id: 'vllm-package',
      label: 'vLLM package',
      status: vllmPackageReady ? 'ready' : env.gpu.available && pythonReady ? 'warning' : 'missing',
      detail: vllmPackageReady ? env.versions.vllm ?? 'vLLM is installed.' : 'vLLM is not installed yet.',
    },
    {
      id: 'vllm',
      label: 'vLLM server',
      status: vllmReachable ? 'ready' : env.gpu.available ? 'warning' : 'missing',
      detail: vllmReachable ? `Reachable at ${env.vllmBaseUrl}` : `Not reachable at ${env.vllmBaseUrl}`,
    },
    {
      id: 'mode',
      label: 'Execution mode',
      status: realMode ? 'ready' : 'warning',
      detail: realMode ? 'Real provider calls are enabled.' : 'Dry-run mode is enabled; workflows simulate provider output.',
    },
  ];

  const nextActions = [
    !env.gpu.available ? 'Use a machine with an NVIDIA GPU for local vLLM inference.' : undefined,
    !pythonReady ? 'Install Python 3 before running vLLM setup.' : undefined,
    env.gpu.available && pythonReady && !vllmPackageReady ? 'Install vLLM from the Setup panel.' : undefined,
    env.gpu.available && vllmPackageReady && !vllmReachable ? 'Start vLLM from the Setup panel.' : undefined,
    !realMode ? 'Switch execution mode to Real in the Runtime panel when you are ready for real model calls.' : undefined,
  ].filter(Boolean) as string[];

  const status = {
    ready: checks.every((check) => check.status === 'ready'),
    summary: vllmReachable
      ? 'Local GPU inference is ready through vLLM.'
      : 'The app is usable now, but local vLLM inference is not running yet.',
    access: getAccessInstructions(),
    checks,
    nextActions,
    commands: [
      { id: 'install-vllm', label: 'Install vLLM', command: 'npm run setup:vllm' },
      { id: 'serve-vllm', label: 'Start vLLM', command: 'npm run serve:vllm' },
      { id: 'start-app', label: 'Start app', command: 'AGENTBUILDER_EXECUTION_MODE=real npm run dev' },
    ],
  };

  setupStatusCache = { value: status, expiresAt: now + setupStatusCacheMs };
  return status;
}

export function invalidateSetupStatusCache() {
  setupStatusCache = undefined;
  runtimeEnvironmentCache = undefined;
  providerReachabilityCache = undefined;
}

function getAccessInstructions(): SetupStatus['access'] {
  const webPort = process.env.AGENTBUILDER_WEB_PORT ?? '5173';
  const apiPort = process.env.AGENTBUILDER_API_PORT ?? '8787';
  const sshPort = process.env.SSH_CLIENT?.split(/\s+/)[2] ?? process.env.AGENTBUILDER_SSH_PORT ?? '22';
  const tunnelPort = sshPort === '22' ? '' : ` -p ${sshPort}`;

  return {
    localUrl: `http://127.0.0.1:${webPort}`,
    apiUrl: `http://127.0.0.1:${apiPort}`,
    remoteTunnelCommand: `ssh -N -L ${webPort}:127.0.0.1:${webPort} -L ${apiPort}:127.0.0.1:${apiPort} root@YOUR_GPU_HOST${tunnelPort}`,
    remoteBrowserUrl: `http://localhost:${webPort}`,
    note: 'If this app is running on a rented GPU box, keep the tunnel command open on your own computer, then open the browser URL locally.',
  };
}

export function getEnvValue(name: string): string | undefined {
  return process.env[name];
}

export function saveRuntimeSettings(settings: RuntimeSettings): RuntimeEnvironment {
  const executionMode = settings.executionMode === 'real' ? 'real' : 'dry-run';
  const vllmBaseUrl = normalizeLocalUrl(settings.vllmBaseUrl, 'http://127.0.0.1:8000/v1');
  const vllmModel = settings.vllmModel.trim() || 'Qwen/Qwen2.5-7B-Instruct';

  writeDotEnvValues({
    AGENTBUILDER_EXECUTION_MODE: executionMode,
    VLLM_BASE_URL: vllmBaseUrl,
    VLLM_MODEL: vllmModel,
  });

  process.env.AGENTBUILDER_EXECUTION_MODE = executionMode;
  process.env.VLLM_BASE_URL = vllmBaseUrl;
  process.env.VLLM_MODEL = vllmModel;

  invalidateSetupStatusCache();
  return getRuntimeEnvironment();
}

export function getSecretStatus(): SecretStatus {
  return {
    envPath: join(process.cwd(), '.env'),
    keys: editableSecretKeys.map((key) => ({ key, configured: Boolean(process.env[key]) })),
  };
}

export function saveSecret(key: EditableSecretKey, value: string): SecretStatus {
  const trimmed = value.trim();
  writeDotEnvValues({ [key]: trimmed });
  if (trimmed) {
    process.env[key] = trimmed;
  } else {
    delete process.env[key];
  }
  invalidateSetupStatusCache();
  return getSecretStatus();
}

export function isEditableSecretKey(value: string): value is EditableSecretKey {
  return (editableSecretKeys as readonly string[]).includes(value);
}

function writeDotEnvValues(values: Record<string, string>) {
  const envPath = join(process.cwd(), '.env');
  const lines = existsSync(envPath) ? readFileSync(envPath, 'utf8').split(/\r?\n/) : [];
  let nextLines = [...lines];

  for (const [key, value] of Object.entries(values)) {
    const nextLine = `${key}=${value}`;
    let replaced = false;
    nextLines = nextLines.map((line) => {
      if (line.trim().startsWith(`${key}=`)) {
        replaced = true;
        return nextLine;
      }
      return line;
    });

    if (!replaced) {
      if (nextLines.length && nextLines[nextLines.length - 1]?.trim()) {
        nextLines.push('');
      }
      nextLines.push(nextLine);
    }
  }

  writeFileSync(envPath, `${nextLines.join('\n').replace(/\n+$/g, '')}\n`, { mode: 0o600 });
}

function normalizeLocalUrl(value: string, fallback: string) {
  const trimmed = value.trim();
  if (!trimmed) {
    return fallback;
  }
  try {
    const url = new URL(trimmed);
    return url.toString().replace(/\/$/, '');
  } catch {
    return fallback;
  }
}

export function applyRuntimeProviderStatus(workspace: Workspace): Workspace {
  const env = getRuntimeEnvironment();
  const { vllmReachable } = getProviderReachability(env);
  return {
    ...workspace,
    providers: workspace.providers.map((provider): ModelProvider => {
      if (provider.id === 'vllm' && !env.gpu.available) {
        return { ...provider, status: 'needs-gpu' };
      }
      if (provider.id === 'vllm' && !vllmReachable) {
        return { ...provider, status: 'planned' };
      }
      if (provider.requiresApiKey && provider.envKey && !env.apiKeys[provider.envKey]) {
        return { ...provider, status: 'needs-key' };
      }
      if (provider.requiresGpu && !env.gpu.available) {
        return { ...provider, status: 'needs-gpu' };
      }
      return { ...provider, status: 'ready' };
    }),
  };
}

function getProviderReachability(env: RuntimeEnvironment) {
  const now = Date.now();
  if (
    providerReachabilityCache &&
    providerReachabilityCache.expiresAt > now &&
    providerReachabilityCache.vllmBaseUrl === env.vllmBaseUrl
  ) {
    return providerReachabilityCache;
  }

  const reachability = {
    vllmBaseUrl: env.vllmBaseUrl,
    vllmReachable: isHttpReachable(`${env.vllmBaseUrl}/models`),
    expiresAt: now + providerReachabilityCacheMs,
  };
  providerReachabilityCache = reachability;
  return reachability;
}

function detectGpu() {
  try {
    const output = execFileSync('nvidia-smi', ['--query-gpu=name,memory.total,driver_version', '--format=csv,noheader'], {
      encoding: 'utf8',
      timeout: 3000,
    }).trim();
    return { available: Boolean(output), summary: output || 'No NVIDIA GPU reported by nvidia-smi.' };
  } catch {
    return { available: false, summary: 'nvidia-smi is not available or no NVIDIA GPU is visible.' };
  }
}

function detectVersion(command: string, args: string[]) {
  try {
    return execFileSync(command, args, { encoding: 'utf8', timeout: 3000 }).trim();
  } catch {
    return undefined;
  }
}

function detectVllmInstall() {
  try {
    const output = execFileSync('python3', ['-c', 'import vllm; print(vllm.__version__)'], {
      encoding: 'utf8',
      timeout: 5000,
    }).trim();
    return { installed: true, version: `vLLM ${output}` };
  } catch {
    return { installed: false, version: undefined };
  }
}

function isHttpReachable(url: string) {
  try {
    execFileSync('curl', ['-fsS', '--max-time', '1', url], { encoding: 'utf8', timeout: 1500, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}
