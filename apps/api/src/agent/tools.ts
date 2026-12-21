import type Anthropic from '@anthropic-ai/sdk';
import { MCP_TOOL_DEFINITIONS } from '@kopees/mcp';
import { zodToJsonSchema } from 'zod-to-json-schema';

/**
 * MCP tools the Studio AI agent may not call.
 * - publish_flow_ota changes what live apps show; publishing stays a human action (CLAUDE.md invariant 6).
 * - undo/redo would fight the per-turn checkpoint: the person undoes a whole agent turn from Studio.
 */
export const AGENT_EXCLUDED_TOOLS: ReadonlySet<string> = new Set([
  'publish_flow_ota',
  'undo_last_change',
  'redo_last_change',
]);

export function isAgentTool(name: string): boolean {
  return !AGENT_EXCLUDED_TOOLS.has(name) && MCP_TOOL_DEFINITIONS.some((tool) => tool.name === name);
}

/**
 * The agent's tools: the Kopees MCP tools (same Zod schemas, same executor), minus the excluded
 * ones, as Claude tool definitions. The list is sorted and built once, so every request sends
 * byte-identical tools and the prompt cache keeps hitting.
 */
export function buildAgentTools(): Anthropic.Beta.BetaTool[] {
  return MCP_TOOL_DEFINITIONS.filter((tool) => !AGENT_EXCLUDED_TOOLS.has(tool.name))
    .map((tool) => {
      const { $schema: _ignored, ...schema } = zodToJsonSchema(tool.inputSchema, {
        target: 'jsonSchema7',
        $refStrategy: 'none',
      }) as Record<string, unknown>;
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
