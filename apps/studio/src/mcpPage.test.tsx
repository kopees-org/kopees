import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEMO_FLOW } from '@kopees/core';
import { MCP_TOOL_CATALOG } from '@kopees/mcp/engine';
import { McpPage } from './McpPage';

describe('@kopees/studio MCP Showcase page', () => {
  it('renders cleanly with official brand SVG icons for Claude, Codex, Antigravity, MCP, Cursor, Windsurf, VS Code, and Gemini CLI', () => {
    const html = renderToStaticMarkup(
      <McpPage
        flow={DEMO_FLOW}
        selectedScreenId={DEMO_FLOW.entryScreenId}
        mcpLiveConnected={true}
        activity={[]}
        canUndo={false}
        onSelectScreen={() => {}}
        onExecuteTool={async () => ({
          ok: true,
          tool: 'get_flow_overview',
          summary: 'ok',
          revision: 1,
        })}
        onUndo={() => {}}
        onOpenStudio={() => {}}
      />,
    );

    // Official brand icon <title> markers & client names
    expect(html).toContain('<title>Model Context Protocol</title>');
    expect(html).toContain('<title>Claude</title>');
    expect(html).toContain('<title>OpenAI Codex</title>');
    expect(html).toContain('<title>Google Antigravity</title>');
    expect(html).toContain('<title>Cursor</title>');
    expect(html).toContain('<title>Windsurf</title>');
    expect(html).toContain('<title>Visual Studio Code</title>');
    expect(html).toContain('<title>Gemini CLI</title>');

    // Live bridge indicator & tool count
    expect(html).toContain('Live SSE Bridge · localhost:8787/mcp');
    expect(html).toContain(`${MCP_TOOL_CATALOG.length} SAFE TOOLS`);

    // Key MCP tools visible in the capabilities catalog
    for (const toolName of [
      'apply_theme_preset',
      'add_screen',
      'add_element',
      'update_element',
      'update_element_layout',
      'set_screen_transitions',
      'simulate_prototype_flow',
      'generate_sdk_code',
      'publish_flow_ota',
    ]) {
      expect(html).toContain(toolName);
    }
  });
});
