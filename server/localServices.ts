import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { invalidateSetupStatusCache } from './config';

type ManagedService = {
  id: 'install-vllm' | 'serve-vllm';
  label: string;
  command: string;
  status: 'idle' | 'running' | 'complete' | 'failed';
  startedAt?: string;
  finishedAt?: string;
  exitCode?: number | null;
  logs: string[];
  process?: ChildProcessWithoutNullStreams;
};

const services = new Map<ManagedService['id'], ManagedService>();
const maxLogLines = 80;

const serviceSpecs: Record<ManagedService['id'], Pick<ManagedService, 'id' | 'label' | 'command'>> = {
  'install-vllm': {
    id: 'install-vllm',
    label: 'Install vLLM',
    command: 'npm run setup:vllm',
  },
  'serve-vllm': {
    id: 'serve-vllm',
    label: 'Start vLLM',
    command: 'npm run serve:vllm',
  },
};

export type ServiceState = Omit<ManagedService, 'process'>;

export function listServiceStates(): ServiceState[] {
  return (Object.keys(serviceSpecs) as ManagedService['id'][]).map((id) => serialize(getOrCreateService(id)));
}

export function getServiceState(id: ManagedService['id']): ServiceState {
  return serialize(getOrCreateService(id));
}

export function startService(id: ManagedService['id']): ServiceState {
  invalidateSetupStatusCache();
  const service = getOrCreateService(id);
  if (service.status === 'running') {
    return serialize(service);
  }
  if (id === 'install-vllm' && isVllmInstalled()) {
    service.status = 'complete';
    service.finishedAt = new Date().toISOString();
    pushLog(service, 'vLLM is already installed; no install needed.');
    return serialize(service);
  }

  const child = spawn('npm', ['run', id === 'install-vllm' ? 'setup:vllm' : 'serve:vllm'], {
    cwd: process.cwd(),
    env: process.env,
  });

  service.process = child;
  service.status = 'running';
  service.startedAt = new Date().toISOString();
  service.finishedAt = undefined;
  service.exitCode = undefined;
  service.logs = [`$ ${service.command}`];

  child.stdout.on('data', (chunk) => pushLog(service, chunk.toString()));
  child.stderr.on('data', (chunk) => pushLog(service, chunk.toString()));
  child.on('error', (error) => {
    invalidateSetupStatusCache();
    service.status = 'failed';
    service.finishedAt = new Date().toISOString();
    pushLog(service, error.message);
  });
  child.on('exit', (code) => {
    invalidateSetupStatusCache();
    service.process = undefined;
    service.exitCode = code;
    service.finishedAt = new Date().toISOString();
    service.status = code === 0 ? 'complete' : 'failed';
    pushLog(service, `Process exited with code ${code ?? 'unknown'}.`);
  });

  return serialize(service);
}

export function stopService(id: ManagedService['id']): ServiceState {
  invalidateSetupStatusCache();
  const service = getOrCreateService(id);
  if (service.process && service.status === 'running') {
    service.process.kill('SIGTERM');
    pushLog(service, 'Stop requested.');
  }
  if (id === 'serve-vllm' && !service.process && isVllmReachable()) {
    const stopped = stopExternalVllm();
    pushLog(service, stopped ? 'Stop requested for external vLLM server.' : 'vLLM is reachable, but no managed process was found to stop.');
    if (stopped) {
      service.status = 'idle';
      service.finishedAt = new Date().toISOString();
    }
  }
  return serialize(service);
}

function getOrCreateService(id: ManagedService['id']) {
  const existing = services.get(id);
  if (existing) {
    return existing;
  }
  const service: ManagedService = { ...serviceSpecs[id], status: initialStatus(id), logs: initialLogs(id) };
  services.set(id, service);
  return service;
}

function initialStatus(id: ManagedService['id']): ManagedService['status'] {
  if (id === 'install-vllm' && isVllmInstalled()) {
    return 'complete';
  }
  if (id === 'serve-vllm' && isVllmReachable()) {
    return 'running';
  }
  return 'idle';
}

function initialLogs(id: ManagedService['id']) {
  if (id === 'install-vllm' && isVllmInstalled()) {
    return ['vLLM is already installed for system Python or the local virtualenv.'];
  }
  if (id === 'serve-vllm' && isVllmReachable()) {
    return ['vLLM is already reachable at the configured local endpoint.'];
  }
  return [];
}

function pushLog(service: ManagedService, text: string) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter(Boolean);
  service.logs.push(...lines);
  if (service.logs.length > maxLogLines) {
    service.logs.splice(0, service.logs.length - maxLogLines);
  }
}

function serialize(service: ManagedService): ServiceState {
  if (!service.process && service.id === 'serve-vllm' && isVllmReachable()) {
    service.status = 'running';
    if (!service.logs.length) {
      service.logs = ['vLLM is already reachable at the configured local endpoint.'];
    }
  }
  return {
    id: service.id,
    label: service.label,
    command: service.command,
    status: service.status,
    startedAt: service.startedAt,
    finishedAt: service.finishedAt,
    exitCode: service.exitCode,
    logs: [...service.logs],
  };
}

function isVllmInstalled() {
  if (existsSync('.venv-vllm/bin/python')) {
    return true;
  }
  try {
    execFileSync('python3', ['-c', 'import vllm'], { stdio: 'ignore', timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

function isVllmReachable() {
  const baseUrl = process.env.VLLM_BASE_URL ?? 'http://127.0.0.1:8000/v1';
  try {
    execFileSync('curl', ['-fsS', '--max-time', '1', `${baseUrl}/models`], { stdio: 'ignore', timeout: 1500 });
    return true;
  } catch {
    return false;
  }
}

function stopExternalVllm() {
  const port = process.env.VLLM_PORT ?? '8000';
  const patterns = [
    `vllm.entrypoints.openai.api_server.*--port ${port}`,
    'bash scripts/serve-vllm.sh',
    'npm run serve:vllm',
  ];
  const pids = new Set<number>();
  for (const pattern of patterns) {
    try {
      const output = execFileSync('pgrep', ['-f', pattern], { encoding: 'utf8', timeout: 2000 }).trim();
      for (const line of output.split(/\r?\n/)) {
        const pid = Number(line.trim());
        if (Number.isInteger(pid) && pid > 1 && pid !== process.pid) {
          pids.add(pid);
        }
      }
    } catch {
      // No matching process for this pattern.
    }
  }

  for (const pid of [...pids].sort((left, right) => right - left)) {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // Process may have exited between discovery and signal delivery.
    }
  }
  return pids.size > 0;
}
