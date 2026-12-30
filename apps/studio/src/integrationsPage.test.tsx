import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentActivityEntry } from '@kopees/mcp';
import { MCP_TOOL_CATALOG } from '@kopees/mcp/engine';
import { AI_TOOLS, AI_TOOL_INFO, KEY_PLACEHOLDER, actorName, aiToolSetup, localServerSetup, saveAiTool, savedAiTool } from './aiTools';
import { MCP_HTTP_URL } from './apiConfig';
import { AuthContext, type AuthContextValue } from './AuthGate';
import { IntegrationsPage, appStatus } from './IntegrationsPage';
import { Activity, McpPage } from './McpPage';
import type { SdkInstallReport } from './sdkInstalls';

const NOW = Date.parse('2026-12-30T10:00:00Z');
const install = (over: Partial<SdkInstallReport> = {}) =>
  ({ installKey: 'a', platform: 'ios', lastSeenAt: '2026-12-30T09:59:30Z', ...over }) as SdkInstallReport;
const action = (over: Partial<AgentActivityEntry> = {}) =>
  ({ id: '1', actor: 'claude-code', ok: true, summary: 'Changed the headline', timestamp: '2026-12-30T09:58:00Z', ...over }) as AgentActivityEntry;

afterEach(() => vi.unstubAllGlobals());

describe('Integrations page', () => {
  const page = (installs: SdkInstallReport[] = [], loaded = true) =>
    renderToStaticMarkup(<IntegrationsPage installs={installs} statusLoaded={loaded} activity={[]} onNavigate={() => {}} />);

  it('links to the app setup, every AI tool and the keys', () => {
    const html = page();
    expect(html.match(/href="\?page=connect"/g)).toHaveLength(4);
    expect(html.match(/href="\?page=mcp"/g)).toHaveLength(AI_TOOLS.length);
    expect(html).toContain('href="?page=keys"');
  });

  it('says whether an app is connected, but not before it knows', () => {
    expect(page()).toContain('Not connected yet');
    expect(page([], false)).not.toContain('Not connected yet');
    expect(appStatus([install(), install({ platform: 'android' })], NOW)).toEqual({ live: true, text: 'Live on iOS and Android' });
    expect(appStatus([install({ lastSeenAt: '2026-12-30T07:00:00Z' })], NOW)).toEqual({ live: false, text: 'Last seen 3 h ago on iOS' });
  });
});

describe('AI tools page', () => {
  it('shows each tool with its official mark, and everything it can do', () => {
    const html = renderToStaticMarkup(<McpPage activity={[]} />);
    for (const mark of ['Claude', 'OpenAI Codex', 'Google Antigravity', 'Cursor', 'Windsurf', 'Visual Studio Code', 'Gemini CLI']) {
      expect(html).toContain(`<title>${mark}</title>`);
    }
    for (const tool of MCP_TOOL_CATALOG) expect(html).toContain(`>${tool.name}</code>`);
    expect(html).toContain('Nothing yet');
  });

  it('asks for a secret key only where the server needs one', () => {
    const signedIn = { mode: 'session', user: { id: 'u', email: 'a@example.com', name: null, avatarUrl: null }, workspaces: [], workspaceId: 'w' } as unknown as AuthContextValue;
    const html = renderToStaticMarkup(
      <AuthContext.Provider value={signedIn}>
        <McpPage activity={[]} />
      </AuthContext.Provider>,
    );
    expect(html).toContain('Get a secret key');
    expect(html).toContain(KEY_PLACEHOLDER);
    expect(renderToStaticMarkup(<McpPage activity={[]} />)).not.toContain(KEY_PLACEHOLDER);
  });

  it('lists what the tools did, in people’s words', () => {
    const html = renderToStaticMarkup(<Activity entries={[action(), action({ id: '2', ok: false })]} now={NOW} name="Cursor" />);
    expect(html).toContain('Claude Code · 2 min ago');
    expect(html).toContain('Claude Code, not done · 2 min ago');
    expect(actorName('openai-codex')).toBe('OpenAI Codex');
    expect(actorName('mcp-http')).toBe('AI tool');
    expect(actorName('Release script')).toBe('Release script');
  });
});

describe('setup for each AI tool', () => {
  it('has the address and the key, in a file or a command that can be read', () => {
    for (const tool of AI_TOOLS) {
      const { code } = aiToolSetup(tool, 'kp_sec_abc');
      expect(code, tool).toContain(MCP_HTTP_URL);
      expect(code, tool).toContain('kp_sec_abc');
      if (tool !== 'claude-code' && tool !== 'codex') expect(() => JSON.parse(code), tool).not.toThrow();
      expect(JSON.parse(localServerSetup(tool, 'kp_sec_abc')).mcpServers.kopees.env.KOPEES_API_KEY).toBe('kp_sec_abc');
    }
  });

  it('leaves the key out for a server without one', () => {
    for (const tool of AI_TOOLS) {
      expect(aiToolSetup(tool, null).code, tool).not.toMatch(/Authorization|KOPEES_API_KEY|null/);
      expect(localServerSetup(tool, null)).not.toContain('KOPEES_API_KEY');
    }
  });

  it('opens with the tool picked last', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
    expect(savedAiTool()).toBe('claude-code');
    saveAiTool('cursor');
    expect(renderToStaticMarkup(<McpPage activity={[]} />)).toContain(`Add Kopees to ${AI_TOOL_INFO.cursor.name}`);
    store.set('kopees.aiTool', 'toString');
    expect(savedAiTool()).toBe('claude-code');
  });
});
