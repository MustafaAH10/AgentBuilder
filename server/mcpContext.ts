import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { nanoid } from 'nanoid';
import type { GraphNode, IntegrationToolResult, McpConnection, RunArtifact } from '../shared/orchestration';

export type CapturedIntegrationContext = {
  summaries: string[];
  artifacts: RunArtifact[];
  limitations: string[];
  toolResults: IntegrationToolResult[];
};

const ignoredGlobs = ['!.git', '!node_modules', '!dist', '!data', '!coverage'];
const previewFiles = ['AGENTS.md', 'README.md', 'package.json', '.env.example'];
const mcpProtocolVersion = '2024-11-05';
const mcpRequestTimeoutMs = 2500;

type JsonRpcResponse = {
  result?: unknown;
  error?: { code?: number; message?: string; data?: unknown };
};

export type McpTool = {
  name: string;
  description?: string;
  inputSchema?: unknown;
};

type RemoteMcpDiscovery = {
  tools: McpTool[];
  protocolVersion?: string;
  serverName?: string;
  sessionId?: string;
  detail: string;
};

export type RemoteMcpToolCall = {
  tool: McpTool;
  result: unknown;
  summary: string;
};

export async function captureAgentIntegrationContext(runId: string, node: GraphNode): Promise<CapturedIntegrationContext> {
  const enabled = node.data.mcpConnections.filter((connection) => connection.enabled);
  const summaries: string[] = [];
  const artifacts: RunArtifact[] = [];
  const limitations: string[] = [];
  const toolResults: IntegrationToolResult[] = [];

  for (const connection of enabled) {
    if (connection.templateId === 'project-files' && connection.permissions.some((permission) => permission === 'read' || permission === 'search')) {
      const artifact = captureProjectFilesContext(runId, node.id, connection.name);
      artifacts.push(artifact);
      const result = createToolResult(connection, 'project.files.index', 'complete', {
        summary: `${connection.name}: indexed ${artifact.metadata?.fileCount ?? 0} local project files.`,
        detail: `Captured local project file paths and safe previews into ${artifact.path}.`,
        artifactIds: [artifact.id],
      });
      toolResults.push(result);
      summaries.push(result.summary);
      continue;
    }

    if (isAutoCallableStdioMcpConnection(connection) && connection.command?.trim()) {
      try {
        const { discovery, toolCalls } = await discoverAndCallStdioMcpTools(connection);
        const artifact = writeRemoteMcpArtifact(runId, node.id, connection, discovery);
        artifacts.push(artifact);
        const result = createToolResult(connection, 'mcp.tools.list', 'complete', {
          summary: `${connection.name}: discovered ${discovery.tools.length} local MCP tool${discovery.tools.length === 1 ? '' : 's'}.`,
          detail: discovery.detail,
          artifactIds: [artifact.id],
        });
        toolResults.push(result);
        summaries.push(result.summary);
        for (const toolCall of toolCalls) {
          const callArtifact = writeRemoteMcpToolCallArtifact(runId, node.id, connection, toolCall);
          artifacts.push(callArtifact);
          const callResult = createToolResult(connection, `mcp.tools.call:${toolCall.tool.name}`, 'complete', {
            summary: `${connection.name}: ran ${toolCall.tool.name}.`,
            detail: toolCall.summary,
            artifactIds: [callArtifact.id],
          });
          toolResults.push(callResult);
          summaries.push(`${callResult.summary} ${toolCall.summary}`);
        }
        continue;
      } catch (error) {
        const limitation = `${connection.name} could not complete local MCP tool discovery: ${(error as Error).message}`;
        const result = createToolResult(connection, 'mcp.tools.list', 'failed', {
          summary: `${connection.name}: local MCP discovery failed.`,
          detail: connection.command,
          artifactIds: [],
          limitation,
        });
        toolResults.push(result);
        summaries.push(result.summary);
        limitations.push(limitation);
        continue;
      }
    }

    if (isRemoteMcpConnection(connection) && connection.url?.trim()) {
      try {
        const discovery = await discoverRemoteMcpTools(connection);
        const artifact = writeRemoteMcpArtifact(runId, node.id, connection, discovery);
        artifacts.push(artifact);
        const result = createToolResult(connection, 'mcp.tools.list', 'complete', {
          summary: `${connection.name}: discovered ${discovery.tools.length} remote MCP tool${discovery.tools.length === 1 ? '' : 's'}.`,
          detail: discovery.detail,
          artifactIds: [artifact.id],
        });
        toolResults.push(result);
        summaries.push(result.summary);
        const toolCalls = await callApprovedRemoteMcpTools(connection, discovery);
        for (const toolCall of toolCalls) {
          const callArtifact = writeRemoteMcpToolCallArtifact(runId, node.id, connection, toolCall);
          artifacts.push(callArtifact);
          const callResult = createToolResult(connection, `mcp.tools.call:${toolCall.tool.name}`, 'complete', {
            summary: `${connection.name}: ran ${toolCall.tool.name}.`,
            detail: toolCall.summary,
            artifactIds: [callArtifact.id],
          });
          toolResults.push(callResult);
          summaries.push(`${callResult.summary} ${toolCall.summary}`);
        }
        continue;
      } catch (error) {
        const limitation = `${connection.name} could not complete MCP tool discovery: ${(error as Error).message}`;
        const result = createToolResult(connection, 'mcp.tools.list', 'failed', {
          summary: `${connection.name}: remote MCP discovery failed.`,
          detail: connection.url,
          artifactIds: [],
          limitation,
        });
        toolResults.push(result);
        summaries.push(result.summary);
        limitations.push(limitation);
        continue;
      }
    }

    const limitation = `${connection.name} is enabled, but automatic local MCP execution is limited to read/search-only tools. Write/execute integrations still require the future full MCP client and approval layer.`;
    const result = createToolResult(connection, `${connection.category}.mcp.pending`, 'skipped', {
      summary: `${connection.name}: integration enabled but no executable tool ran.`,
      detail: `${connection.kind.toUpperCase()} integration metadata was passed to the agent prompt for planning.`,
      artifactIds: [],
      limitation,
    });
    toolResults.push(result);
    summaries.push(result.summary);
    limitations.push(limitation);
  }

  return { summaries, artifacts, limitations, toolResults };
}

