import type Anthropic from '@anthropic-ai/sdk';
import { LIBRARY_TOOL_NAMES, MCP_TOOL_DEFINITIONS } from '@kopees/mcp';
import { zodToJsonSchema } from 'zod-to-json-schema';

/**
 * MCP tools the Studio AI agent may not call.
 * - publish_flow_ota changes what live apps show; publishing stays a human action (CLAUDE.md invariant 6).
 * - the flow library tools would move the agent off the draft its turn started on.
 * - undo/redo would fight the per-turn checkpoint: the person undoes a whole agent turn from Studio.
 */
export const AGENT_EXCLUDED_TOOLS: ReadonlySet<string> = new Set([
  'publish_flow_ota',
  ...LIBRARY_TOOL_NAMES,
  'undo_last_change',
  'redo_last_change',
]);

export function isAgentTool(name: string): boolean {
  return !AGENT_EXCLUDED_TOOLS.has(name) && MCP_TOOL_DEFINITIONS.some((tool) => tool.name === name);
}

/** Legacy block/template kind kept in @kopees/mcp for older flows, never offered to the agent. */
const LEGACY_PAYWALL_KIND = 'paywall_handoff';

const ONBOARDING_ONLY_ERROR =
  '"paywall_handoff" is disabled for the Studio agent: Kopees is onboarding-only. End flows on Finish ("__complete__") instead.';

/** Removes legacy paywall_handoff from add_screen/add_element enum schemas advertised to Claude. */
function stripLegacyPaywallEnum(toolName: string, schema: Record<string, unknown>): Record<string, unknown> {
  const propKey = toolName === 'add_screen' ? 'template' : toolName === 'add_element' ? 'kind' : null;
  if (!propKey) return schema;
  const props = schema.properties as Record<string, Record<string, unknown>> | undefined;
  const field = props?.[propKey];
  if (!field || !Array.isArray(field.enum)) return schema;
  return {
    ...schema,
    properties: {
      ...props,
      [propKey]: { ...field, enum: field.enum.filter((v) => v !== LEGACY_PAYWALL_KIND) },
    },
  };
}

/**
 * Runtime guardrail for tool inputs that violate onboarding-only scope even if the model ignores
 * the schema (e.g. creating a legacy paywall_handoff screen/block or importing one via JSON).
 */
export function blockedAgentToolInput(name: string, input: unknown): string | null {
  if (!input || typeof input !== 'object') return null;
  const args = input as Record<string, unknown>;
  if (name === 'add_screen' && args.template === LEGACY_PAYWALL_KIND) return ONBOARDING_ONLY_ERROR;
  if (name === 'add_element' && args.kind === LEGACY_PAYWALL_KIND) return ONBOARDING_ONLY_ERROR;
  if (name === 'import_flow_json' && args.flow && typeof args.flow === 'object') {
    const screens = (args.flow as { screens?: unknown }).screens;
    if (Array.isArray(screens)) {
      for (const screen of screens) {
        const blocks = (screen as { blocks?: unknown } | null)?.blocks;
        if (Array.isArray(blocks) && blocks.some((b) => (b as { type?: unknown } | null)?.type === LEGACY_PAYWALL_KIND)) {
          return ONBOARDING_ONLY_ERROR;
        }
      }
    }
  }
  return null;
}

/**
 * The agent's tools: the Kopees MCP tools (same Zod schemas, same executor), minus the excluded
 * ones, as Claude tool definitions. The list is sorted and built once, so every request sends
 * byte-identical tools and the prompt cache keeps hitting.
 */
export function buildAgentTools(): Anthropic.Beta.BetaTool[] {
  return MCP_TOOL_DEFINITIONS.filter((tool) => !AGENT_EXCLUDED_TOOLS.has(tool.name))
    .map((tool) => {
      const { $schema: _ignored, ...rawSchema } = zodToJsonSchema(tool.inputSchema, {
        target: 'jsonSchema7',
        $refStrategy: 'none',
      }) as Record<string, unknown>;
      const schema = stripLegacyPaywallEnum(tool.name, rawSchema);
      return {
        name: tool.name,
        description: tool.description,
        input_schema: { ...schema, type: 'object' } as Anthropic.Beta.BetaTool.InputSchema,
        // Large inputs (whole screens, imported flows) stream as they're generated. The server
        // then skips validation, so executeMcpTool's Zod check is what validates every input.
        eager_input_streaming: true,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
