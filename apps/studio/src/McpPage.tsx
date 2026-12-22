import React, { useMemo, useRef, useState } from 'react';
import { PageTitle } from './shell/PageTitle';
import type { ColorMode, Flow } from '@kopees/core';
import {
  MCP_TOOL_CATALOG,
  type AgentActivityEntry,
  type McpToolCatalogItem,
  type McpToolCategory,
  type McpToolExecutionResult,
  type McpToolSafetyLevel,
} from '@kopees/mcp/engine';
import {
  BrandIconAntigravity,
  BrandIconClaude,
  BrandIconCodex,
  BrandIconCursor,
  BrandIconGemini,
  BrandIconMcp,
  BrandIconVsCode,
  BrandIconWindsurf,
} from './BrandIcons';
import { API_REQUIRES_KEY, MCP_HTTP_URL, PUBLIC_API_URL } from './apiConfig';
import { getDevicePreset } from './devices';
import { IconCheck, IconCopy, IconPlay, IconUndo } from './icons';
import { PhonePreview } from './PhonePreview';

interface McpPageProps {
  flow: Flow;
  selectedScreenId: string;
  colorMode?: ColorMode;
  mcpLiveConnected: boolean;
  activity: AgentActivityEntry[];
  canUndo: boolean;
  onSelectScreen: (screenId: string) => void;
  onExecuteTool: (tool: string, args: Record<string, unknown>) => Promise<McpToolExecutionResult>;
  onUndo: () => void;
  onOpenStudio: () => void;
}

type ClientId =
  | 'claude-code'
  | 'claude-desktop'
  | 'codex'
  | 'antigravity'
  | 'cursor'
  | 'windsurf'
  | 'vscode'
  | 'gemini-cli';

type TransportMode = 'http' | 'stdio';

interface ClientConfigSpec {
  id: ClientId;
  name: string;
  shortName: string;
  vendor: string;
  badge: string;
  icon: React.FC<{ size?: number; className?: string }>;
  httpPathLabel: string;
  stdioPathLabel: string;
  httpSnippet: string;
  stdioSnippet: string;
  note: string;
}

const SERVER_KEY = 'kopees';
const KEY_PLACEHOLDER = 'YOUR_KOPEES_KEY';
const CLI_PATH = '/absolute/path/to/kopees/packages/mcp/dist/cli.js';
const STDIO_CMD_ARGS = ['packages/mcp/dist/cli.js', '--api-url', PUBLIC_API_URL];
/** Production (api.kopees.com) requires the workspace key; local dev does not. */
const AUTH_HEADERS: Record<string, string> = API_REQUIRES_KEY
  ? { Authorization: `Bearer ${KEY_PLACEHOLDER}` }
  : {};
const HEADER_FLAG = API_REQUIRES_KEY ? ` --header "Authorization: Bearer ${KEY_PLACEHOLDER}"` : '';
const stdioEnv = (actor: string): Record<string, string> => ({
  KOPEES_API_URL: PUBLIC_API_URL,
  ...(API_REQUIRES_KEY ? { KOPEES_API_KEY: KEY_PLACEHOLDER } : {}),
  KOPEES_MCP_ACTOR: actor,
});
const json = (value: unknown) => JSON.stringify(value, null, 2);
const stdioServer = (actor: string, args: string[] = [CLI_PATH]) => ({
  command: 'node',
  args,
  env: stdioEnv(actor),
});
const tomlEnv = (actor: string) =>
  Object.entries(stdioEnv(actor))
    .map(([k, v]) => `${k} = "${v}"`)
    .join('\n');

