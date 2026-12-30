import type React from 'react';
import {
  BrandIconAntigravity,
  BrandIconClaude,
  BrandIconCodex,
  BrandIconCursor,
  BrandIconGemini,
  BrandIconVsCode,
  BrandIconWindsurf,
  type BrandIconProps,
} from './BrandIcons';
import { MCP_HTTP_URL, PUBLIC_API_URL } from './apiConfig';

/** The AI tools with a setup guide, in the order they're shown. */
export const AI_TOOLS = ['claude-code', 'claude-desktop', 'codex', 'cursor', 'vscode', 'gemini-cli', 'windsurf', 'antigravity'] as const;
export type AiTool = (typeof AI_TOOLS)[number];

export const AI_TOOL_INFO: Record<AiTool, { name: string; detail: string; Logo: React.FC<BrandIconProps> }> = {
  'claude-code': { name: 'Claude Code', detail: 'Terminal and editors', Logo: BrandIconClaude },
  'claude-desktop': { name: 'Claude Desktop', detail: 'Mac and Windows app', Logo: BrandIconClaude },
  codex: { name: 'OpenAI Codex', detail: 'Terminal and editors', Logo: BrandIconCodex },
  cursor: { name: 'Cursor', detail: 'Code editor', Logo: BrandIconCursor },
  vscode: { name: 'VS Code', detail: 'With GitHub Copilot', Logo: BrandIconVsCode },
  'gemini-cli': { name: 'Gemini CLI', detail: 'Terminal', Logo: BrandIconGemini },
  windsurf: { name: 'Windsurf', detail: 'Code editor', Logo: BrandIconWindsurf },
  antigravity: { name: 'Google Antigravity', detail: 'Code editor', Logo: BrandIconAntigravity },
};

export interface AiToolSetup {
  /** What to do with the code: run it, or which file it goes in. */
  where: string;
  code: string;
  /** What to do after. */
  then?: string;
}

const SERVER = 'kopees';
/** Shown until a key is made. */
export const KEY_PLACEHOLDER = 'YOUR_SECRET_KEY';
const json = (value: unknown) => JSON.stringify(value, null, 2);
const FILE: Record<Exclude<AiTool, 'claude-code' | 'codex'>, string> = {
  'claude-desktop': '~/Library/Application Support/Claude/claude_desktop_config.json',
  cursor: '.cursor/mcp.json',
  vscode: '.vscode/mcp.json',
  'gemini-cli': '~/.gemini/settings.json',
  windsurf: '~/.codeium/windsurf/mcp_config.json',
  antigravity: '~/.gemini/antigravity/mcp_config.json',
};

/** Connects the tool to this server. `key` is null when the server needs none. */
export function aiToolSetup(tool: AiTool, key: string | null): AiToolSetup {
  const bearer = key && `Authorization: Bearer ${key}`;
  const headers = key ? { headers: { Authorization: `Bearer ${key}` } } : {};
  const servers = (server: object) => json({ mcpServers: { [SERVER]: server } });
  if (tool === 'claude-code') {
    return { where: 'Run this in your terminal.', code: `claude mcp add --transport http ${SERVER} ${MCP_HTTP_URL}${bearer ? ` --header "${bearer}"` : ''}` };
  }
  if (tool === 'codex') {
    return {
      where: 'Run this in your terminal.',
      code: `${key ? `export KOPEES_API_KEY=${key}\n` : ''}codex mcp add ${SERVER} --url ${MCP_HTTP_URL}${key ? ' --bearer-token-env-var KOPEES_API_KEY' : ''}`,
      then: key ? 'Codex reads the key from KOPEES_API_KEY each time it starts, so add the first line to your shell profile too.' : undefined,
    };
  }
  const where = `Add this to ${FILE[tool]}.`;
  switch (tool) {
    case 'claude-desktop':
      return { where, code: servers({ command: 'npx', args: ['-y', 'mcp-remote', MCP_HTTP_URL, ...(bearer ? ['--header', bearer] : [])] }), then: 'Then restart Claude Desktop.' };
    case 'cursor':
      return { where, code: servers({ url: MCP_HTTP_URL, ...headers }) };
    case 'vscode':
      return { where, code: json({ servers: { [SERVER]: { type: 'http', url: MCP_HTTP_URL, ...headers } } }) };
    case 'gemini-cli':
      return { where, code: servers({ httpUrl: MCP_HTTP_URL, ...headers }) };
    case 'windsurf':
      return { where, code: servers({ serverUrl: MCP_HTTP_URL, ...headers }) };
    case 'antigravity':
      return { where, code: servers({ serverUrl: MCP_HTTP_URL, headers: { 'X-MCP-Client': 'google-antigravity', ...headers.headers } }) };
  }
}

/** For tools that can only start a program, not open an address. */
export function localServerSetup(tool: AiTool, key: string | null): string {
  const env = { KOPEES_API_URL: PUBLIC_API_URL, ...(key ? { KOPEES_API_KEY: key } : {}), KOPEES_MCP_ACTOR: tool };
  return json({ mcpServers: { [SERVER]: { command: 'npx', args: ['-y', '@kopees/mcp'], env } } });
}

/** Who made a change, in people's words. Agents send their own name. */
export function actorName(actor: string): string {
  const known = AI_TOOLS.find((tool) => actor === tool || actor.toLowerCase() === AI_TOOL_INFO[tool].name.toLowerCase());
  if (known) return AI_TOOL_INFO[known].name;
  if (actor === 'google-antigravity') return AI_TOOL_INFO.antigravity.name;
  if (actor === 'openai-codex') return AI_TOOL_INFO.codex.name;
  return /^mcp-/.test(actor) ? 'AI tool' : actor;
}

const TOOL_KEY = 'kopees.aiTool';

/** The tool picked last in this browser. */
export function savedAiTool(): AiTool {
  try {
    const saved = localStorage.getItem(TOOL_KEY);
    return AI_TOOLS.find((tool) => tool === saved) ?? 'claude-code';
  } catch {
    return 'claude-code';
  }
}

export function saveAiTool(tool: AiTool): void {
  try {
    localStorage.setItem(TOOL_KEY, tool);
  } catch {
    // Private windows can refuse it. The page then starts with Claude Code.
  }
}
