# @kopees/mcp

A [Model Context Protocol](https://modelcontextprotocol.io) server for [Kopees](https://github.com/kopees-org/kopees). It lets AI agents (Claude, Cursor, Codex and others) design, edit, validate and publish mobile onboarding flows. Every edit is validated against the flow schema and can be undone. Publishing over the air requires explicit confirmation.

## What the tools cover

48 tools, listed by `npx -y @kopees/mcp --list-tools`:

- **Flows:** list, create, open and archive the workspace's flows, load a template, import JSON, undo and redo.
- **Screens and elements:** add, edit, reorder, duplicate and remove; layout, icons, animation, tap actions, transitions, calculated results, theme, fonts and flow-map notes.
- **Checks:** validate a flow, simulate it, read its analytics, and generate the SDK code.
- **Live apps:** publish, set each flow's share of users, and start, change or end campaigns. These need `confirm: true`.

## Run over stdio

```bash
npx -y @kopees/mcp --api-url http://localhost:8787 --api-key dev_studio_key
```

| Option | Env var | Default |
|---|---|---|
| `--api-url` | `KOPEES_API_URL` | `http://localhost:8787` |
| `--api-key` | `KOPEES_API_KEY` | `dev_studio_key` (local development only) |
| `--actor` | `KOPEES_MCP_ACTOR` | `mcp-stdio-agent` |
| `--list-tools` | | Prints the tools and exits |

A Kopees API also serves the same tools over Streamable HTTP at `/mcp`.

## Use as a library

```ts
import { createKopeesMcpServer } from '@kopees/mcp';
```

## License

[Apache-2.0](./LICENSE)