const CLIENT_CONFIGS: ClientConfigSpec[] = [
  {
    id: 'claude-code',
    name: 'Claude Code',
    shortName: 'Claude',
    vendor: 'Anthropic',
    badge: 'CLI · Native HTTP',
    icon: BrandIconClaude,
    httpPathLabel: 'Terminal (One-Line CLI)',
    stdioPathLabel: 'Terminal (Local Stdio)',
    httpSnippet: `claude mcp add --transport http ${SERVER_KEY} ${MCP_HTTP_URL}${HEADER_FLAG}`,
    stdioSnippet: `claude mcp add ${SERVER_KEY}${API_REQUIRES_KEY ? ` -e KOPEES_API_KEY=${KEY_PLACEHOLDER}` : ''} -- node ${STDIO_CMD_ARGS.join(' ')}`,
    note: API_REQUIRES_KEY
      ? 'Replace YOUR_KOPEES_KEY with your workspace key. Claude edits render instantly inside Kopees Studio.'
      : 'Start the live bridge with `npm run dev:api` so Claude edits render instantaneously inside Studio.',
  },
  {
    id: 'claude-desktop',
    name: 'Claude Desktop',
    shortName: 'Claude Desktop',
    vendor: 'Anthropic',
    badge: 'Desktop App',
    icon: BrandIconClaude,
    httpPathLabel: '~/Library/Application Support/Claude/claude_desktop_config.json',
    stdioPathLabel: '~/Library/Application Support/Claude/claude_desktop_config.json',
    httpSnippet: json({
      mcpServers: {
        [SERVER_KEY]: {
          command: 'npx',
          args: [
            '-y',
            'mcp-remote',
            MCP_HTTP_URL,
            ...(API_REQUIRES_KEY ? ['--header', `Authorization: Bearer ${KEY_PLACEHOLDER}`] : []),
          ],
        },
      },
    }),
    stdioSnippet: json({ mcpServers: { [SERVER_KEY]: stdioServer('claude-desktop') } }),
    note: 'Restart Claude Desktop after saving. Every flow edit streams live to Kopees Studio via SSE.',
  },
  {
    id: 'codex',
    name: 'OpenAI Codex',
    shortName: 'Codex',
    vendor: 'OpenAI',
    badge: 'CLI & IDE',
    icon: BrandIconCodex,
    httpPathLabel: '~/.codex/config.toml (or `codex mcp add`)',
    stdioPathLabel: '~/.codex/config.toml',
    httpSnippet: `# Quick CLI registration
codex mcp add ${SERVER_KEY} --url ${MCP_HTTP_URL}${API_REQUIRES_KEY ? ' --bearer-token-env-var KOPEES_API_KEY' : ''}

# Or paste into ~/.codex/config.toml
[mcp_servers.${SERVER_KEY}]
url = "${MCP_HTTP_URL}"${API_REQUIRES_KEY ? '\nbearer_token_env_var = "KOPEES_API_KEY"' : ''}`,
    stdioSnippet: `[mcp_servers.${SERVER_KEY}]
command = "node"
args = ["${CLI_PATH}"]

[mcp_servers.${SERVER_KEY}.env]
${tomlEnv('openai-codex')}`,
    note: 'Codex automatically reads MCP tool annotations (readOnlyHint, destructiveHint) for safe approvals.',
  },
  {
    id: 'antigravity',
    name: 'Google Antigravity',
    shortName: 'Antigravity',
    vendor: 'Google',
    badge: 'Agent-First IDE',
    icon: BrandIconAntigravity,
    httpPathLabel: '~/.gemini/antigravity/mcp_config.json',
    stdioPathLabel: '~/.gemini/antigravity/mcp_config.json',
    httpSnippet: json({
      mcpServers: {
        [SERVER_KEY]: {
          serverUrl: MCP_HTTP_URL,
          headers: { 'X-MCP-Client': 'google-antigravity', ...AUTH_HEADERS },
        },
      },
    }),
    stdioSnippet: json({ mcpServers: { [SERVER_KEY]: stdioServer('google-antigravity') } }),
    note: 'Drop into Antigravity MCP Servers settings to let agents design, retheme, and simulate flows live.',
  },
  {
    id: 'cursor',
    name: 'Cursor',
    shortName: 'Cursor',
    vendor: 'Anysphere',
    badge: 'AI Editor',
    icon: BrandIconCursor,
    httpPathLabel: '.cursor/mcp.json',
    stdioPathLabel: '.cursor/mcp.json',
    httpSnippet: json({
      mcpServers: {
        [SERVER_KEY]: { url: MCP_HTTP_URL, ...(API_REQUIRES_KEY ? { headers: AUTH_HEADERS } : {}) },
      },
    }),
    stdioSnippet: json({
      mcpServers: { [SERVER_KEY]: stdioServer('cursor', ['./packages/mcp/dist/cli.js']) },
    }),
    note: 'Works project-wide inside `.cursor/mcp.json` with zero additional build step once built.',
  },
  {
    id: 'windsurf',
    name: 'Windsurf',
    shortName: 'Windsurf',
    vendor: 'Codeium',
    badge: 'Cascade MCP',
    icon: BrandIconWindsurf,
    httpPathLabel: '~/.codeium/windsurf/mcp_config.json',
    stdioPathLabel: '~/.codeium/windsurf/mcp_config.json',
    httpSnippet: json({
      mcpServers: {
        [SERVER_KEY]: {
          serverUrl: MCP_HTTP_URL,
          ...(API_REQUIRES_KEY ? { headers: AUTH_HEADERS } : {}),
        },
      },
    }),
    stdioSnippet: json({ mcpServers: { [SERVER_KEY]: stdioServer('windsurf') } }),
    note: 'Cascade agents can inspect resources (`kopees://flow/current`) and compose screens live.',
  },
  {
    id: 'vscode',
    name: 'VS Code',
    shortName: 'VS Code',
    vendor: 'Microsoft',
    badge: 'Copilot MCP',
    icon: BrandIconVsCode,
    httpPathLabel: '.vscode/mcp.json',
    stdioPathLabel: '.vscode/mcp.json',
    httpSnippet: json({
      servers: {
        [SERVER_KEY]: {
          type: 'http',
          url: MCP_HTTP_URL,
          ...(API_REQUIRES_KEY ? { headers: AUTH_HEADERS } : {}),
        },
      },
    }),
    stdioSnippet: json({
      servers: {
        [SERVER_KEY]: {
          type: 'stdio',
          ...stdioServer('vscode', ['${workspaceFolder}/packages/mcp/dist/cli.js']),
        },
      },
    }),
    note: 'Supported natively in VS Code Agent Mode with interactive tool approval badges.',
  },
  {
    id: 'gemini-cli',
    name: 'Gemini CLI',
    shortName: 'Gemini CLI',
    vendor: 'Google',
    badge: 'Terminal Agent',
    icon: BrandIconGemini,
    httpPathLabel: '~/.gemini/settings.json',
    stdioPathLabel: '~/.gemini/settings.json',
    httpSnippet: json({
      mcpServers: {
        [SERVER_KEY]: {
          httpUrl: MCP_HTTP_URL,
          ...(API_REQUIRES_KEY ? { headers: AUTH_HEADERS } : {}),
        },
      },
    }),
    stdioSnippet: json({ mcpServers: { [SERVER_KEY]: stdioServer('gemini-cli') } }),
    note: 'Pair with Gemini CLI prompts (`create-onboarding-flow`, `retheme-onboarding`) for instant iterations.',
  },
];

