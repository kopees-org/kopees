#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { HttpBridgeWorkspaceAdapter } from './bridge.js';
import { MCP_TOOL_CATALOG } from './engine.js';
import { createKopeesMcpServer } from './server.js';

function parseArgs(argv: string[]) {
  let apiUrl = process.env.KOPEES_API_URL ?? process.env.ONBOARDKIT_API_URL ?? 'http://localhost:8787';
  let apiKey = process.env.KOPEES_API_KEY ?? process.env.ONBOARDKIT_API_KEY ?? process.env.STUDIO_API_KEY ?? 'dev_studio_key';
  let actorName = process.env.KOPEES_MCP_ACTOR ?? process.env.ONBOARDKIT_MCP_ACTOR ?? 'mcp-stdio-agent';
  let listTools = false;
  let showHelp = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--api-url' && argv[i + 1]) {
      apiUrl = argv[++i]!;
    } else if (arg === '--api-key' && argv[i + 1]) {
      apiKey = argv[++i]!;
    } else if (arg === '--actor' && argv[i + 1]) {
      actorName = argv[++i]!;
    } else if (arg === '--list-tools') {
      listTools = true;
    } else if (arg === '--help' || arg === '-h') {
      showHelp = true;
    }
  }

  return { apiUrl, apiKey, actorName, listTools, showHelp };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.showHelp) {
    console.error(`Kopees MCP Server (stdio)
Usage: kopees-mcp [options]

Options:
  --api-url <url>   Live Kopees Edge API URL, e.g. https://api.kopees.com (default: http://localhost:8787)
  --api-key <key>   Kopees workspace key (required for api.kopees.com; local default: dev_studio_key)
  --actor <name>    Client label recorded in Studio's live activity feed
  --list-tools      Print all ${MCP_TOOL_CATALOG.length} safe MCP tools as JSON and exit
  -h, --help        Show this help message

Environment: KOPEES_API_URL, KOPEES_API_KEY, KOPEES_MCP_ACTOR
`);
    process.exit(0);
  }

  if (opts.listTools) {
    console.log(JSON.stringify(MCP_TOOL_CATALOG, null, 2));
    process.exit(0);
  }

  const adapter = new HttpBridgeWorkspaceAdapter({
    apiUrl: opts.apiUrl,
    apiKey: opts.apiKey,
  });

  const server = createKopeesMcpServer({
    adapter,
    library: adapter.library,
    actorName: opts.actorName,
    apiUrl: opts.apiUrl,
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Strictly log to stderr so stdout remains clean for JSON-RPC frames
  console.error(
    `[kopees-mcp] Ready on stdio (${MCP_TOOL_CATALOG.length} tools) · Live bridge: ${opts.apiUrl}`,
  );
}

main().catch((err) => {
  console.error('[kopees-mcp] Fatal startup error:', err);
  process.exit(1);
});
