# Roadmap

This is the direction Kopees is heading. The step-by-step plan with status is in [`docs/LAUNCH_PLAN.md`](docs/LAUNCH_PLAN.md). It's a plan, not a promise, and it changes with feedback. Want to influence it? Open a discussion or a Proposal issue. Want to help build it? Items marked 🙋 are good places for contributors to start.

## Now: open-source foundations

- [x] Apache-2.0 SDK, core and MCP; AGPL-3.0 API and Studio
- [x] Contributor guide, code of conduct, security policy, governance
- [x] CI on every PR (build, typecheck, tests, DCO, secret scan)
- [x] Automated npm releases of `@kopees/*` with Changesets
- [x] One-command local stack (`npm run dev`)
- [x] Self-hosting guide: Node, your own Cloudflare account, and Docker
- [x] Contract tests for the public API, plus old-flow fixtures that must always parse

## Next: make it easy to adopt

- [ ] Documentation site (docs.kopees.com): quick start, block reference, SDK props, self-hosting, MCP 🙋
- [ ] More blocks: rating, date picker, slider, video, carousel 🙋
- [ ] Studio accessibility and keyboard-shortcut polish 🙋
- [ ] Smaller type output for `@kopees/core` (Zod-inferred `.d.ts` is large) 🙋
- [x] Persistent storage for the Node server (SQLite via `DATABASE_PATH`) for self-hosters
- [x] Workspace API keys: secret and publishable, stored hashed, revocable
- [x] Live "is my app connected?" check in Studio (Connect app), plus SDK `debug` logs and `verifyKopeesSetup()`
- [x] Faster, smoother SDK: images load ahead, the time limit covers storage too, transitions match Studio, "reduce motion" is respected, and apps can read how long each screen took (in the next npm release)
- [x] Original, launch-quality templates for common app categories
- [ ] Example apps: bare React Native, Expo Router 🙋
- [x] Regional speed on Cloudflare: edge key cache and D1 read replicas (Durable Object placement comes with data residency)

## Later: grow the platform

- [x] Kopees Cloud basics: sign-in, workspaces and per-workspace keys on kopees.com
- [x] AI agent in Studio: describe a change, and it edits the flow with the MCP tools (bring your own key when self-hosting)
- [x] Many flows per workspace, with traffic shares per platform
- [x] Campaigns: several A/B tests on one placement, with results per campaign
- [x] Analytics page: starts, completions and screen funnels by date, platform and flow
- [x] Several workspaces per person, one for each app or brand
- [x] Team invites by email, or by link when the server sends no email
- [x] Data residency: choose where a workspace's data lives (EU or US, or Asia-Pacific as a preference)
- [x] Analytics storage for large event volumes
- [ ] Richer campaigns: audiences by app version, country and custom attributes; more goals
- [x] Native SDKs: Swift (iOS, [published](https://github.com/kopees-org/kopees-ios)), Kotlin (Android, [published](https://central.sonatype.com/artifact/com.kopees/kopees-android)), Flutter ([published](https://pub.dev/packages/kopees))
- [x] Layer order, simple shapes and easier adding in the editor
- [x] Templates in new styles: 3D, depth, classic, aesthetic and modern
- [x] Upload pictures, video and animations
- [x] Fonts, interactions, sounds and calculated results in Studio (in apps with the next SDK release)
- [ ] Make pictures and motion with AI
- [ ] Sign in with an email address
- [x] Paid plans for the hosted version. Self-hosting stays free and complete
- [ ] Web SDK
- [ ] Localization of flow copy
- [ ] Plugin points for custom blocks published as npm packages

## Not planned

- Paywalls, pricing, trials or billing **in flows**. Kopees is onboarding only: a flow ends with `onComplete(answers)` and your app decides what comes next. The legacy `paywall_handoff` (trial timeline) block still renders in older flows, but Studio and MCP no longer offer it.
