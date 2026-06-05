import type { AgentData, ModelProvider, RunArtifact, IntegrationToolResult } from '../shared/orchestration';
import { getEnvValue, getRuntimeEnvironment } from './config';

export type ProviderRequest = {
  goal: string;
  agent: AgentData;
  provider?: ModelProvider;
  upstreamSummaries: string[];
  memorySummaries: string[];
  integrationSummaries: string[];
};

export type ProviderResult = {
  mode: 'real' | 'dry-run';
  text: string;
  limitations: string[];
  metadata: Record<string, unknown>;
  artifacts?: RunArtifact[];
  toolResults?: IntegrationToolResult[];
};

export type ProviderAdapter = {
  id: string;
  canRun(request: ProviderRequest): Promise<{ ok: true } | { ok: false; reason: string }>;
  invoke(request: ProviderRequest): Promise<ProviderResult>;
};

const DEFAULT_TIMEOUT_MS = 120_000;

function buildPrompt({ goal, agent, upstreamSummaries, memorySummaries, integrationSummaries }: ProviderRequest) {
  return [
    `Workspace goal: ${goal}`,
    `Agent: ${agent.label}`,
    `Role: ${agent.role}`,
    `Purpose: ${agent.purpose}`,
    `Agent goal: ${agent.goal}`,
    `Context policy: ${agent.contextPolicy}`,
    upstreamSummaries.length ? `Upstream context:\n${upstreamSummaries.join('\n\n')}` : 'Upstream context: none yet.',
    memorySummaries.length ? `Local memory available:\n${memorySummaries.join('\n')}` : 'Local memory available: none attached.',
    integrationSummaries.length ? `Enabled integrations available:\n${integrationSummaries.join('\n')}` : 'Enabled integrations available: none enabled for this agent.',
    `Approved AgentBuilder tools for this agent: ${agent.approvedTools?.join(', ') || 'memory.recall, output.note'}. If you need approved local help before your final answer, include a JSON object with agentbuilderToolRequests. For mcp.call use arguments: { connectionId or connectionName, toolName, arguments }. Otherwise answer normally.`,
    'Return a concise execution note with outputs, memory writes, artifacts, limitations, and handoff guidance.',
  ].join('\n\n');
}

async function postJson<T>(url: string, body: unknown, headers: Record<string, string> = {}): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`${response.status} ${await response.text()}`);
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

type OpenAiModelsResponse = {
  data?: Array<{
    id?: string;
    root?: string;
    owned_by?: string;
  }>;
};

