import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { nanoid } from 'nanoid';
import type { RunArtifact, RunEvent, RunRecord } from '../shared/orchestration';
import { getRun, saveRun } from './db';

export type CodeSandboxRequest = {
  code: string;
  input?: unknown;
  label?: string;
};

export type CodeSandboxResult = {
  run: RunRecord;
  artifacts: RunArtifact[];
  logs: string[];
};

const maxCodeLength = 20_000;
const maxWriteLength = 100_000;
const timeoutMs = 2_000;
const blockedPatterns = [
  /\brequire\b/,
  /\bprocess\b/,
  /\bchild_process\b/,
  /\bfs\b/,
  /\bimport\s*\(/,
  /\beval\b/,
  /\bFunction\b/,
  /\bglobalThis\b/,
  /\bconstructor\b/,
];

export function executeCodeSandbox(runId: string, request: CodeSandboxRequest): CodeSandboxResult | undefined {
  const run = getRun(runId);
  if (!run) {
    return undefined;
  }
  const result = createCodeSandboxArtifacts(run, request);
  const nextRun = saveRun({
    ...run,
    artifacts: [...run.artifacts, ...result.artifacts],
    events: [
      ...run.events,
      createSandboxEvent(run.id, `Code interpreter wrote ${result.artifacts.length} sandbox artifacts.`, 'success', {
        artifactIds: result.artifacts.map((artifact) => artifact.id),
      }),
    ],
  });
  return { run: nextRun, artifacts: result.artifacts, logs: result.logs };
}

export function createCodeSandboxArtifacts(run: RunRecord, request: CodeSandboxRequest): Omit<CodeSandboxResult, 'run'> {
  const code = request.code.trim();
  if (!code) {
    throw new Error('Code is required.');
  }
  if (code.length > maxCodeLength) {
    throw new Error(`Code exceeds ${maxCodeLength} characters.`);
  }
  const blocked = blockedPatterns.find((pattern) => pattern.test(code));
  if (blocked) {
    throw new Error('Code uses a blocked capability. Use input, JSON, Math, console.log, writeText, or writeJson only.');
  }

  const createdAt = new Date().toISOString();
  const dir = join(process.cwd(), 'data', 'artifacts', run.id, 'sandbox');
  mkdirSync(dir, { recursive: true });

  const logs: string[] = [];
  const writes: Array<{ name: string; content: string; mimeType: string; kind: RunArtifact['kind'] }> = [];
  const context = vm.createContext({
    input: request.input ?? {},
    JSON,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    console: {
      log: (...items: unknown[]) => {
        logs.push(items.map((item) => stringifyValue(item)).join(' '));
      },
    },
    writeText: (name: string, content: unknown) => {
      writes.push({
        name,
        content: String(content).slice(0, maxWriteLength),
        mimeType: 'text/plain',
        kind: 'text',
      });
      return name;
    },
    writeJson: (name: string, content: unknown) => {
      writes.push({
        name,
        content: JSON.stringify(content, null, 2).slice(0, maxWriteLength),
        mimeType: 'application/json',
        kind: 'json',
      });
      return name;
    },
  });

  let result: unknown;
  try {
    result = new vm.Script(code, { filename: 'agentbuilder-sandbox.js' }).runInContext(context, { timeout: timeoutMs });
  } catch (error) {
    const artifact = writeSandboxArtifact(run.id, dir, {
      name: `${request.label ?? 'Code interpreter'} error`,
      fileName: 'sandbox-error.md',
      content: [`# Sandbox error`, '', (error as Error).message, '', '```js', code, '```'].join('\n'),
      summary: (error as Error).message,
      mimeType: 'text/markdown',
      kind: 'log',
      createdAt,
      failed: true,
    });
    return { artifacts: [artifact], logs };
  }

  const artifacts = writes.map((write, index) =>
    writeSandboxArtifact(run.id, dir, {
      name: write.name,
      fileName: `${index + 1}-${safeFileName(write.name)}${write.mimeType === 'application/json' ? '.json' : '.txt'}`,
      content: write.content,
      summary: write.content.slice(0, 240),
      mimeType: write.mimeType,
      kind: write.kind,
      createdAt,
    }),
  );

  artifacts.push(
    writeSandboxArtifact(run.id, dir, {
      name: `${request.label ?? 'Code interpreter'} result`,
      fileName: 'sandbox-result.md',
      content: [
        '# Code interpreter result',
        '',
        '## Result',
        '',
        stringifyValue(result),
        '',
        '## Logs',
        '',
        logs.length ? logs.map((line) => `- ${line}`).join('\n') : 'No logs.',
        '',
        '## Code',
        '',
        '```js',
        code,
        '```',
      ].join('\n'),
      summary: stringifyValue(result).slice(0, 240),
      mimeType: 'text/markdown',
      kind: 'log',
      createdAt,
    }),
  );

  return { artifacts, logs };
}

function writeSandboxArtifact(
  runId: string,
  dir: string,
  options: {
    name: string;
    fileName: string;
    content: string;
    summary: string;
    mimeType: string;
    kind: RunArtifact['kind'];
    createdAt: string;
    failed?: boolean;
  },
): RunArtifact {
  const path = join(dir, options.fileName);
  writeFileSync(path, options.content, 'utf8');
  return {
    id: `artifact-${nanoid(8)}`,
    runId,
    kind: options.kind,
    name: options.name,
    path,
    mimeType: options.mimeType,
    summary: options.summary,
    createdAt: options.createdAt,
    metadata: {
      surface: 'code',
      sandbox: 'code-interpreter',
      failed: options.failed ?? false,
    },
  };
}

function createSandboxEvent(runId: string, message: string, level: RunEvent['level'], data?: Record<string, unknown>): RunEvent {
  return {
    id: `event-${nanoid(8)}`,
    runId,
    timestamp: new Date().toISOString(),
    level,
    kind: 'artifact',
    message,
    data,
  };
}

function safeFileName(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'artifact';
}

function stringifyValue(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}
