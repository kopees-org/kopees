---
'@kopees/core': minor
'@kopees/mcp': minor
---

iOS and Android can have separate traffic splits. `ExperimentVariant` takes optional `platformWeights`, `variantsForPlatform` returns a platform's shares, and a placement can hold up to 200 variants (was 5). The new MCP tool `set_flow_traffic` makes one flow live or shares users by percentage, and requires `confirm: true`.