function createToolResult(
  connection: McpConnection,
  toolName: string,
  status: IntegrationToolResult['status'],
  result: Pick<IntegrationToolResult, 'summary' | 'detail' | 'artifactIds' | 'limitation'>,
): IntegrationToolResult {
  return {
    id: `integration-tool-${nanoid(8)}`,
    connectionId: connection.id,
    templateId: connection.templateId,
    connectionName: connection.name,
    toolName,
    status,
    ...result,
  };
}

function captureProjectFilesContext(runId: string, nodeId: string, connectionName: string): RunArtifact {
  const cwd = process.cwd();
  const files = listProjectFiles(cwd).slice(0, 120);
  const previews = previewFiles
    .filter((file) => files.includes(file) && existsSync(resolve(cwd, file)))
    .map((file) => {
      const content = readFileSync(resolve(cwd, file), 'utf8').slice(0, 1800);
      return `## ${file}\n\n${content}`;
    });
  const body = [
    `# ${connectionName} context`,
    '',
    `Captured ${files.length} local project file paths for agent ${nodeId}.`,
    '',
    '## File index',
    '',
    files.map((file) => `- ${file}`).join('\n') || '- No files found.',
    '',
    previews.length ? previews.join('\n\n') : 'No preview files were available.',
  ].join('\n');

  const dir = join(cwd, 'data', 'artifacts', runId);
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${nodeId}-project-files-context-${nanoid(6)}.md`);
  writeFileSync(path, body, 'utf8');
  return {
    id: `artifact-${nanoid(8)}`,
    runId,
    nodeId,
    kind: 'text',
    name: `${connectionName} context`,
    path,
    mimeType: 'text/markdown',
    summary: `Captured ${files.length} local project file paths for ${nodeId}.`,
    createdAt: new Date().toISOString(),
    metadata: {
      surface: 'integration-context',
      integration: 'project-files',
      toolName: 'project.files.index',
      fileCount: files.length,
      root: relative(cwd, cwd) || '.',
    },
  };
}

async function discoverRemoteMcpTools(connection: McpConnection): Promise<RemoteMcpDiscovery> {
  if (!connection.url?.trim()) {
    throw new Error('Remote MCP URL is missing.');
  }

  const initialize = await postJsonRpc(connection.url, {
    jsonrpc: '2.0',
    id: `agentbuilder-init-${nanoid(6)}`,
    method: 'initialize',
    params: {
      protocolVersion: mcpProtocolVersion,
      capabilities: {},
      clientInfo: {
        name: 'AgentBuilder',
        version: '0.1.0',
      },
    },
  });

  await postJsonRpc(connection.url, {
    jsonrpc: '2.0',
    method: 'notifications/initialized',
    params: {},
  }, initialize.sessionId);

  const listed = await postJsonRpc(connection.url, {
    jsonrpc: '2.0',
    id: `agentbuilder-tools-${nanoid(6)}`,
    method: 'tools/list',
    params: {},
  }, initialize.sessionId);

  const tools = extractMcpTools(listed.body.result);
  const initializeResult = asRecord(initialize.body.result);
  const serverInfo = asRecord(initializeResult?.serverInfo);
  return {
    tools,
    protocolVersion: typeof initializeResult?.protocolVersion === 'string' ? initializeResult.protocolVersion : undefined,
    serverName: typeof serverInfo?.name === 'string' ? serverInfo.name : undefined,
    sessionId: listed.sessionId ?? initialize.sessionId,
    detail: `${connection.url}: initialized${serverInfo?.name ? ` ${String(serverInfo.name)}` : ''} and listed ${tools.length} tool${tools.length === 1 ? '' : 's'}.`,
  };
}

async function callApprovedRemoteMcpTools(connection: McpConnection, discovery: RemoteMcpDiscovery): Promise<RemoteMcpToolCall[]> {
  if (!connection.url?.trim() || !connection.permissions.some((permission) => permission === 'read' || permission === 'search')) {
    return [];
  }
  if (connection.permissions.some((permission) => permission === 'write' || permission === 'execute')) {
    return [];
  }

  const callableTools = discovery.tools.filter(canCallWithEmptyInput).slice(0, 2);
  const calls: RemoteMcpToolCall[] = [];
  for (const tool of callableTools) {
    const called = await postJsonRpc(connection.url, {
      jsonrpc: '2.0',
      id: `agentbuilder-call-${nanoid(6)}`,
      method: 'tools/call',
      params: {
        name: tool.name,
        arguments: {},
      },
    }, discovery.sessionId);
    calls.push({
      tool,
      result: called.body.result,
      summary: summarizeToolCallResult(called.body.result),
    });
  }
  return calls;
}

export async function invokeRemoteMcpTool(
  connection: McpConnection,
  toolName: string,
  args: Record<string, unknown> = {},
): Promise<RemoteMcpToolCall> {
  if (!connection.enabled) {
    throw new Error(`${connection.name} is disabled.`);
  }
  if (!isRemoteMcpConnection(connection) || !connection.url?.trim()) {
    throw new Error(`${connection.name} is not a remote HTTP/SSE MCP connection.`);
  }
  if (!connection.permissions.some((permission) => permission === 'read' || permission === 'search')) {
    throw new Error(`${connection.name} does not allow read/search tool calls.`);
  }
  if (connection.permissions.some((permission) => permission === 'write' || permission === 'execute')) {
    throw new Error(`${connection.name} has write/execute permission and is not eligible for automatic model-requested calls.`);
  }

  const discovery = await discoverRemoteMcpTools(connection);
  const tool = discovery.tools.find((item) => item.name === toolName);
  if (!tool) {
    throw new Error(`${connection.name} does not expose tool ${toolName}.`);
  }
  const missing = requiredSchemaKeys(tool).filter((key) => !(key in args));
  if (missing.length) {
    throw new Error(`${toolName} is missing required argument${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}.`);
  }

  const called = await postJsonRpc(connection.url, {
    jsonrpc: '2.0',
    id: `agentbuilder-call-${nanoid(6)}`,
    method: 'tools/call',
    params: {
      name: tool.name,
      arguments: args,
    },
  }, discovery.sessionId);
  return {
    tool,
    result: called.body.result,
    summary: summarizeToolCallResult(called.body.result),
  };
}

export async function invokeMcpTool(
  connection: McpConnection,
  toolName: string,
  args: Record<string, unknown> = {},
): Promise<RemoteMcpToolCall> {
  if (isRemoteMcpConnection(connection)) {
    return invokeRemoteMcpTool(connection, toolName, args);
  }
  if (!connection.enabled) {
    throw new Error(`${connection.name} is disabled.`);
  }
  if (!isAutoCallableStdioMcpConnection(connection)) {
    throw new Error(`${connection.name} is not eligible for automatic read/search MCP calls.`);
  }

  const session = createStdioMcpSession(connection);
  try {
    const discovery = await session.discover();
    const tool = discovery.tools.find((item) => item.name === toolName);
    if (!tool) {
      throw new Error(`${connection.name} does not expose tool ${toolName}.`);
    }
    const missing = requiredSchemaKeys(tool).filter((key) => !(key in args));
    if (missing.length) {
      throw new Error(`${toolName} is missing required argument${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}.`);
    }
    return session.callTool(tool, args);
  } finally {
    session.close();
  }
}

function isRemoteMcpConnection(connection: McpConnection) {
  return connection.kind === 'http' || connection.kind === 'sse';
}

function isAutoCallableStdioMcpConnection(connection: McpConnection) {
  return connection.kind === 'stdio'
    && connection.permissions.some((permission) => permission === 'read' || permission === 'search')
    && !connection.permissions.some((permission) => permission === 'write' || permission === 'execute');
}

async function discoverAndCallStdioMcpTools(connection: McpConnection): Promise<{
  discovery: RemoteMcpDiscovery;
  toolCalls: RemoteMcpToolCall[];
}> {
  const session = createStdioMcpSession(connection);
  try {
    const discovery = await session.discover();
    const callableTools = discovery.tools.filter(canCallWithEmptyInput).slice(0, 2);
    const toolCalls: RemoteMcpToolCall[] = [];
    for (const tool of callableTools) {
      toolCalls.push(await session.callTool(tool, {}));
    }
    return { discovery, toolCalls };
  } finally {
    session.close();
  }
}

function createStdioMcpSession(connection: McpConnection) {
  if (!connection.command?.trim()) {
    throw new Error('Local MCP command is missing.');
  }

  const child = spawn(connection.command, {
    cwd: process.cwd(),
    env: process.env,
    shell: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  let closed = false;
  const waiters = new Map<string, {
    resolve: (response: JsonRpcResponse) => void;
    reject: (error: Error) => void;
    timeout: NodeJS.Timeout;
  }>();

  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdout += chunk;
    const messages = readStdioMessages();
    for (const message of messages) {
      const id = typeof message.id === 'string' || typeof message.id === 'number' ? String(message.id) : undefined;
      if (!id) {
        continue;
      }
      const waiter = waiters.get(id);
      if (!waiter) {
        continue;
      }
      waiters.delete(id);
      clearTimeout(waiter.timeout);
      if (message.error) {
        waiter.reject(new Error(message.error.message ?? `JSON-RPC error ${message.error.code ?? 'unknown'}`));
      } else {
        waiter.resolve(message);
      }
    }
  });
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  child.on('close', () => {
    closed = true;
    const error = new Error(`${connection.name} local MCP command exited before completing the request.${stderr.trim() ? ` ${stderr.trim().slice(0, 240)}` : ''}`);
    for (const [id, waiter] of waiters) {
      waiters.delete(id);
      clearTimeout(waiter.timeout);
      waiter.reject(error);
    }
  });

  function readStdioMessages(): Array<JsonRpcResponse & { id?: string | number }> {
    const messages: Array<JsonRpcResponse & { id?: string | number }> = [];
    while (stdout.length) {
      if (stdout.startsWith('Content-Length:')) {
        const headerEnd = stdout.indexOf('\r\n\r\n');
        if (headerEnd === -1) {
          break;
        }
        const header = stdout.slice(0, headerEnd);
        const lengthMatch = /Content-Length:\s*(\d+)/i.exec(header);
        if (!lengthMatch) {
          stdout = stdout.slice(headerEnd + 4);
          continue;
        }
        const length = Number(lengthMatch[1]);
        const bodyStart = headerEnd + 4;
        if (stdout.length < bodyStart + length) {
          break;
        }
        const body = stdout.slice(bodyStart, bodyStart + length);
        stdout = stdout.slice(bodyStart + length);
        messages.push(JSON.parse(body) as JsonRpcResponse & { id?: string | number });
        continue;
      }

      const lineEnd = stdout.indexOf('\n');
      if (lineEnd === -1) {
        break;
      }
      const line = stdout.slice(0, lineEnd).trim();
      stdout = stdout.slice(lineEnd + 1);
      if (!line) {
        continue;
      }
      messages.push(JSON.parse(line) as JsonRpcResponse & { id?: string | number });
    }
    return messages;
  }

  async function request(method: string, params: Record<string, unknown> = {}) {
    if (closed || child.exitCode !== null) {
      throw new Error(`${connection.name} local MCP command is not running.`);
    }
    const id = `agentbuilder-stdio-${nanoid(6)}`;
    const response = await new Promise<JsonRpcResponse>((resolve, reject) => {
      const timeout = setTimeout(() => {
        waiters.delete(id);
        reject(new Error(`Timed out after ${mcpRequestTimeoutMs}ms`));
      }, mcpRequestTimeoutMs);
      waiters.set(id, { resolve, reject, timeout });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
    return response;
  }

  function notify(method: string, params: Record<string, unknown> = {}) {
    if (!closed && child.exitCode === null) {
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
    }
  }

  return {
    async discover(): Promise<RemoteMcpDiscovery> {
      const initialize = await request('initialize', {
        protocolVersion: mcpProtocolVersion,
        capabilities: {},
        clientInfo: {
          name: 'AgentBuilder',
          version: '0.1.0',
        },
      });
      notify('notifications/initialized');
      const listed = await request('tools/list');
      const tools = extractMcpTools(listed.result);
      const initializeResult = asRecord(initialize.result);
      const serverInfo = asRecord(initializeResult?.serverInfo);
      return {
        tools,
        protocolVersion: typeof initializeResult?.protocolVersion === 'string' ? initializeResult.protocolVersion : undefined,
        serverName: typeof serverInfo?.name === 'string' ? serverInfo.name : undefined,
        detail: `${connection.command}: initialized${serverInfo?.name ? ` ${String(serverInfo.name)}` : ''} and listed ${tools.length} tool${tools.length === 1 ? '' : 's'}.`,
      };
    },
    async callTool(tool: McpTool, args: Record<string, unknown>): Promise<RemoteMcpToolCall> {
      const called = await request('tools/call', {
        name: tool.name,
        arguments: args,
      });
      return {
        tool,
        result: called.result,
        summary: summarizeToolCallResult(called.result),
      };
    },
    close() {
      closeStdioSession(child);
    },
  };
}

function closeStdioSession(child: ChildProcessWithoutNullStreams) {
  if (child.exitCode !== null) {
    return;
  }
  child.stdin.end();
  child.kill();
}

function canCallWithEmptyInput(tool: McpTool) {
  const schema = asRecord(tool.inputSchema);
  if (!schema) {
    return true;
  }
  return requiredSchemaKeys(tool).length === 0;
}

function requiredSchemaKeys(tool: McpTool) {
  const schema = asRecord(tool.inputSchema);
  const required = Array.isArray(schema?.required) ? schema.required : [];
  return required.filter((item): item is string => typeof item === 'string');
}

async function postJsonRpc(url: string, payload: Record<string, unknown>, sessionId?: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), mcpRequestTimeoutMs);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
        ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}),
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} from ${url}`);
    }
    const body = parseJsonRpcBody(await response.text());
    if (body.error) {
      throw new Error(body.error.message ?? `JSON-RPC error ${body.error.code ?? 'unknown'}`);
    }
    return {
      body,
      sessionId: response.headers.get('mcp-session-id') ?? response.headers.get('Mcp-Session-Id') ?? sessionId,
    };
  } catch (error) {
    if ((error as Error).name === 'AbortError') {
      throw new Error(`Timed out after ${mcpRequestTimeoutMs}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function parseJsonRpcBody(text: string): JsonRpcResponse {
  const trimmed = text.trim();
  if (!trimmed) {
    return {};
  }
  if (trimmed.startsWith('event:') || trimmed.startsWith('data:')) {
    const dataLine = trimmed
      .split(/\r?\n/)
      .find((line) => line.startsWith('data:'));
    if (!dataLine) {
      return {};
    }
    return JSON.parse(dataLine.replace(/^data:\s?/, '')) as JsonRpcResponse;
  }
  return JSON.parse(trimmed) as JsonRpcResponse;
}

function extractMcpTools(result: unknown): McpTool[] {
  const record = asRecord(result);
  const tools = Array.isArray(record?.tools) ? record.tools : [];
  return tools
    .map((tool): McpTool | undefined => {
      const item = asRecord(tool);
      if (!item || typeof item.name !== 'string') {
        return undefined;
      }
      return {
        name: item.name,
        description: typeof item.description === 'string' ? item.description : undefined,
        inputSchema: item.inputSchema,
      };
    })
    .filter((tool): tool is McpTool => Boolean(tool));
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

function writeRemoteMcpArtifact(
  runId: string,
  nodeId: string,
  connection: McpConnection,
  discovery: RemoteMcpDiscovery,
): RunArtifact {
  const cwd = process.cwd();
  const dir = join(cwd, 'data', 'artifacts', runId);
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${nodeId}-mcp-tools-${nanoid(6)}.json`);
  const body = {
    connection: {
      id: connection.id,
      name: connection.name,
      kind: connection.kind,
      url: connection.url,
      permissions: connection.permissions,
    },
    protocolVersion: discovery.protocolVersion,
    serverName: discovery.serverName,
    tools: discovery.tools,
  };
  writeFileSync(path, `${JSON.stringify(body, null, 2)}\n`, 'utf8');
  return {
    id: `artifact-${nanoid(8)}`,
    runId,
    nodeId,
    kind: 'json',
    name: `${connection.name} MCP tools`,
    path,
    mimeType: 'application/json',
    summary: `Discovered ${discovery.tools.length} tool${discovery.tools.length === 1 ? '' : 's'} from ${connection.name}.`,
    createdAt: new Date().toISOString(),
    metadata: {
      surface: 'integration-context',
      integration: connection.templateId ?? connection.id,
      toolName: 'mcp.tools.list',
      toolCount: discovery.tools.length,
      url: connection.url,
    },
  };
}

function writeRemoteMcpToolCallArtifact(
  runId: string,
  nodeId: string,
  connection: McpConnection,
  toolCall: RemoteMcpToolCall,
): RunArtifact {
  const cwd = process.cwd();
  const dir = join(cwd, 'data', 'artifacts', runId);
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${nodeId}-mcp-tool-call-${safeFilePart(toolCall.tool.name)}-${nanoid(6)}.json`);
  const body = {
    connection: {
      id: connection.id,
      name: connection.name,
      kind: connection.kind,
      url: connection.url,
    },
    tool: toolCall.tool,
    arguments: {},
    result: toolCall.result,
    summary: toolCall.summary,
  };
  writeFileSync(path, `${JSON.stringify(body, null, 2)}\n`, 'utf8');
  return {
    id: `artifact-${nanoid(8)}`,
    runId,
    nodeId,
    kind: 'json',
    name: `${connection.name} ${toolCall.tool.name} result`,
    path,
    mimeType: 'application/json',
    summary: toolCall.summary,
    createdAt: new Date().toISOString(),
    metadata: {
      surface: 'integration-context',
      integration: connection.templateId ?? connection.id,
      toolName: `mcp.tools.call:${toolCall.tool.name}`,
      url: connection.url,
    },
  };
}

function summarizeToolCallResult(result: unknown) {
  const record = asRecord(result);
  const content = Array.isArray(record?.content) ? record.content : [];
  const text = content
    .map((item) => {
      const contentItem = asRecord(item);
      return typeof contentItem?.text === 'string' ? contentItem.text : undefined;
    })
    .filter((item): item is string => Boolean(item))
    .join('\n')
    .trim();
  if (text) {
    return text.slice(0, 320);
  }
  const structured = record?.structuredContent ?? record;
  return (JSON.stringify(structured ?? result) ?? 'Tool returned no content.').slice(0, 320);
}

function safeFilePart(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'tool';
}

function listProjectFiles(cwd: string): string[] {
  try {
    const output = execFileSync('rg', ['--files', '--hidden', ...ignoredGlobs.map((glob) => ['-g', glob]).flat()], {
      cwd,
      encoding: 'utf8',
      timeout: 2000,
      maxBuffer: 1_000_000,
    });
    return output
      .split(/\r?\n/)
      .map((file) => file.trim())
      .filter(Boolean)
      .filter((file) => !file.startsWith('data/artifacts/'));
  } catch {
    return previewFiles.filter((file) => existsSync(resolve(cwd, file)));
  }
}
