import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { nanoid } from 'nanoid';
import type { AgentData, AgentToolId, IntegrationToolResult, McpConnection, RunArtifact, RunRecord } from '../shared/orchestration';
import { createCodeSandboxArtifacts } from './codeSandbox';
import { createImageCanvasArtifact } from './imageCanvas';
import { invokeMcpTool } from './mcpContext';

export type AgentToolRequest = {
  tool: 'memory.recall' | 'output.note' | 'code.run' | 'output.canvas' | 'mcp.call';
  arguments?: Record<string, unknown>;
};

export type AgentToolLoopResult = {
  requests: AgentToolRequest[];
  observations: string[];
  artifacts: RunArtifact[];
  toolResults: IntegrationToolResult[];
  limitations: string[];
};

type ToolRequestEnvelope = {
  agentbuilderToolRequests?: unknown;
};

export function extractAgentToolRequests(text: string): AgentToolRequest[] {
  const candidates = extractJsonCandidates(text);
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as ToolRequestEnvelope | AgentToolRequest[];
      const rawRequests = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.agentbuilderToolRequests)
          ? parsed.agentbuilderToolRequests
          : [];
      const requests = rawRequests
        .map(parseToolRequest)
        .filter((request): request is AgentToolRequest => Boolean(request));
      if (requests.length) {
        return requests.slice(0, 6);
      }
    } catch {
      continue;
    }
  }
  return [];
}

export async function executeAgentToolRequests(options: {
  runId: string;
  nodeId: string;
  agent: AgentData;
  goal: string;
  providerText: string;
  memorySummaries: string[];
  mcpConnections?: McpConnection[];
  approvedTools?: AgentToolId[];
}): Promise<AgentToolLoopResult> {
  const requests = extractAgentToolRequests(options.providerText);
  const approvedTools = new Set(options.approvedTools ?? options.agent.approvedTools ?? ['memory.recall', 'output.note']);
  const observations: string[] = [];
  const artifacts: RunArtifact[] = [];
  const toolResults: IntegrationToolResult[] = [];
  const limitations: string[] = [];

  for (const request of requests) {
    if (!approvedTools.has(request.tool)) {
      const limitation = `${request.tool} is not approved for ${options.agent.label}.`;
      limitations.push(limitation);
      toolResults.push(createToolResult(request.tool, 'failed', limitation, [], limitation));
      continue;
    }

    if (request.tool === 'memory.recall') {
      const observation = recallMemory(options.memorySummaries, request.arguments);
      observations.push(observation);
      const artifact = writeToolArtifact(options.runId, options.nodeId, request.tool, {
        agent: { label: options.agent.label, role: options.agent.role },
        request,
        observation,
      }, 'Memory recall');
      artifacts.push(artifact);
      toolResults.push(createToolResult(request.tool, 'complete', observation, [artifact.id]));
      continue;
    }

    if (request.tool === 'output.note') {
      const note = createOutputNote(request.arguments);
      const artifact = writeToolArtifact(options.runId, options.nodeId, request.tool, {
        agent: { label: options.agent.label, role: options.agent.role },
        request,
        note,
      }, note.title);
      artifacts.push(artifact);
      observations.push(`Created output note "${note.title}" as artifact ${artifact.id}.`);
      toolResults.push(createToolResult(request.tool, 'complete', note.summary, [artifact.id]));
      continue;
    }

    if (request.tool === 'code.run') {
      try {
        const code = typeof request.arguments?.code === 'string' ? request.arguments.code : '';
        const label = typeof request.arguments?.label === 'string' ? request.arguments.label : `${options.agent.label} code`;
        const result = createCodeSandboxArtifacts(createToolRun(options.runId, options.goal), {
          code,
          input: request.arguments?.input,
          label,
        });
        const sandboxArtifacts = result.artifacts.map((artifact) => ({ ...artifact, nodeId: options.nodeId }));
        artifacts.push(...sandboxArtifacts);
        const observation = [
          `Code sandbox ran ${label}.`,
          result.logs.length ? `Logs:\n${result.logs.map((line) => `- ${line}`).join('\n')}` : 'No logs.',
          `Artifacts: ${sandboxArtifacts.map((artifact) => artifact.id).join(', ')}`,
        ].join('\n');
        observations.push(observation);
        toolResults.push(createToolResult(request.tool, 'complete', observation, sandboxArtifacts.map((artifact) => artifact.id)));
      } catch (error) {
        const limitation = `code.run failed: ${(error as Error).message}`;
        limitations.push(limitation);
        toolResults.push(createToolResult(request.tool, 'failed', limitation, [], limitation));
      }
      continue;
    }

    if (request.tool === 'output.canvas') {
      try {
        const prompt = typeof request.arguments?.prompt === 'string' ? request.arguments.prompt : '';
        const title = typeof request.arguments?.title === 'string' ? request.arguments.title : `${options.agent.label} canvas`;
        const artifact = {
          ...createImageCanvasArtifact(createToolRun(options.runId, options.goal), { prompt, title }),
          nodeId: options.nodeId,
        };
        artifacts.push(artifact);
        const observation = `Created output canvas "${artifact.name}" as artifact ${artifact.id}.`;
        observations.push(observation);
        toolResults.push(createToolResult(request.tool, 'complete', observation, [artifact.id]));
      } catch (error) {
        const limitation = `output.canvas failed: ${(error as Error).message}`;
        limitations.push(limitation);
        toolResults.push(createToolResult(request.tool, 'failed', limitation, [], limitation));
      }
      continue;
    }

    if (request.tool === 'mcp.call') {
      const connectionRef = typeof request.arguments?.connectionId === 'string'
        ? request.arguments.connectionId
        : typeof request.arguments?.connectionName === 'string'
          ? request.arguments.connectionName
          : '';
      const toolName = typeof request.arguments?.toolName === 'string' ? request.arguments.toolName : '';
      const toolArgs = request.arguments?.arguments && typeof request.arguments.arguments === 'object' && !Array.isArray(request.arguments.arguments)
        ? request.arguments.arguments as Record<string, unknown>
        : {};
      const connection = (options.mcpConnections ?? []).find((item) => item.id === connectionRef || item.name === connectionRef);
      if (!connection) {
        const limitation = `mcp.call failed: no enabled connection matched ${connectionRef || 'the requested connection'}.`;
        limitations.push(limitation);
        toolResults.push(createToolResult(request.tool, 'failed', limitation, [], limitation));
        continue;
      }
      try {
        const call = await invokeMcpTool(connection, toolName, toolArgs);
        const artifact = writeToolArtifact(options.runId, options.nodeId, request.tool, {
          agent: { label: options.agent.label, role: options.agent.role },
          connection: {
            id: connection.id,
            name: connection.name,
            templateId: connection.templateId,
            kind: connection.kind,
          },
          request,
          tool: call.tool,
          result: call.result,
          summary: call.summary,
        }, `${connection.name} ${call.tool.name}`);
        artifacts.push(artifact);
        const observation = `${connection.name} ran ${call.tool.name}: ${call.summary}`;
        observations.push(observation);
        toolResults.push(createToolResult(request.tool, 'complete', observation, [artifact.id], undefined, connection));
      } catch (error) {
        const limitation = `mcp.call failed: ${(error as Error).message}`;
        limitations.push(limitation);
        toolResults.push(createToolResult(request.tool, 'failed', limitation, [], limitation, connection));
      }
      continue;
    }

    limitations.push(`Tool ${String((request as { tool?: unknown }).tool)} is not approved for this workflow.`);
  }

  return { requests, observations, artifacts, toolResults, limitations };
}

