---
"@kopees/mcp": patch
---

Restore the `kopees-mcp` command. npm 11 drops `bin` entries whose path starts with `./`, so 0.1.0 shipped without it; `npx @kopees/mcp` and `kopees-mcp` work again.