const CATEGORY_LABELS: Array<{ id: 'all' | McpToolCategory; label: string }> = [
  { id: 'all', label: 'All Actions' },
  { id: 'flow', label: 'Flow' },
  { id: 'screens', label: 'Screens' },
  { id: 'layers', label: 'Layers & Elements' },
  { id: 'theme', label: 'Theme' },
  { id: 'prototype', label: 'Prototype' },
  { id: 'flowmap', label: 'Flow Map' },
  { id: 'studio', label: 'Studio UI' },
  { id: 'code', label: 'Code & Analytics' },
];

const STARTER_PROMPTS = [
  {
    title: 'Design & Theme Refresh',
    prompt:
      'Switch the Kopees flow to the Framer Spotlight theme, tighten the welcome headline to 30px bold, and add a "Before vs After" comparison screen before the last screen.',
  },
  {
    title: 'Branching & Prototype Check',
    prompt:
      'Inspect the current screens, wire a conditional branch on the quiz so users picking "calm" see social proof first, then run simulate_prototype_flow to verify every branch.',
  },
  {
    title: 'UX Audit + Sticky Notes',
    prompt:
      'Run validate_flow and review every screen for onboarding drop-off friction. Drop 2 concise sticky notes on the Flow Map and switch Studio to Flow Map view.',
  },
];

function safetyBadgeMeta(level: McpToolSafetyLevel): { label: string; className: string } {
  if (level === 'read_only') return { label: 'Read-Only', className: 'safe-read' };
  if (level === 'guarded_publish') return { label: 'Guarded Publish', className: 'safe-guarded' };
  return { label: 'Safe Draft · Undoable', className: 'safe-edit' };
}

/**
 * Hydrates tool example args with actual live screenId & blockId from the active flow
 * so clicking "Run MCP Tool" works smoothly on any loaded template.
 */
function hydrateArgsForFlow(tool: McpToolCatalogItem, flow: Flow, activeScreenId: string): Record<string, unknown> {
  const args = structuredClone(tool.exampleArgs);
  const screen = flow.screens.find((s) => s.id === activeScreenId) ?? flow.screens[0];
  if (!screen) return args;

  if ('screenId' in args && !flow.screens.some((s) => s.id === args.screenId)) {
    args.screenId = screen.id;
  }
  if ('blockId' in args && !screen.blocks.some((b) => b.id === args.blockId)) {
    const preferred =
      tool.name === 'update_element'
        ? screen.blocks.find((b) => b.type === 'heading') ?? screen.blocks[0]
        : screen.blocks[0];
    if (preferred) {
      args.blockId = preferred.id;
      if (tool.name === 'update_element' && preferred.type !== 'heading') {
        args.updates = preferred.type === 'subtext' ? { text: 'Updated live via Kopees MCP.' } : {};
      }
    }
  }
  if (tool.name === 'set_screen_transitions') {
    const nextScreen = flow.screens.find((s) => s.id !== screen.id);
    args.screenId = screen.id;
    args.transitions = [
      { target: nextScreen ? nextScreen.id : '__complete__' },
    ];
  }
  if (tool.name === 'update_sticky_note' || tool.name === 'remove_sticky_note') {
    const firstNote = flow.notes?.[0];
    if (firstNote) args.noteId = firstNote.id;
  }
  return args;
}

