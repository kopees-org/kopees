---
name: mcp-tool-change
description: Use when adding, changing or debugging a Kopees MCP tool, resource or prompt in packages/mcp, or the /mcp HTTP transport in apps/api.
---

# MCP tool changes

## Where things live
- `packages/mcp/src/engine.ts`: `MCP_TOOL_DEFINITIONS`. Each tool has a name, a description, a Zod input shape and a handler that works on the `WorkspaceAdapter`. Edits must validate atomically against `FlowSchema` and push an undo snapshot.
- `packages/mcp/src/templates.ts`: the complete starter flows, shared with Studio's Templates page.
- `packages/mcp/src/catalog.ts`: theme presets, screen templates, the element catalog, and the `createMcpBlockByKind` / `createMcpScreenFromTemplate` factories.
- `packages/mcp/src/server.ts`: tool, resource and prompt registration for the MCP SDK.
- `packages/mcp/src/bridge.ts`: the HTTP bridge to the live API workspace. `cli.ts` is the stdio entry (`--api-url`).
- `apps/api/src/app.ts`: `/mcp` Streamable HTTP, plus `/v1/mcp/tools` and `/v1/mcp/execute`.
- Studio's AI tools page (`apps/studio/src/McpPage.tsx`) lists every tool from the catalog by itself. Setup snippets are in `apps/studio/src/aiTools.ts`.

## Rules
- Tools that change live apps (`publish_flow_ota`, `set_flow_traffic`, `start_campaign`, `update_campaign`, `end_campaign`) must require `confirm: true`.
- Write tool descriptions for agents: say what the tool does, its key args, and its safety notes.
- The tool count is written in `CLAUDE.md`, `docs/ARCHITECTURE.md` and `packages/mcp/README.md`. Update it when it changes.

## Verify
`npm run build --workspace=@kopees/core && npm run build --workspace=@kopees/mcp && npx vitest run packages/mcp`. Then `npm run dev:api` and try the tool from the Studio MCP playground.
