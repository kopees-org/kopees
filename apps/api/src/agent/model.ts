import Anthropic from '@anthropic-ai/sdk';

export type AgentEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface AgentModelRequest {
  system: string;
  tools: Anthropic.Beta.BetaToolUnion[];
  messages: Anthropic.Beta.BetaMessageParam[];
  signal: AbortSignal;
}

/**
 * One streamed model call. The turn loop (runTurn.ts) only talks to this interface, so tests
 * pass a scripted model and never reach the network.
 */
export interface AgentModel {
  /** The model id reported by /v1/agent/status. */
  readonly id: string;
  /** Streams one response: calls `onText` with each text delta, resolves with the whole message. */
  respond(request: AgentModelRequest, onText: (delta: string) => void): Promise<Anthropic.Beta.BetaMessage>;
}

export const DEFAULT_AGENT_MODEL = 'claude-opus-5-5';
export const DEFAULT_AGENT_EFFORT: AgentEffort = 'medium';

/** Models that accept server-side refusal fallbacks (`fallbacks: "default"`). */
const FALLBACK_MODELS = new Set([
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-sonnet-5-5',
  'claude-fable-5-2',
  'claude-fable-5-1',
]);

export interface AnthropicAgentModelOptions {
  apiKey: string;
  model?: string;
  effort?: AgentEffort;
  /** Per-request timeout in ms (the SDK retries twice on timeouts and 5xx/429). */
  timeoutMs?: number;
}

/** The production model: Claude through the official SDK, streamed. */
export function createAnthropicAgentModel(options: AnthropicAgentModelOptions): AgentModel {
  const client = new Anthropic({ apiKey: options.apiKey, timeout: options.timeoutMs ?? 90_000, maxRetries: 2 });
  const model = options.model ?? DEFAULT_AGENT_MODEL;
  const effort = options.effort ?? DEFAULT_AGENT_EFFORT;
  const fallbacks = FALLBACK_MODELS.has(model);

  return {
    id: model,
    async respond(request, onText) {
      const stream = client.beta.messages.stream(
        {
          model,
          max_tokens: 64_000,
          // The tools and system prompt are the same for everyone, so new chats read them from the cache too.
          system: [{ type: 'text', text: request.system, cache_control: { type: 'ephemeral' } }],
          tools: request.tools,
          messages: request.messages,
          thinking: { type: 'adaptive' },
          output_config: { effort },
          // Caches the rest of the growing prefix (the chat and the turn so far) on every call of the loop.
          cache_control: { type: 'ephemeral' },
          // On a safety decline, the API re-runs the request on a fallback model in the same call.
          ...(fallbacks ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
        },
        { signal: request.signal },
      );
      stream.on('text', (delta) => onText(delta));
      return stream.finalMessage();
    },
  };
}
