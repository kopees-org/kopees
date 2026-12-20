# Roadmap

This is the direction Kopees is heading. It's a plan, not a promise, and it changes with feedback. Want to influence it? Open a discussion or a Proposal issue. Want to help build it? Items marked 🙋 are good places for contributors to start.

## Now: open-source foundations

- [x] Apache-2.0 SDK, core and MCP; AGPL-3.0 API and Studio
- [x] Contributor guide, code of conduct, security policy, governance
- [x] CI on every PR (build, typecheck, tests, DCO, secret scan)
- [ ] Automated npm releases of `@kopees/*` with Changesets
- [ ] One-command local stack (`npm run dev`)
- [ ] Self-hosting guide: Node, your own Cloudflare account, and Docker
- [ ] Contract tests for the public API, plus old-flow fixtures that must always parse

## Next: make it easy to adopt

- [ ] Documentation site (docs.kopees.com): quick start, block reference, SDK props, self-hosting, MCP 🙋
- [ ] More blocks: rating, date picker, slider, video, carousel 🙋
- [ ] Studio accessibility and keyboard-shortcut polish 🙋
- [ ] Smaller type output for `@kopees/core` (Zod-inferred `.d.ts` is large) 🙋
- [x] Persistent storage for the Node server (SQLite via `DATABASE_PATH`) for self-hosters
- [x] Workspace API keys: secret and publishable, stored hashed, revocable
- [x] Live "is my app connected?" check in Studio (Connect app), plus SDK `debug` logs and `verifyKopeesSetup()`
- [ ] Example apps: bare React Native, Expo Router 🙋
- [ ] Regional speed on Cloudflare: edge key cache, D1 read replicas, Durable Objects placed near each workspace

## Later: grow the platform

- [ ] Kopees Cloud: teams, multiple workspaces and per-workspace keys on kopees.com
- [ ] Data residency: choose where a workspace's data lives (Asia-Pacific, EU, US)
- [ ] Richer experiments: targeting rules, statistical significance in analytics
- [ ] Native SDKs: Swift (iOS), Kotlin (Android), Flutter 🙋
- [ ] Web SDK
- [ ] Localization of flow copy
- [ ] Plugin points for custom blocks published as npm packages

## Not planned

- Paywalls, pricing, trials or billing. Kopees is onboarding only: a flow ends with `onComplete(answers)` and your app decides what comes next. The legacy `paywall_handoff` (trial timeline) block still renders in older flows, but Studio and MCP no longer offer it.
