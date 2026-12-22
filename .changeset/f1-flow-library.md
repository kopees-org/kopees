---
'@kopees/mcp': minor
---

A workspace can hold many flows, each with its own draft and undo history. New tools: `list_flows`, `create_flow` (blank or a copy), `open_flow` and `archive_flow`. Every other tool takes an optional `draftId` to work on one flow; without it, tools use the current flow as before. `load_flow_template` now keeps the flow's placement and variant, so publishing can't replace another flow.