function normalizeModelId(model: string) {
  return model.trim().toLowerCase().replace(/^models\//, '');
}

function extractServedModels(response: OpenAiModelsResponse): string[] {
  return [...new Set((response.data ?? []).flatMap((model) => [model.id, model.root]).filter((model): model is string => Boolean(model)))];
}

function findServedModel(requestedModel: string, servedModels: string[]) {
  const requested = normalizeModelId(requestedModel);
  return servedModels.find((model) => normalizeModelId(model) === requested);
}

const dryRunAdapter: ProviderAdapter = {
  id: 'dry-run',
  async canRun() {
    return { ok: true };
  },
  async invoke(request) {
    const provider = request.provider;
    const limitations = [
      provider?.requiresApiKey ? `${provider.envKey} not configured` : undefined,
      request.agent.requiresGpu ? 'real local runtime was not selected or reachable' : undefined,
    ].filter(Boolean) as string[];

    return {
      mode: 'dry-run',
      limitations,
      text: `${request.agent.label} simulated ${request.agent.role.toLowerCase()} work for "${request.goal}".`,
      metadata: {
        providerId: provider?.id ?? request.agent.modelProviderId,
        model: request.agent.modelName,
        tools: request.agent.tools,
        memoryAccess: request.agent.memoryAccess,
        memorySummaries: request.memorySummaries,
        integrationSummaries: request.integrationSummaries,
      },
    };
  },
};

const vllmAdapter: ProviderAdapter = {
  id: 'vllm',
  async canRun(request) {
    const env = getRuntimeEnvironment();
    try {
      const response = await fetch(`${env.vllmBaseUrl}/models`, { signal: AbortSignal.timeout(3000) });
      if (!response.ok) {
        return { ok: false, reason: `vLLM returned ${response.status}` };
      }
      const models = (await response.json()) as OpenAiModelsResponse;
      const servedModels = extractServedModels(models);
      if (!servedModels.length) {
        return { ok: false, reason: `vLLM at ${env.vllmBaseUrl} did not report any served models from /models` };
      }
      if (!findServedModel(request.agent.modelName, servedModels)) {
        return {
          ok: false,
          reason: `vLLM is reachable at ${env.vllmBaseUrl}, but requested model ${request.agent.modelName} is not served. Available models: ${servedModels.join(', ')}`,
        };
      }
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: `vLLM is not reachable at ${env.vllmBaseUrl}: ${(error as Error).message}` };
    }
  },
  async invoke(request) {
    const env = getRuntimeEnvironment();
    const model = request.agent.modelProviderId === 'vllm' ? request.agent.modelName : env.vllmModel;
    type ChatResponse = { choices?: Array<{ message?: { content?: string } }>; model?: string; usage?: unknown };
    const response = await postJson<ChatResponse>(
      `${env.vllmBaseUrl}/chat/completions`,
      {
        model,
        messages: [
          { role: 'system', content: 'You are one node in a general-purpose agent orchestration graph.' },
          { role: 'user', content: buildPrompt(request) },
        ],
        temperature: 0.2,
      },
      { Authorization: `Bearer ${getEnvValue('VLLM_API_KEY') ?? 'EMPTY'}` },
    );

    return {
      mode: 'real',
      text: response.choices?.[0]?.message?.content?.trim() || 'vLLM returned an empty response.',
      limitations: [],
      metadata: {
        providerId: 'vllm',
        model: response.model ?? model,
        requestedModel: request.agent.modelName,
        usage: response.usage,
      },
    };
  },
};

function openAiCompatibleAdapter(id: 'openai' | 'openrouter'): ProviderAdapter {
  return {
    id,
    async canRun(request) {
      const keyName = request.provider?.envKey;
      if (!keyName || !getEnvValue(keyName)) {
        return { ok: false, reason: `${keyName ?? 'API key'} is not configured` };
      }
      return { ok: true };
    },
    async invoke(request) {
      const keyName = request.provider?.envKey;
      const apiKey = keyName ? getEnvValue(keyName) : undefined;
      if (!apiKey) {
        throw new Error(`${keyName ?? 'API key'} is not configured`);
      }

      const baseUrl = request.provider?.baseUrl ?? 'https://api.openai.com/v1';
      type ChatResponse = { choices?: Array<{ message?: { content?: string } }>; model?: string; usage?: unknown };
      const response = await postJson<ChatResponse>(
        `${baseUrl}/chat/completions`,
        {
          model: request.agent.modelName,
          messages: [
            { role: 'system', content: 'You are one node in a general-purpose agent orchestration graph.' },
            { role: 'user', content: buildPrompt(request) },
          ],
          temperature: 0.2,
        },
        {
          Authorization: `Bearer ${apiKey}`,
          ...(id === 'openrouter'
            ? {
                'HTTP-Referer': 'http://localhost:5173',
                'X-Title': 'AgentBuilder Local',
              }
            : {}),
        },
      );

      return {
        mode: 'real',
        text: response.choices?.[0]?.message?.content?.trim() || 'Provider returned an empty response.',
        limitations: [],
        metadata: {
          providerId: id,
          model: response.model ?? request.agent.modelName,
          usage: response.usage,
        },
      };
    },
  };
}

const adapters: ProviderAdapter[] = [vllmAdapter, openAiCompatibleAdapter('openai'), openAiCompatibleAdapter('openrouter')];

export function getAdapter(providerId: string | undefined): ProviderAdapter {
  return adapters.find((adapter) => adapter.id === providerId) ?? dryRunAdapter;
}

export function getDryRunAdapter(): ProviderAdapter {
  return dryRunAdapter;
}
