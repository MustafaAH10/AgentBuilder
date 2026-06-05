import type { AgentData, McpConnection } from '../shared/orchestration';
import type { ProviderRequest, ProviderResult } from './providerAdapters';
import { executeAgentToolRequests, extractAgentToolRequests } from './toolLoop';

export type ProviderToolLoopOptions = {
  runId: string;
  nodeId: string;
  agent: AgentData;
  request: ProviderRequest;
  mcpConnections?: McpConnection[];
  invoke: (request: ProviderRequest) => Promise<ProviderResult>;
  maxToolRounds?: number;
};

export async function runProviderToolLoop(options: ProviderToolLoopOptions): Promise<ProviderResult> {
  const maxToolRounds = options.maxToolRounds ?? 3;
  const artifacts: NonNullable<ProviderResult['artifacts']> = [];
  const toolResults: NonNullable<ProviderResult['toolResults']> = [];
  const limitations: string[] = [];
  const rounds: Array<{
    index: number;
    requestCount: number;
    observationCount: number;
    artifactIds: string[];
  }> = [];

  let request = options.request;
  let result = await options.invoke(request);
  artifacts.push(...(result.artifacts ?? []));
  toolResults.push(...(result.toolResults ?? []));
  limitations.push(...result.limitations);

  for (let roundIndex = 0; roundIndex < maxToolRounds; roundIndex += 1) {
    const toolLoop = await executeAgentToolRequests({
      runId: options.runId,
      nodeId: options.nodeId,
      agent: options.agent,
      goal: request.goal,
      providerText: result.text,
      memorySummaries: request.memorySummaries,
      mcpConnections: options.mcpConnections,
      approvedTools: options.agent.approvedTools,
    });

    if (!toolLoop.requests.length) {
      return withToolLoopMetadata(result, artifacts, toolResults, limitations, rounds);
    }

    artifacts.push(...toolLoop.artifacts);
    toolResults.push(...toolLoop.toolResults);
    limitations.push(...toolLoop.limitations);
    rounds.push({
      index: roundIndex + 1,
      requestCount: toolLoop.requests.length,
      observationCount: toolLoop.observations.length,
      artifactIds: toolLoop.artifacts.map((artifact) => artifact.id),
    });

    request = {
      ...request,
      upstreamSummaries: [
        ...request.upstreamSummaries,
        `Provider pass ${roundIndex + 1}:\n${result.text}`,
        ...toolLoop.observations.map((observation) => `AgentBuilder tool observation:\n${observation}`),
      ],
      integrationSummaries: [
        ...request.integrationSummaries,
        ...toolLoop.toolResults.map((toolResult) => `AgentBuilder tool ${toolResult.toolName}: ${toolResult.summary}`),
      ],
    };

    result = await options.invoke(request);
    artifacts.push(...(result.artifacts ?? []));
    toolResults.push(...(result.toolResults ?? []));
    limitations.push(...result.limitations);
  }

  const remainingToolRequests = extractAgentToolRequests(result.text);
  if (remainingToolRequests.length) {
    limitations.push(`Tool loop stopped after ${maxToolRounds} rounds before executing ${remainingToolRequests.length} additional request${remainingToolRequests.length === 1 ? '' : 's'}.`);
  }

  return withToolLoopMetadata(result, artifacts, toolResults, limitations, rounds);
}

function withToolLoopMetadata(
  result: ProviderResult,
  artifacts: NonNullable<ProviderResult['artifacts']>,
  toolResults: NonNullable<ProviderResult['toolResults']>,
  limitations: string[],
  rounds: Array<{ index: number; requestCount: number; observationCount: number; artifactIds: string[] }>,
): ProviderResult {
  if (!rounds.length) {
    return result;
  }
  return {
    ...result,
    limitations,
    artifacts,
    toolResults,
    metadata: {
      ...result.metadata,
      toolLoop: {
        rounds,
        artifactIds: artifacts.map((artifact) => artifact.id),
        toolResultIds: toolResults.map((toolResult) => toolResult.id),
      },
    },
  };
}
