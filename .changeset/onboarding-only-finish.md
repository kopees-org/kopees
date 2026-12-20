---
'@kopees/core': patch
'@kopees/mcp': minor
---

Kopees is onboarding only. Flow validation messages now say "Finish" instead of "Paywall Handoff". `DEMO_FLOW` ends on a "Plan Ready" screen instead of a trial timeline. The MCP screen-template and element catalogs no longer list `paywall_handoff`, and the built-in starter flows end on an "All Set" screen. The generated React Native snippet takes an `onFinished` callback. The `paywall_handoff` block remains in the schema and the SDK renderer, so existing flows keep working, and MCP tools still accept it.