export function McpPage({
  flow,
  selectedScreenId,
  colorMode,
  mcpLiveConnected,
  activity,
  canUndo,
  onSelectScreen,
  onExecuteTool,
  onUndo,
  onOpenStudio,
}: McpPageProps) {
  const [selectedClient, setSelectedClient] = useState<ClientId>('claude-code');
  const [transport, setTransport] = useState<TransportMode>('http');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<'all' | McpToolCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedToolName, setSelectedToolName] = useState<string>('apply_theme_preset');
  const [argsText, setArgsText] = useState<string>(() =>
    JSON.stringify({ preset: 'framer_spotlight' }, null, 2),
  );
  const [running, setRunning] = useState(false);
  const [lastResult, setLastResult] = useState<McpToolExecutionResult | null>(null);

  const connectSectionRef = useRef<HTMLElement>(null);
  const playgroundSectionRef = useRef<HTMLElement>(null);

  const previewDevice = useMemo(() => getDevicePreset('iphone-16'), []);
  const activeClient = useMemo(
    () => CLIENT_CONFIGS.find((c) => c.id === selectedClient) ?? CLIENT_CONFIGS[0]!,
    [selectedClient],
  );
  const activeTool = useMemo(
    () => MCP_TOOL_CATALOG.find((t) => t.name === selectedToolName) ?? MCP_TOOL_CATALOG[0]!,
    [selectedToolName],
  );
  const activeScreen = useMemo(
    () => flow.screens.find((s) => s.id === selectedScreenId) ?? flow.screens[0]!,
    [flow.screens, selectedScreenId],
  );

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return MCP_TOOL_CATALOG.filter((tool) => {
      if (categoryFilter !== 'all' && tool.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        tool.name.toLowerCase().includes(q) ||
        tool.title.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, searchQuery]);

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const selectToolForPlayground = (tool: McpToolCatalogItem, scroll = false) => {
    setSelectedToolName(tool.name);
    const hydrated = hydrateArgsForFlow(tool, flow, activeScreen.id);
    setArgsText(JSON.stringify(hydrated, null, 2));
    if (scroll) {
      playgroundSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const runCustomTool = async () => {
    let parsedArgs: Record<string, unknown>;
    try {
      const parsed = JSON.parse(argsText.trim() || '{}') as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Arguments must be a JSON object.');
      }
      parsedArgs = parsed as Record<string, unknown>;
    } catch (err) {
      setLastResult({
        ok: false,
        tool: selectedToolName,
        summary: 'Invalid JSON arguments',
        error: err instanceof Error ? err.message : 'Invalid JSON',
        revision: flow.version,
      });
      return;
    }

    setRunning(true);
    try {
      const res = await onExecuteTool(selectedToolName, parsedArgs);
      setLastResult(res);
    } finally {
      setRunning(false);
    }
  };

  const runQuickPreset = async (toolName: string, args: Record<string, unknown>) => {
    setSelectedToolName(toolName);
    setArgsText(JSON.stringify(args, null, 2));
    setRunning(true);
    try {
      const res = await onExecuteTool(toolName, args);
      setLastResult(res);
    } finally {
      setRunning(false);
    }
  };

  const quickActions = [
    {
      label: 'Framer Spotlight Theme',
      tool: 'apply_theme_preset',
      args: { preset: 'framer_spotlight' },
    },
    {
      label: 'Soft Daylight Theme',
      tool: 'apply_theme_preset',
      args: { preset: 'soft_daylight' },
    },
    {
      label: '+ Add Comparison Screen',
      tool: 'add_screen',
      args: { template: 'comparison', name: 'Before vs After Results', selectInStudio: true },
    },
    {
      label: '+ Add Agent Badge Layer',
      tool: 'add_element',
      args: {
        screenId: activeScreen.id,
        kind: 'badge',
        insertAtIndex: 0,
        props: {
          text: 'DESIGNED VIA MCP',
          align: 'center',
          textColor: '#FFFFFF',
          bgColor: '#0099FF',
        },
      },
    },
    {
      label: 'Simulate Prototype Path',
      tool: 'simulate_prototype_flow',
      args: { answers: { goal: 'calm', name: 'Maya' } },
    },
    {
      label: 'Generate RN SDK Code',
      tool: 'generate_sdk_code',
      args: { format: 'react_native', apiUrl: PUBLIC_API_URL },
    },
  ];

  const activeSnippet = transport === 'http' ? activeClient.httpSnippet : activeClient.stdioSnippet;
  const activePathLabel =
    transport === 'http' ? activeClient.httpPathLabel : activeClient.stdioPathLabel;

  return (
    <main id="studio-main" className="mcp-page">
      {/* 1. Hero Showcase Banner */}
      <section className="mcp-hero">
        <div className="mcp-hero-top">
          <div className="mcp-eyebrow-row">
            <span className="mcp-protocol-pill">
              <BrandIconMcp size={14} />
              <span>MODEL CONTEXT PROTOCOL · {MCP_TOOL_CATALOG.length} SAFE TOOLS</span>
            </span>
            <span className={`mcp-status-pill ${mcpLiveConnected ? 'live' : 'local'}`}>
              <span className="mcp-status-dot" aria-hidden="true" />
              <span>
                {mcpLiveConnected
                  ? `Live SSE Bridge · ${MCP_HTTP_URL.replace(/^https?:\/\//, '')}`
                  : 'Local Sandbox Mode · Run npm run dev:api for External Agents'}
              </span>
            </span>
          </div>

          <div className="mcp-hero-grid">
            <div className="mcp-hero-copy">
              <PageTitle className="mcp-title">AI & MCP</PageTitle>
              <p className="mcp-subtitle">
                Give Claude, OpenAI Codex, Google Antigravity, Cursor, and Windsurf full safe
                control over Design, Prototype branching, Theme tokens, Composable Layers, Screens,
                Flow Map notes, and React Native SDK Code—with live Studio sync and instant{' '}
                <kbd>⌘Z</kbd> undo.
              </p>

              <div className="mcp-hero-actions">
                <button
                  type="button"
                  className="primary-btn lg"
                  onClick={() =>
                    playgroundSectionRef.current?.scrollIntoView({ behavior: 'smooth' })
                  }
                >
                  <IconPlay size={13} />
                  <span>Try Live Playground</span>
                </button>
                <button type="button" className="secondary-btn lg" onClick={onOpenStudio}>
                  Open Active Flow in Studio →
                </button>
              </div>
            </div>

            {/* Key Stats Mini Artboard */}
            <div className="mcp-stats-card">
              <div className="mcp-stat-item">
                <span className="mcp-stat-num tabular">{MCP_TOOL_CATALOG.length}</span>
                <span className="mcp-stat-label">Safe MCP Tools</span>
              </div>
              <div className="mcp-stat-item">
                <span className="mcp-stat-num tabular">7</span>
                <span className="mcp-stat-label">Live Resources</span>
              </div>
              <div className="mcp-stat-item">
                <span className="mcp-stat-num tabular">4</span>
                <span className="mcp-stat-label">Agent Prompts</span>
              </div>
              <div className="mcp-stat-item">
                <span className="mcp-stat-num tabular">100%</span>
                <span className="mcp-stat-label">Zod Validated</span>
              </div>
            </div>
          </div>
        </div>

        {/* Official Brand Logo Dock */}
        <div className="mcp-clients-dock" aria-label="Supported AI Agents and Clients">
          <span className="mcp-dock-label">Works natively with</span>
          <div className="mcp-dock-pills">
            {CLIENT_CONFIGS.filter((c) => c.id !== 'claude-desktop').map((client) => {
              const Icon = client.icon;
              const isSelected =
                selectedClient === client.id ||
                (client.id === 'claude-code' && selectedClient === 'claude-desktop');
              return (
                <button
                  key={client.id}
                  type="button"
                  className={`mcp-client-pill ${isSelected ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedClient(client.id);
                    connectSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                >
                  <span className="mcp-client-icon-wrap">
                    <Icon size={18} />
                  </span>
                  <span>{client.shortName}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Connect Your Agent — 1-Click Config Hub */}
      <section ref={connectSectionRef} className="mcp-section" aria-labelledby="mcp-connect-heading">
        <div className="mcp-section-head">
          <div>
            <span className="mcp-kicker">1-CLICK AGENT SETUP</span>
            <h3 id="mcp-connect-heading" className="mcp-section-title">
              Connect Claude, Codex, Antigravity &amp; more
            </h3>
          </div>

          <div className="topbar-seg" role="group" aria-label="MCP Transport">
            <button
              type="button"
              className={`seg-btn ${transport === 'http' ? 'active' : ''}`}
              aria-pressed={transport === 'http'}
              onClick={() => setTransport('http')}
            >
              Streamable HTTP
            </button>
            <button
              type="button"
              className={`seg-btn ${transport === 'stdio' ? 'active' : ''}`}
              aria-pressed={transport === 'stdio'}
              onClick={() => setTransport('stdio')}
            >
              Local Stdio
            </button>
          </div>
        </div>

        {/* Client Tabs with Official Brand Icons */}
        <div className="mcp-client-tabs" role="tablist" aria-label="AI Client Setup Guides">
          {CLIENT_CONFIGS.map((client) => {
            const Icon = client.icon;
            const active = selectedClient === client.id;
            return (
              <button
                key={client.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`mcp-client-tab ${active ? 'active' : ''}`}
                onClick={() => setSelectedClient(client.id)}
              >
                <span className="mcp-tab-icon">
                  <Icon size={20} />
                </span>
                <span className="mcp-tab-copy">
                  <strong>{client.name}</strong>
                  <span>{client.badge}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="mcp-connect-grid">
          {/* Selected Client Snippet Card */}
          <div className="mcp-config-card">
            <div className="mcp-config-head">
              <div className="mcp-config-title-group">
                <span className="mcp-config-logo">
                  <activeClient.icon size={22} />
                </span>
                <div>
                  <strong>{activeClient.name}</strong>
                  <span className="mcp-config-path" translate="no">
                    {activePathLabel}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="primary-btn"
                onClick={() => void copyText(activeSnippet, `cfg-${activeClient.id}-${transport}`)}
              >
                {copiedId === `cfg-${activeClient.id}-${transport}` ? (
                  <>
                    <IconCheck size={13} />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <IconCopy size={13} />
                    <span>Copy Config</span>
                  </>
                )}
              </button>
            </div>

            <pre className="mcp-code-block" translate="no" tabIndex={0}>
              <code>{activeSnippet}</code>
            </pre>

            <div className="mcp-config-foot">
              <span>{activeClient.note}</span>
              <span className="mcp-endpoint-tag" translate="no">
                {transport === 'http' ? MCP_HTTP_URL : 'npm run build && npm run dev:api'}
              </span>
            </div>
          </div>

          {/* Starter Prompts Card */}
          <div className="mcp-prompts-card">
            <div className="mcp-prompts-head">
              <strong>Try Asking Your Agent</strong>
              <span>Copy any prompt into {activeClient.shortName}</span>
            </div>
            <div className="mcp-prompt-list">
              {STARTER_PROMPTS.map((item, idx) => {
                const key = `prompt-${idx}`;
                return (
                  <div key={item.title} className="mcp-prompt-item">
                    <div className="mcp-prompt-item-top">
                      <strong>{item.title}</strong>
                      <button
                        type="button"
                        className="ghost-sm-btn"
                        onClick={() => void copyText(item.prompt, key)}
                      >
                        {copiedId === key ? (
                          <>
                            <IconCheck size={12} /> Copied
                          </>
                        ) : (
                          <>
                            <IconCopy size={12} /> Copy
                          </>
                        )}
                      </button>
                    </div>
                    <p>“{item.prompt}”</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Live Interactive MCP Playground + Real-Time Phone Preview */}
      <section
        ref={playgroundSectionRef}
        className="mcp-section"
        aria-labelledby="mcp-playground-heading"
      >
        <div className="mcp-section-head">
          <div>
            <span className="mcp-kicker">LIVE INTERACTIVE WORKBENCH</span>
            <h3 id="mcp-playground-heading" className="mcp-section-title">
              Test any MCP action on your live flow
            </h3>
          </div>
          <div className="mcp-play-head-actions">
            <button
              type="button"
              className="secondary-btn"
              disabled={!canUndo}
              onClick={onUndo}
            >
              <IconUndo size={13} />
              <span>Undo Edit</span>
            </button>
            <button type="button" className="primary-btn" onClick={onOpenStudio}>
              Inspect in Studio →
            </button>
          </div>
        </div>

        {/* One-Click Quick Action Chips */}
        <div className="mcp-quick-strip" role="group" aria-label="Quick MCP Actions">
          {quickActions.map((qa) => (
            <button
              key={qa.label}
              type="button"
              className="mcp-quick-chip"
              disabled={running}
              onClick={() => void runQuickPreset(qa.tool, qa.args)}
            >
              <IconPlay size={11} />
              <span>{qa.label}</span>
            </button>
          ))}
        </div>

        <div className="mcp-playground-grid">
          {/* Left: Tool Runner & JSON Response */}
          <div className="mcp-runner-panel">
            <div className="mcp-runner-row">
              <div className="field" style={{ flex: 1 }}>
                <label htmlFor="mcp-tool-select">MCP Tool ({MCP_TOOL_CATALOG.length})</label>
                <select
                  id="mcp-tool-select"
                  value={selectedToolName}
                  onChange={(e) => {
                    const next = MCP_TOOL_CATALOG.find((t) => t.name === e.target.value);
                    if (next) selectToolForPlayground(next, false);
                  }}
                >
                  {CATEGORY_LABELS.filter((c) => c.id !== 'all').map((cat) => (
                    <optgroup key={cat.id} label={cat.label}>
                      {MCP_TOOL_CATALOG.filter((t) => t.category === cat.id).map((t) => (
                        <option key={t.name} value={t.name}>
                          {t.name} — {t.title}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
              <span
                className={`mcp-safety-pill ${safetyBadgeMeta(activeTool.safetyLevel).className}`}
              >
                {safetyBadgeMeta(activeTool.safetyLevel).label}
              </span>
            </div>

            <p className="mcp-runner-desc">{activeTool.description}</p>

            <div className="field">
              <div className="sublist-header">
                <label htmlFor="mcp-args-editor">Tool Arguments (JSON)</label>
                <button
                  type="button"
                  className="ghost-sm-btn"
                  onClick={() =>
                    setArgsText(
                      JSON.stringify(hydrateArgsForFlow(activeTool, flow, activeScreen.id), null, 2),
                    )
                  }
                >
                  Reset Example
                </button>
              </div>
              <textarea
                id="mcp-args-editor"
                className="mcp-json-input"
                rows={7}
                spellCheck={false}
                value={argsText}
                onChange={(e) => setArgsText(e.target.value)}
              />
            </div>

            <div className="mcp-runner-actions">
              <button
                type="button"
                className="primary-btn lg"
                disabled={running}
                onClick={() => void runCustomTool()}
              >
                <IconPlay size={13} />
                <span>{running ? 'Executing…' : `Run ${activeTool.name}`}</span>
              </button>
              <span className="mcp-runner-meta tabular">
                Active flow: <strong>{flow.name}</strong> ({flow.screens.length} screens)
              </span>
            </div>

            <div className="mcp-result-box">
              <div className="mcp-result-head">
                <span className="mcp-result-label">MCP Tool Response</span>
                {lastResult && (
                  <span className={`mcp-res-status ${lastResult.ok ? 'ok' : 'err'}`}>
                    {lastResult.ok ? '200 OK' : 'Guardrail Rejected'}
                  </span>
                )}
              </div>
              <pre className="mcp-code-block compact" translate="no" tabIndex={0}>
                {lastResult
                  ? JSON.stringify(
                      {
                        ok: lastResult.ok,
                        tool: lastResult.tool,
                        summary: lastResult.summary,
                        revision: lastResult.revision,
                        ...(lastResult.error ? { error: lastResult.error } : {}),
                        ...(lastResult.warnings?.length ? { warnings: lastResult.warnings } : {}),
                        ...(lastResult.data !== undefined ? { data: lastResult.data } : {}),
                      },
                      null,
                      2,
                    )
                  : '// Click any Quick Action chip or "Run" above to execute a live MCP tool against the active flow.'}
              </pre>
            </div>
          </div>

          {/* Right: Live Synced Phone Spotlight Preview */}
          <div className="mcp-preview-panel">
            <div className="mcp-preview-stage">
              <div className="mcp-preview-badge">
                <span className="mcp-status-dot live-pulse" aria-hidden="true" />
                <span>Live Flow Canvas · {activeScreen.name}</span>
              </div>
              <div className="mcp-phone-wrap">
                <PhonePreview
                  flow={flow}
                  device={previewDevice}
                  scale={0.5}
                  colorMode={colorMode}
                  selectedScreenId={activeScreen.id}
                  interactive={false}
                  resetSignal={0}
                />
              </div>
            </div>

            <div className="mcp-screen-strip" aria-label="Switch Live Preview Screen">
              {flow.screens.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  className={`mcp-screen-chip ${s.id === activeScreen.id ? 'active' : ''}`}
                  onClick={() => onSelectScreen(s.id)}
                >
                  <span className="tabular">{idx + 1}.</span> {s.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 4. Complete Safe Capabilities Catalog */}
      <section className="mcp-section" aria-labelledby="mcp-catalog-heading">
        <div className="mcp-section-head">
          <div>
            <span className="mcp-kicker">SAFE ACTION SURFACE</span>
            <h3 id="mcp-catalog-heading" className="mcp-section-title">
              Every safe Studio capability exposed to agents
            </h3>
          </div>

          <div className="tpl-search-wrap">
            <label htmlFor="mcp-tool-search" className="sr-only">
              Search MCP tools
            </label>
            <input
              id="mcp-tool-search"
              type="search"
              autoComplete="off"
              placeholder="Search theme, layers, branching, code…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="tpl-cats" role="tablist" aria-label="Tool Categories">
          {CATEGORY_LABELS.map((cat) => {
            const count =
              cat.id === 'all'
                ? MCP_TOOL_CATALOG.length
                : MCP_TOOL_CATALOG.filter((t) => t.category === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={categoryFilter === cat.id}
                className={`tpl-cat-btn ${categoryFilter === cat.id ? 'active' : ''}`}
                onClick={() => setCategoryFilter(cat.id)}
              >
                {cat.label} <span className="mcp-cat-count tabular">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="mcp-tools-grid">
          {filteredTools.map((tool) => {
            const badge = safetyBadgeMeta(tool.safetyLevel);
            return (
              <article key={tool.name} className="mcp-tool-card">
                <div className="mcp-tool-card-top">
                  <code className="mcp-tool-name" translate="no">
                    {tool.name}
                  </code>
                  <span className={`mcp-safety-pill ${badge.className}`}>{badge.label}</span>
                </div>
                <h4 className="mcp-tool-title">{tool.title}</h4>
                <p className="mcp-tool-desc">{tool.description}</p>
                <div className="mcp-tool-foot">
                  <span className="mcp-tool-cat">{tool.category}</span>
                  <button
                    type="button"
                    className="ghost-sm-btn"
                    onClick={() => selectToolForPlayground(tool, true)}
                  >
                    Try in Playground ↗
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 5. Safety Guardrails & Live Agent Activity Audit Stream */}
      <section className="mcp-section" aria-labelledby="mcp-safety-heading">
        <div className="mcp-section-head">
          <div>
            <span className="mcp-kicker">AGENT SAFETY &amp; AUDITABILITY</span>
            <h3 id="mcp-safety-heading" className="mcp-section-title">
              Built for autonomous agents without breaking your app
            </h3>
          </div>
        </div>

        <div className="mcp-guardrails-grid">
          <div className="mcp-guard-card">
            <span className="mcp-guard-num">01</span>
            <h4>Strict Zod Schema Firewall</h4>
            <p>
              Every tool call validates atomically against <code>FlowSchema</code> and{' '}
              <code>BlockSchema</code> before commit. Invalid inputs are cleanly rejected without
              mutating workspace state.
            </p>
          </div>
          <div className="mcp-guard-card">
            <span className="mcp-guard-num">02</span>
            <h4>Invariant &amp; URL Protection</h4>
            <p>
              Blocks deleting the last screen or last layer, auto-repairs dangling transitions, and
              rejects unsafe URL protocols (such as <code>javascript:</code> or{' '}
              <code>data:</code>) on media assets.
            </p>
          </div>
          <div className="mcp-guard-card">
            <span className="mcp-guard-num">03</span>
            <h4>Draft Isolation &amp; Instant Undo</h4>
            <p>
              All design, layer, theme, and branching mutations apply safely to your live draft with
              50-step Undo history. Production OTA publishing requires explicit{' '}
              <code>confirm: true</code>.
            </p>
          </div>
          <div className="mcp-guard-card">
            <span className="mcp-guard-num">04</span>
            <h4>MCP Tool Annotations &amp; SSE Feed</h4>
            <p>
              Declares standard <code>readOnlyHint</code> and <code>destructiveHint</code> metadata
              for Claude, Codex, and Antigravity approval prompts, with every action logged live
              below.
            </p>
          </div>
        </div>

        {/* Live Agent Activity Feed */}
        <div className="mcp-activity-panel">
          <div className="mcp-activity-head">
            <div className="mcp-activity-title">
              <span className={`mcp-status-dot ${mcpLiveConnected ? 'live-pulse' : ''}`} />
              <strong>Live Agent Activity Log</strong>
              <span className="count-badge tabular">{activity.length}</span>
            </div>
            <span className="mcp-activity-sub">
              Streams real-time tool invocations from Claude, Codex, Antigravity &amp; Playground
            </span>
          </div>

          {activity.length === 0 ? (
            <div className="mcp-activity-empty">
              No MCP actions recorded yet. Run a tool in the Playground above or connect Claude,
              Codex, or Antigravity to <code>{MCP_HTTP_URL}</code> to watch live events appear here.
            </div>
          ) : (
            <ul className="mcp-activity-list">
              {activity.slice(0, 15).map((entry) => (
                <li key={entry.id} className={`mcp-activity-row ${entry.ok ? 'ok' : 'err'}`}>
                  <span className={`mcp-act-pill ${entry.ok ? 'ok' : 'err'}`}>
                    {entry.ok ? 'OK' : 'Blocked'}
                  </span>
                  <code className="mcp-act-tool" translate="no">
                    {entry.tool}
                  </code>
                  <span className="mcp-act-summary">{entry.summary}</span>
                  <span className="mcp-act-actor">{entry.actor}</span>
                  <span className="mcp-act-time tabular">
                    {entry.durationMs}ms ·{' '}
                    {new Date(entry.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </main>
  );
}
