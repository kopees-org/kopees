import { createAnthropicAgentModel, type AgentEffort, type AgentModel } from './model.js';
import type { AgentTurnLimits } from './runTurn.js';
import type { AgentChatStore } from './chats.js';
import type { AgentMemoryStore } from './memory.js';
import type { AgentUsageStore } from './usage.js';

export * from './attachments.js';
export * from './brand.js';
export * from './chats.js';
export * from './compact.js';
export * from './memory.js';
export * from './model.js';
export * from './prompt.js';
export * from './runTurn.js';
export * from './tools.js';
export * from './usage.js';

/** Default turns per workspace per UTC day. Change it with AGENT_DAILY_LIMIT. */
export const DEFAULT_AGENT_DAILY_LIMIT = 50;

/** What the API needs to serve /v1/agent/*. Without it the agent is off and /v1/agent/chat answers 503. */
export interface AgentServices {
  model: AgentModel;
  usage: AgentUsageStore;
  /** The workspace memory behind Claude's memory tool. Without it the agent has no memory. */
  memory?: AgentMemoryStore;
  /** Saved conversations. Without it Studio keeps the open chat until the page closes. */
  chats?: AgentChatStore;
  /** Turns per workspace per UTC day. */
  dailyLimit: number;
  limits?: Partial<AgentTurnLimits>;
}

/** The agent's environment variables (Node `process.env` or Worker bindings). */
export interface AgentEnv {
  /** Turns the agent on. Never commit it: `wrangler secret put ANTHROPIC_API_KEY`, or .env.local. */
  ANTHROPIC_API_KEY?: string;
  /** Claude model id. Defaults to claude-opus-5-5. */
  AGENT_MODEL?: string;
  /** low | medium | high | xhigh | max. Defaults to medium. */
  AGENT_EFFORT?: string;
  /** Turns per workspace per UTC day. Defaults to 50. */
  AGENT_DAILY_LIMIT?: string;
}

const EFFORTS = new Set<AgentEffort>(['low', 'medium', 'high', 'xhigh', 'max']);

export function parseDailyLimit(raw: string | undefined): number {
  const value = Number(raw?.trim());
  return raw?.trim() && Number.isInteger(value) && value >= 0 ? value : DEFAULT_AGENT_DAILY_LIMIT;
}

/** The agent's services from the environment, or undefined (agent off) without ANTHROPIC_API_KEY. */
export function agentFromEnv(
  env: AgentEnv,
  stores: { usage: AgentUsageStore; memory?: AgentMemoryStore; chats?: AgentChatStore },
): AgentServices | undefined {
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return undefined;
  const effort = env.AGENT_EFFORT?.trim() as AgentEffort | undefined;
  return {
    model: createAnthropicAgentModel({
      apiKey,
      model: env.AGENT_MODEL?.trim() || undefined,
      effort: effort && EFFORTS.has(effort) ? effort : undefined,
    }),
    usage: stores.usage,
    memory: stores.memory,
    chats: stores.chats,
    dailyLimit: parseDailyLimit(env.AGENT_DAILY_LIMIT),
  };
}