function extractJsonCandidates(text: string) {
  const fenced = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map((match) => match[1]?.trim()).filter(Boolean) as string[];
  const objectStart = text.indexOf('{');
  const objectEnd = text.lastIndexOf('}');
  const inlineObject = objectStart >= 0 && objectEnd > objectStart ? [text.slice(objectStart, objectEnd + 1)] : [];
  const arrayStart = text.indexOf('[');
  const arrayEnd = text.lastIndexOf(']');
  const inlineArray = arrayStart >= 0 && arrayEnd > arrayStart ? [text.slice(arrayStart, arrayEnd + 1)] : [];
  return [...fenced, ...inlineObject, ...inlineArray];
}

function parseToolRequest(value: unknown): AgentToolRequest | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (record.tool !== 'memory.recall' && record.tool !== 'output.note' && record.tool !== 'code.run' && record.tool !== 'output.canvas' && record.tool !== 'mcp.call') {
    return undefined;
  }
  return {
    tool: record.tool,
    arguments: record.arguments && typeof record.arguments === 'object' && !Array.isArray(record.arguments)
      ? (record.arguments as Record<string, unknown>)
      : {},
  };
}

function recallMemory(memorySummaries: string[], args: Record<string, unknown> = {}) {
  const query = typeof args.query === 'string' ? args.query.toLowerCase() : '';
  const matches = query
    ? memorySummaries.filter((summary) => summary.toLowerCase().includes(query)).slice(0, 5)
    : memorySummaries.slice(0, 5);
  const recalled = matches.length ? matches : memorySummaries.slice(0, 5);
  return recalled.length
    ? `Memory recall${query ? ` for "${args.query}"` : ''}:\n${recalled.map((summary) => `- ${summary}`).join('\n')}`
    : 'Memory recall found no attached local memory summaries.';
}

function createOutputNote(args: Record<string, unknown> = {}) {
  const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim().slice(0, 80) : 'Agent note';
  const content = typeof args.content === 'string' && args.content.trim() ? args.content.trim() : 'No note content was provided.';
  return {
    title,
    content,
    summary: content.slice(0, 240),
  };
}

function writeToolArtifact(
  runId: string,
  nodeId: string,
  toolName: AgentToolRequest['tool'],
  body: Record<string, unknown>,
  label: string,
): RunArtifact {
  const dir = join(process.cwd(), 'data', 'artifacts', runId);
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${nodeId}-${toolName.replace('.', '-')}-${nanoid(6)}.json`);
  writeFileSync(path, `${JSON.stringify(body, null, 2)}\n`, 'utf8');
  return {
    id: `artifact-${nanoid(8)}`,
    runId,
    nodeId,
    kind: 'json',
    name: `${label} tool result`,
    path,
    mimeType: 'application/json',
    summary: `${toolName} completed for ${nodeId}.`,
    createdAt: new Date().toISOString(),
    metadata: {
      surface: 'tool-loop',
      toolName,
    },
  };
}

function createToolResult(
  toolName: AgentToolRequest['tool'],
  status: IntegrationToolResult['status'],
  summary: string,
  artifactIds: string[],
  limitation?: string,
  connection?: McpConnection,
): IntegrationToolResult {
  return {
    id: `agent-tool-${nanoid(8)}`,
    connectionId: connection?.id ?? 'agentbuilder-local-tools',
    templateId: connection?.templateId ?? 'agentbuilder-local-tools',
    connectionName: connection?.name ?? 'AgentBuilder local tools',
    toolName,
    status,
    summary,
    detail: summary,
    artifactIds,
    limitation,
  };
}

function createToolRun(runId: string, goal: string): RunRecord {
  return {
    id: runId,
    workspaceId: 'local',
    goal,
    status: 'running',
    executionMode: 'real',
    startedAt: new Date().toISOString(),
    events: [],
    artifacts: [],
    memoryWrites: [],
    errors: [],
  };
}
