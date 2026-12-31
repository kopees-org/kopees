# Launch plan

This is the working plan for launching kopees.com, the managed cloud, on top of the open-source project. It's the single source of truth for **what we're building next, in what order, and where each step stands**.

| Document | What it's for |
|---|---|
| `docs/LAUNCH_PLAN.md` (this file) | The plan: phases, steps, decisions, status and open items |
| `docs/DELIVERABLES_AND_ACCEPTANCE.md` | Acceptance checklist: what "done" means for each step, ticked as steps merge |
| `progress.md` | Iteration log: what changed in each PR and how it was verified |
| `ROADMAP.md` | Public direction for users and contributors (Now / Next / Later) |
| `DESIGN.md` | Visual and interaction spec, including "Studio UX v2" |

**How we work:**
- One PR per step. Phases 7 to 10, and the steps of Phase 12, run at the same time, except for schema changes, which go one at a time.
- Every PR passes the 7 required CI checks and the `verify-and-log` skill (build, typecheck, tests, self-review, `progress.md`, deliverables). Schema changes also follow the `sdui-block-change` parity checklist.
- Each phase ends with a review by the maintainer before the next phase starts.
- Production deploys, OTA publishes, `wrangler secret` changes and npm releases (the "version packages" PR) wait for the maintainer's explicit OK.

**Scope:** Kopees is **onboarding only**. The flows people build have no paywalls, prices, trials or billing, and there is no wording about them in the editor, templates, samples or metrics. A flow ends with `onComplete(answers)`, and the app decides what comes next. What kopees.com itself costs (Phase 9) is a separate thing: it's on the pricing page and in the workspace's billing settings only.

Last updated: 2026-12-31 (see "Next up").

---

## Next up (pick up here)

**Kopees launched on 2026-12-31,** with the [launch post](https://kopees.com/blog) (#221). What comes next is in "Can wait until after launch" below, plus one idea that is [not decided yet](#later-idea-revenuecat-and-superwall).

State on 2026-12-30: everything in [Phase 12](#phase-12-finishing-the-product-before-launch) is built, live and released. Payments are on, and the first real purchase worked. The packages on npm are `@kopees/core` 0.13.0 and `@kopees/react-native` and `@kopees/mcp` 0.13.1. The iOS and Flutter SDKs are 0.3.0, and the Android SDK 0.3.1.

### Launch checklist

All done on 2026-12-31:

- [x] The Studio agent tried with the real model (iteration 169 in `progress.md`). The maintainer's sign-off of 3.5 is still open.
- [x] The launch post: every claim checked, approved by the maintainer, merged and live ([Phase 13](#phase-13-blog)).
- [x] The README's link to GitHub Discussions works: Discussions is on since 2026-12-30.
- [x] A budget alert in Cloudflare, and automatic top-up off for the Claude credit (set by the maintainer on 2026-12-30).
- [x] A check of production around the launch: small fixes from it are in #229.
- [x] The maintainer's final yes.

Can wait until after launch: a status page, request traces, editor step 7.4, browsing templates by style (8.4), own font files, AI pictures and motion (10.2, 10.3, 10.5), zod 4, a pass with VoiceOver and TalkBack and on a low-end Android phone, and the accountant's answer about income tax.

To remember: after 2027-01-06 16:32 UTC, check that the data of the deleted EU test workspace was erased.

### The road to launch

The maintainer added payments, a stronger editor, new templates and AI media on 2026-12-27. Several of these are built at the same time, each in its own thread and git worktree. Only one thread edits this file.

| Order | Phase | What | Before launch? |
|---|---|---|---|
| 1 | [7](#phase-7-an-editor-that-feels-like-a-design-tool) | Editor: layer order, simple shapes, easier adding | **Yes,** and live. Left: 7.4 |
| 2 | [8](#phase-8-new-template-styles) | Templates in new styles: 3D, depth, classic, aesthetic, modern | **Yes,** and live. Browsing by style can follow after launch |
| 3 | [9](#phase-9-pricing-and-payments) | Plans, limits, pricing page and Stripe payments | **Yes,** and on. The first real purchase worked (2026-12-30) |
| 4 | [10](#phase-10-media-and-ai-generation) | Media: uploads, video and Lottie | **Yes**, and done. AI pictures and motion come after launch |
| 5 | [12](#phase-12-finishing-the-product-before-launch) | Templates as new flows, email and email sign-in, a new sign-in page, more phones, a tidier Studio, and the SDK release | **Yes,** and done |
| 6 | [13](#phase-13-blog) | A blog on kopees.com | The first posts, yes. The rest follows |
| 7 | [11](#phase-11-company-legal-pages-and-go-live) | Company details, legal pages, last checks | **Yes** |

What depends on what:

- **Schema changes go one at a time.** Each change to the flow format reaches core, React Native, iOS, Android, Flutter, Studio and MCP in one pull request (`sdui-block-change`), so two at once would collide.
- **Add elements before launch, not after.** An SDK that meets an element it doesn't know refuses the whole flow and shows the saved or bundled one. Few apps depend on the SDKs yet, so this is the cheapest moment. After the last change, all SDKs get one new release (12.8).
- **Kopees launches with the paid plans** (2026-12-29). They are on, and the first real purchase worked on 2026-12-30.

Built and deployed: all of Phase 2b's Studio pages (Overview, Flows, Campaigns, Analytics, Settings), many flows per workspace with traffic shares (F.1–F.4), campaigns (C.1–C.4), the sidebar with campaigns and audiences (N.1–N.6), creating workspaces (U.9b), and invites by link (U.7b). The SDK work of Phase 4 is on npm in 0.5.0.

Still open from earlier phases:

1. **Phase 4 device check:** the iPhone simulator part passes (2026-12-23, results in `examples/expo-demo/device-check/README.md`). The maintainer also tried the demo app on an Android phone and an iPhone 16 (2026-12-24, both fine). Every SDK was tried with the Feature check flow on 2026-12-30: React Native on an iPhone and an Android phone, iOS on an iPhone, Android and Flutter on a phone. Left: VoiceOver and TalkBack, and a low-end Android.
2. **Phase 6:** the steps that wait on the maintainer (below).
3. **Analytics follow-ups:** notification opt-in is live (#133), and so are publishes and campaign changes marked on the charts (#134). Time to complete is live too (#135, with `@kopees/react-native` 0.8.0). Skips and back taps per screen are live (#137). The fallback rate (how often apps show a saved or bundled flow) is live (#139). Both need SDK 0.9.0, which is on npm (#138). Quiz answers are live (#140), and so is loading time (#141). Both work with SDK versions already in use. The filter by app version is live (#150). Left for later: the Ask bar.

4. **Phase 6b, native SDKs:** iOS is in `packages/ios` with a demo app in `examples/ios-demo`, Android in `packages/android` with `examples/android-demo`, and Flutter in `packages/flutter` with `examples/flutter-demo` ([ADR 0002](adr/0002-native-sdks.md)). iOS 0.1.0 is published ([`kopees-ios`](https://github.com/kopees-org/kopees-ios), released with `scripts/release-ios.sh`). Flutter 0.1.0 is on [pub.dev](https://pub.dev/packages/kopees). Android 0.1.0 is on [Maven Central](https://central.sonatype.com/artifact/com.kopees/kopees-android), released with the "Release Android SDK" workflow. Every release still needs the maintainer's OK.

Waiting on the maintainer: see the launch checklist above, and the open items below.

Working notes for a new session:
- Read `CLAUDE.md` first. Every step is one PR: run `verify-and-log`, tick `docs/DELIVERABLES_AND_ACCEPTANCE.md`, and update this file.
- For visual checks, run your own zero-config API and Studio on spare ports, because the maintainer's dev servers (with sign-in) often hold 8787 and 5173: `PORT=8797 npx tsx src/server.ts` in `apps/api`, and `KOPEES_API_PROXY=http://localhost:8797 npx vite --port 5183 --strictPort --bypass-lock` in `apps/studio`.
- The maintainer OK'd deploys of merged Studio and API steps "whenever relevant" (2026-12-22). Prod migrations, `wrangler secret` changes, OTA publishes and the version-packages PR still need an explicit OK.

## Status

| Phase | What | Status |
|---|---|---|
| 0 | Housekeeping (deploy, first npm releases, repo governance) | ✅ Done |
| 1 | Multi-tenant foundation and security | ✅ Done (one check open, below) |
| 1b | Regional data and latency | ✅ Done (R.4 folded into R.5) |
| 2 | Studio shell in the style of Figma and Framer | ✅ Done (2026-12-21) |
| **2b** | **Studio UX v2** | **✅ Built and deployed, with invite emails on since 2026-12-30. Follow-ups are in Deliverable 11** |
| 3 | AI chat agent in Studio | 🟡 Built and live. Left: 3.5, the maintainer's own try and sign-off |
| 4 | SDK speed and smoothness | 🟡 Loading, reliability, animation, memoized blocks and timings built; the device check is next |
| 5 | Original, launch-quality templates | ✅ Merged and deployed (#109, 2026-12-23) |
| 5b | Analytics storage at scale | ✅ Done and deployed (#110 to #114, [ADR 0001](adr/0001-analytics-store.md)) |
| 6 | Launch hardening and checklist | 🟡 Mostly done; the rest is in Phase 11 |
| **6b** | **Native SDKs: iOS (SwiftUI), then Android (Compose)** | **✅ Built and published, with Flutter too** |
| **7** | **An editor that feels like a design tool** | **🟡 7.1 to 7.3 are live. Left: 7.4, the everyday improvements** |
| **8** | **New template styles** | **🟡 Six new templates are live (#173), with no change to the format. Left: 8.4, browsing by style in Studio** |
| **9** | **Pricing and payments** | **✅ On in production since 2026-12-29, with Stripe as the seller, which handles sales tax. The first real purchase and cancellation worked on 2026-12-30** |
| **10** | **Media** | **✅ Uploads, video and Lottie are live. AI generation comes after launch** |
| **11** | **Company, legal pages and go-live** | **🟡 The legal pages and the pricing page are live, and a lawyer is fine with them. Launched on 2026-12-31** |
| **12** | **Finishing the product before launch** | **✅ All steps are live, and every SDK is released (2026-12-30)** |
| **13** | **Blog** | **🟡 Live since 2026-12-30 with the store rules post. The launch post followed on 2026-12-31. Left: the offline post on 2027-01-02 or 03, then the other drafts** |

### Open items waiting on the maintainer

- **Phase 3 setup:**
  - ~~add `ANTHROPIC_API_KEY` as a Wrangler secret~~ done (2026-12-22); the agent is on in production;
  - try a real chat at app.kopees.com, for the sign-off.
- ~~Cloudflare settings for kopees.com~~ done and checked (2026-12-30): `http` goes to `https`, `www.kopees.com` goes to `kopees.com` with the path and query kept, and Cloudflare no longer adds its analytics script.
- **Sign-in checks:** confirm a real browser sign-in at app.kopees.com with GitHub and with Google (Deliverable 8, 1.4).
- ~~Email from kopees.com~~ done (2026-12-30): sign-in codes and invites are sent from team@kopees.com, and a real one of each arrived.
- ~~First real purchase~~ done (2026-12-30): bought and canceled by the maintainer, who keeps the payment. A refund was tried in test mode only.
- **Phase 3.5 sign-off:** the maintainer will sign off later.
- **Company details:** the business is a sole proprietorship in Toronto, Ontario, under the maintainer's own name. The legal pages are live and a lawyer is fine with them (2026-12-29). Registering "Kopees" as a business name is put off (2026-12-27). See [Phase 11](#phase-11-company-legal-pages-and-go-live).
- **Typed answers in analytics:** ✅ the SDK leaves typed text out since #122 (2026-12-23). Apps on 0.6 or older keep sending it until they update.
- **Status page (decide later, 2026-12-23):** a hosted service, so it stays up when Kopees is down. Recommended: Instatus's free plan (15 checks, every 2 minutes, 200 subscribers; an own address costs $20 a month). UptimeRobot is cheaper with an own address ($10 a month), but its free checks run every 5 minutes. Better Stack's free plan is for personal projects only. Prices as of 2026-12-23. The maintainer creates the account.
- **Request traces:** 1% of requests, or not at all. They count toward Cloudflare usage.
- ~~GitHub Discussions~~ on since 2026-12-30.
- ~~Alerts when costs jump~~ done (2026-12-30): a budget alert in Cloudflare (Manage Account → Billing → Billable Usage). It sends an email and never stops the service. For the AI agent, prepaid credit with automatic top-up off is the limit.

---

## Decisions

| Date | Decision |
|---|---|
| 2026-12-20 | kopees.com is **multi-tenant**: OAuth sign-in, a workspace per team, secret and publishable API keys, D1 as the system of record, and a Durable Object per workspace. Self-hosting stays single-workspace and zero-config. |
| 2026-12-20 | AI agent: a **hosted Claude key with per-workspace daily limits**. Self-hosters bring their own `ANTHROPIC_API_KEY`, and the agent is hidden without one. |
| 2026-12-20 | Studio: a new shell in the style of Figma and Framer, with existing features ported into it. |
| 2026-12-23 | Templates: calm motion (few moving stickers, a short and slow slide), real photos in some, and a chevron as a choice for the back button. |
| 2026-12-23 | Templates have to look bold and different from each other: stickers, moving slides, reviews and pickers for height and weight. Made-up reviews are allowed in a template, but such a flow can't be published until they are replaced. |
| 2026-12-20 | Templates must be original: remove brand-named templates (trademark risk). |
| 2026-12-20 | Native iOS SDK in a separate repo after Phase 4, distributed through Swift Package Manager. Changed on 2026-12-24, below. |
| 2026-12-20 | R.4 (Durable Object placement) folds into R.5 (data residency). New workspace objects already land near their creator. |
| 2026-12-21 | Studio UX v2 (Phase 2b) is adopted from reference patterns (no third-party branding). Publish is the one blue fill. Invites go out by email. Modes: Editor ⌥1, A/B tests ⌥2, Analytics ⌥3, Connect ⌥4, Settings ⌥5. |
| 2026-12-22 | Agent **memory** uses Claude's memory tool (`memory_20250818`, the SDK's `betaMemoryTool` with our own handlers), stored per workspace in D1, visible and clearable in Studio. **No RAG for now:** the agent reads the flow through tools, and the block and template reference is small enough for the cached system prompt (step 3.3). Revisit RAG if a large knowledge base appears (docs, many flows per workspace). |
| 2026-12-21 | Agent model: **`claude-opus-5-5` at `medium` effort**, overridable with `AGENT_MODEL` and `AGENT_EFFORT`. The loop runs on the Messages API inside the workspace's Durable Object (the tools act on the live draft there), with server-side refusal fallbacks on. The daily limit counts **replies (turns)**, not model calls. |
| 2026-12-23 | **Analytics store:** people are counted in each workspace's Durable Object; events go through Cloudflare Queues and are archived to R2. Chosen over Workers Analytics Engine, ClickHouse and Postgres ([ADR 0001](adr/0001-analytics-store.md)). |
| 2026-12-22 | **Storage split.** D1 stays the store for the control plane (accounts, sessions, workspaces, keys, agent usage): small, edge-close and serverless. Analytics events get their own store built for large append-heavy data (Phase 5b), instead of the 50,000-event cap per workspace in Durable Object storage. Which store is decided in step A.1. |
| 2026-12-22 | **Email invites use Cloudflare Email Service** (the Worker's `send_email` binding), not a third-party provider such as Resend: no extra vendor or API key for an open-source project already on Cloudflare. Email sending sits behind a small `Mailer` interface. Self-hosters on Node with no mailer get a copyable invite link in Studio, so zero config still works. |
| 2026-12-22 | **One brand is one workspace,** with many flows (10 to 12 or more). One flow is live, or users are split by percentage, with separate splits for iOS and Android. |
| 2026-12-22 | **Campaigns** replace single A/B tests: several per placement, in order, each with its own flows and results. People keep the flow they got. There is no "control" to pick: results compare with the flow that has the most users. |
| 2026-12-23 | **Flows go live only through campaigns,** and any flow can be used in any campaign. A campaign is one placement with several ordered **audiences**, each with its own flows and split; "Everyone else" is the placement's normal split. This replaces several campaigns per placement: they become audiences, in the same order. Studio gets one sidebar with an Overview. |
| 2026-12-21 | **Onboarding only.** No paywall features or copy. The legacy `paywall_handoff` block keeps rendering for old flows but isn't offered anymore. |
| 2026-12-24 | Native iOS and Android SDKs come **before launch**, iOS first. They live in this repository, so a format change reaches every SDK in one pull request; a copy is published where each package manager needs it ([ADR 0002](adr/0002-native-sdks.md)). |
| 2026-12-27 | **Payments, a stronger editor, new template styles and AI media join the launch plan** (Phases 7 to 10). This replaces "not in launch scope: billing" and "media after launch". |
| 2026-12-27 | Payments run on **Stripe**, on the maintainer's Canadian account. Subscriptions should cost little, and the free plan should be good enough that people stay, without giving away what costs us money for each use. |
| 2026-12-27 | **AI media uses people's own Higgsfield API key,** added to their workspace. Kopees doesn't buy or resell credits. The API has its own dollar balance, so the credits of a normal Higgsfield plan don't work with it. |
| 2026-12-29 | **AI pictures and motion with Higgsfield come after launch.** People will sign in to their own Higgsfield account instead of adding an API key, if Higgsfield agrees. This replaces the decision of 2026-12-27 to use API keys. |
| 2026-12-29 | **Kopees launches with the paid plans,** Pro at $19 and Team at $49 a month, next to the free one. |
| 2026-12-29 | **Stripe handles sales tax,** with its [Managed Payments](https://docs.stripe.com/payments/managed-payments): Stripe is the seller, through Link, and collects and pays the tax in the countries it covers. It takes [3.5% of each payment](https://stripe.com/en-ca/managed-payments/pricing) on top of its card fees. The maintainer has set it up for real payments: Stripe says it's ready to use, and becomes active with the first sale. |
| 2026-12-29 | **"Kopees" isn't registered as a business name for now.** The business stays under the maintainer's own name, as a sole proprietor. |
| 2026-12-29 | **Refunds:** a full refund within 14 days of the first payment. After that only if we end the plan without the customer having broken the terms, or the law asks for it. |
| 2026-12-29 | **"Use Template" always makes a new draft flow** in the library, also when that template is used already. It never touches a campaign: people add the flow to one themselves. |
| 2026-12-29 | **Six more points before launch** (Phase 12): templates as new flows, email sign-in, a new sign-in page, email through Cloudflare, more phone models, and clearer pages and texts in all of Studio. |
| 2026-12-30 | **Launch day is 2026-12-31.** |
| 2026-12-30 | **An admin for the whole server** in Studio, for one account only, set with `ADMIN_EMAIL`. It shows totals, never customers' flows, chats or answers ([ADMIN](ADMIN.md)). |
| 2026-12-27 | **Kopees is run by a sole proprietor** in Toronto, Ontario, under their own name. This replaces "Kopees Inc.", which was never registered. |
| 2026-12-27 | kopees.com stays the home page, and people who aren't signed in see the same page at app.kopees.com. Signed-in people go straight to Studio. |

---

## Phase 0: Housekeeping ✅

The API was deployed to Cloudflare. `@kopees/*` is on npm through trusted publishing (0.2.0 to 0.5.0), with a GitHub App for the release PR. The `protect-main` ruleset and the 7 required checks are on.

## Phase 1: Multi-tenant foundation and security ✅

Deliverable 8. Steps 1.1–1.8 are merged and deployed (#33–#44):
- SQL storage on D1 and `node:sqlite`;
- secret and publishable keys;
- a Durable Object per workspace;
- GitHub and Google sign-in;
- the Studio sign-in screen and keys dialog;
- the security baseline (rate limits, body limits, CSP, HSTS, CORS, audit log);
- the production D1 migration with the "Kopees Demo" workspace;
- first-run workspace setup.

Open: the maintainer's real browser sign-in check (see Open items).

## Phase 1b: Regional data and latency ✅

Deliverable 10. Goal: every request is fast wherever users and editors are, and workspaces can choose where their data lives.

| Step | What | Status |
|---|---|---|
| R.1 | `Server-Timing`, latency script, baseline in `docs/DEPLOY_CLOUDFLARE.md` | ✅ #49 |
| R.2 | Edge key cache in KV (app traffic never waits on D1) | ✅ #50 |
| R.3 | D1 global read replication through the Sessions API | ✅ #51, #52 |
| R.4 | Durable Object placement | Folded into R.5 |
| R.5 | Data residency: EU, US or Asia-Pacific (preferred, not guaranteed) for new workspaces. Proposal and decisions: [issue 115](https://github.com/kopees-org/kopees/issues/115). Accounts stay in one D1 database. | ✅ Built (#116) and turned on |
| R.6 | Docs: regions in DEPLOY_CLOUDFLARE, SELF_HOSTING and ARCHITECTURE | ✅ With R.5 |

## Phase 2: Studio shell ✅

Deliverable 9. Steps 2.1–2.6 are merged and deployed (#42–#55):
- the editor spec and self-hosted fonts;
- the shell layout and Studio menu;
- shortcuts and the ⌘K palette;
- on-demand loading (initial JS 81 kB gzip, budget enforced in CI);
- CSS split into per-component files;
- a Lighthouse pass (production sign-in Performance 90, Accessibility 100).

The maintainer signed off on 2026-12-21.

## Phase 2b: Studio UX v2 🟡

Deliverable 11. The spec is in `DESIGN.md` → "Studio UX v2".

| Step | What | Status |
|---|---|---|
| U.1 | Spec and clickable mockup, signed off | ✅ #57 |
| U.2 | Top bar v2, Studio menu mode shortcuts, floating view bar, blue Publish | ✅ #60, deployed |
| U.3 | Left panel tabs (Screens, Layers, Assets) with search; resizable panels | ✅ #61, deployed |
| U.4 | Collapsible Style sections; "Design" renamed "Style" | ✅ #62, deployed |
| U.5 | Color picker v2 (Solid/Linear/Radial, HSVA, eyedropper, saved color styles) and Selection colors | ✅ #71, deployed |
| U.6 | Device frame headers; drag elements on the phone with snapping guides (schema change, parity checklist) | ✅ #73, deployed |
| U.7 | Publish and Share popovers | ✅ #74, deployed |
| U.7b | Email invites through Cloudflare Email Service (design below) | ✅ #77, deployed (by link) |
| U.8 | Workspace home (flow cards) | ✅ Deployed |
| U.9 | Settings page (Account, General, Members, API keys, Usage, Danger zone). Left for later: a workspace logo. Deleting a workspace came in Phase 6. | Done, deployed |
| U.9b | Create a workspace (asked for 2026-12-22): **New workspace…** in the account menu and in Settings → General, `POST /v1/auth/workspaces`, up to 20 owned per person (#94). | Done, deployed 2026-12-22 (API `6cb1a41b`, Studio `8d50203d`, no migration) |
| U.10 | A/B tests page, mode ⌥2: start a test between published flows, see which wins, make it live. Left for later: a chart over time (needs counts per day, U.11), new installs only (needs the SDK to say when the app was installed) and notification opt-in as a goal. | Done, deployed |
| U.11 | Analytics page, mode ⌥3: flow starts, completed flows, completion rate and the screen funnel, by date, platform and flow. Left for later: time to complete, engagement charts (quiz answers, notification opt-in, skips), delivery charts (fetches, latency, fallback rate), annotations and the Ask bar. | Done, deployed |

U.5–U.11 interleave with Phase 3. U.9 Usage shows the agent quota from Phase 3.

Deployed 2026-12-22: API `5f002a37`, Studio `ce4e9781` (U.5–U.7). No migrations. Smoke: `/health`, `/v1/flows/main_onboarding` 200, `/v1/auth/workspaces/:id/members` 401 without a session, and the Studio bundle includes the popovers.

Deployed 2026-12-22: API `1cd2906f`, Studio `29f28fe3` (U.7b), after migration `0006_invites`.

Deployed 2026-12-22: API `3f8e7245`, Studio `78e63360` (U.10), after migration `0009_flow_tests`. Smoke: live flows, splits and drafts unchanged, `/v1/studio/tests` 401 without a key.

Deployed 2026-12-22: API `7ee04570`, Studio `9861e5d3` (U.11), after migration `0010_funnel_daily`. Smoke: daily counts add up to the totals from before (3 starts, 2 completions, 15 screen views).

Deployed 2026-12-22: API `c8eda3f6`, Studio `a415ff3b` (C.1 to C.3), after migrations `0011_campaigns` and `0012_campaign_counts`. Smoke: live flows, splits, drafts and results unchanged; no campaigns yet.

Deployed 2026-12-22: API `ad0cb78a`, Studio `87ae3bd8` (C.4). Smoke: 44 MCP tools; live flows, splits, drafts and results unchanged. Studio took about a minute to show the new version.

Deployed 2026-12-22: API `df402278`, Studio `097ca070` (#95: one slot per flow, no Control choice). No migration. Smoke: live flows, splits, drafts and results unchanged.

**Many flows per project (F.1–F.4):**

The maintainer's requirements (2026-12-22): a project holds many onboarding flows; one is live, and the others stay as they are; or traffic is shared by percentage (50/50, 25/75, up to 100% for one flow); and every flow has its own analytics. One brand is one workspace, testing 10 to 12 flows or more, and iOS and Android can have separate splits.

*Today:* the API already splits a placement's users by weight and reports a funnel per variant. But a workspace has one draft, nothing in Studio sets the weights, and `saveFlow` stores weight 100 on every publish. So publishing a second variant sends it traffic at once, and republishing resets a variant's share.

| Step | What | Acceptance |
|---|---|---|
| F.1 ✅ | **Flow library (API and MCP):** each flow has its own draft and undo history. List, create, rename, duplicate and archive. The current draft and published variants carry over, and MCP tools and the Studio agent work on a named flow. | Existing drafts, live flows and analytics survive the upgrade; two flows can be edited without touching each other |
| F.2 ✅ | **Traffic:** shares are whole percentages that add up to 100, saved together for a placement. iOS and Android can share one split or have their own (say, 50/50 on iOS and one flow at 100% on Android). The API reads the platform the SDK already sends, and requests without one use the shared split. The limit of 5 variants per placement goes up. Making a flow live gives it 100% and the others 0%. Publishing saves a new version and never changes shares, except that the first flow on an empty placement goes live. | The served split matches the shares on each platform; republishing keeps them; an inactive flow gets no users |
| F.3 ✅ | **Studio:** Home lists every flow and opens its own draft, so the "replace draft" question goes away. "Make live" and a percentage editor, with an iOS and Android switch, both confirmed first (invariant 6). | A person can go from one live flow to 25/75 and back without the API |
| F.4 ✅ | **Analytics per flow:** views, completion and drop-off for each flow, kept when it stops being live. The full page is U.11. | Stopping a flow keeps its numbers |

- Apps don't change: they keep asking for the same placement, and `GET /v1/flows/:placement` keeps its shape.
- Shares belong to a placement. A project with one placement has one live flow; one with a second placement (say, a feature tour) can have one live there too.
- A project is a workspace: one brand, with its team, keys and flows (decided 2026-12-22).

**Campaigns (C.1–C.4, requested 2026-12-22):**

The maintainer's requirement: A/B tests work like campaigns. Each campaign has its own flows, and people can test flows within one or many campaigns.

*Today:* a placement has one split and at most one running test, and a flow's results don't say which test they came from.

A **campaign** has a name, one placement, an audience, flows with whole percentages, a goal and a status (draft, running, paused, ended). It replaces the "test" from U.10.

- **Many campaigns:** a placement can run several, in an order people can change. A person gets the first running campaign whose audience they match. People who match none get the placement's default split from F.2, so nothing changes for apps without campaigns.
- **Flows are assigned, not owned:** the same flow can be in many campaigns, with separate results in each.
- **Audience:** everyone, iOS or Android first. App version, country and custom attributes need the SDK to send them, and come later.
- **People keep their flow:** within a campaign, a person keeps the flow they first got. A new split applies to new people only. Today, changing a split can move people.
- **Results per campaign:** `GET /v1/flows/:placement` also returns `campaignId`, and the SDK sends it back with its events. Both are optional additions, so older apps keep working. Their events can't be told apart between campaigns, and Studio says so.
- **The fair verdict stays:** 1,600 people per flow, and only people who arrive during the campaign.

| Step | What | Acceptance |
|---|---|---|
| C.1 ✅ | **Model and serving:** campaigns per workspace, matching by order and audience, at the edge as well. Tests from U.10 become campaigns. | Two campaigns on one placement serve the right flows; a workspace without campaigns gets the same responses as before |
| C.2 ✅ | **Results per campaign:** `campaignId` in the response, the SDK's events and the counts. A minor SDK release. | One flow in two campaigns has two separate results; the published SDK still works |
| C.3 ✅ | **Studio:** the A/B tests page becomes Campaigns: list with order and status, assign flows, audience, split, results. Everything that changes live apps confirms first (invariant 6). | A person can run two campaigns on one placement without the API |
| C.4 ✅ | **People keep their flow** when the split changes, and MCP tools for campaigns. | Going from 50/50 to 25/75 moves nobody who already has a flow |

**Navigation, flows and campaigns (N.1–N.6, requested 2026-12-23):**

Studio was hard to follow: pages hid in a menu, two places decided what goes live, and a campaign needed two published flows first.

| Step | What | Acceptance |
|---|---|---|
| N.1 ✅ | **API:** campaign names, audiences with one flow or more, flows used on several placements (migration 0013). | Apps get the same responses as before; publishing a flow updates every placement that uses it |
| N.2 ✅ | **Sidebar** on every page but the editor, real links, and browser Back. | Every page is one click away, by mouse or keyboard |
| N.3 ✅ | **Campaigns:** a list, and a page per campaign with its audiences (Flows, Results, Settings). | A new placement with two flows and an iOS audience goes live without leaving Campaigns |
| N.4 ✅ | **Flows** replaces Home: a library with one status per flow. "Make live" and "Split users" go. | One place decides what people see |
| N.5 ✅ | **Overview:** starts, completions, rate, campaigns and recent flows. | A new workspace sees what to do first |
| N.6 ✅ | **Finish:** unused code out, accessibility pass. | No serious axe issues on any page |

Deployed 2026-12-23: migration 0013, API `a8014668`, Studio `3b7f5d52` (#96–#102). Smoke: what apps get, splits and results are the same as before.

**U.7b design (email invites):**
- **Data:** migration `0006_invites`: `invites` (id, workspace, lowercased email, role `admin` or `member`, token hash, invited by, created, expires after 7 days, accepted or revoked). Only the token's hash is stored, like API keys.
- **API (session, owners and admins, Origin-checked like `PATCH /v1/auth/workspaces/:id`):** create, list pending, revoke. `POST /v1/auth/invites/accept` takes the token after sign-in, checks that the signed-in verified email matches, adds the membership and writes the audit log. Rate-limited.
- **Sending:** a `Mailer` interface. In the Worker it's the `send_email` binding (`EMAIL` in `wrangler.kopees.toml`, from `team@kopees.com`). With no binding, the create call returns the invite link and Studio shows "Copy invite link" instead of "Sent".
- **Studio:** the Share popover gets an email field, a role picker and pending invites with Revoke. Signing in with an invite token in the URL accepts it and opens that workspace.
- **Tests:** both auth stores, token expiry and reuse, an email mismatch, isolation, non-admins refused, and the mailer path versus the link fallback.

## Phase 3: AI chat agent in Studio ▶

Deliverable 12. People ask for changes in plain words ("add a 3-question goal quiz after Welcome"), and the agent edits the flow through the same tools that MCP clients use.

**Architecture:**
- **Tools:** the agent reuses `MCP_TOOL_DEFINITIONS` and `executeMcpTool` from `@kopees/mcp`, run against the workspace's live session (`ws.live`), just as `/mcp` and `/v1/mcp/execute` do. Studio already receives those edits over SSE. There is no duplicate tool code.
- **Publishing:** the agent never publishes. `publish_flow_ota` is excluded, and the agent can only suggest publishing, which shows a "Publish?" button that asks for confirmation (invariant 6).
- **Model:** Claude, through the official `@anthropic-ai/sdk` (Apache-2.0). See the decisions log for the model and effort.
- **Keys and limits:**
  - `ANTHROPIC_API_KEY` is a Wrangler secret on kopees.com, or env for self-hosters.
  - With no key, the agent is off: `GET /v1/agent/status` says so and Studio hides the Agent tab.
  - Each workspace gets a daily request quota stored in D1 (default 50, `AGENT_DAILY_LIMIT`).

| Step | What | Acceptance |
|---|---|---|
| 3.1 ✅ #64 | **API:** `GET /v1/agent/status`; `POST /v1/agent/chat` streaming SSE (text deltas, tool steps, done or error); quota table and migration; tool-call cap and per-call timeout; checkpoint before each turn so one undo reverts the whole turn. | Tests with a mocked model client: streaming events, tool execution against a workspace, quota exhaustion `429`, no key = disabled, isolation between workspaces, `publish_flow_ota` unreachable |
| 3.2 ✅ #65 | **Studio Agent tab** (first tab in the right panel when enabled): chat list, streaming answer, tool steps inline ("Added screen 'Goal quiz'"), stop button, "Undo all", "Publish?" with confirmation, quota line. | Hidden without a key; keyboard and screen-reader friendly; Playwright run against a mocked stream |
| 3.2b ✅ #68 | **Attachments and memory** (asked for by the maintainer): attach images, PDFs and text files (button, paste or drop; photos scaled to 1568 px); the agent's memory tool per workspace (migration 0005) with a Memory view to read and forget notes; the API's own message shown for `400` errors (such as a low credit balance). | Tests for attachment checks, memory commands and isolation, the 400 message, the 20 MB chat body limit; Playwright run |
| 3.3 🟡 | **Reliability and evals:** system prompt rules (address blocks by `block.id`, explicit transition rewiring, onboarding-only scope, run `validate_flow` before finishing) + cached block/template reference; `paywall_handoff` schema and runtime guard; compact tool results (`compact.ts`, with `validateFlowGraph` issues); `apps/api/src/agent.eval.ts` with 21 scripted requests and deterministic checks (`npm run eval:agent --workspace=@kopees/api`). | Harness and checks tested in `agent.test.ts` (not run live in CI); live eval run with `ANTHROPIC_API_KEY` pending maintainer |
| 3.3b ✅ | **Live canvas sync fix & per-screen review** (from real dogfooding): stream updated `flow` in-band on `/v1/agent/chat` + `done`, pause Studio outbound `PUT /v1/workspace` during agent turns, cancel overlapping suppression timers, enforce monotonic revisions; per-screen review UI in Agent tab (jump to screen, Accept/Decline per screen with safe single-screen revert, Accept/Decline all, multi-screen follow-up selection chips). | Unit tests for in-band `flow` SSE events, per-screen diff, single-screen revert (modified/added/removed), and multi-screen prompt targeting |
| 3.4 ✅ | **Docs:** SELF_HOSTING (`ANTHROPIC_API_KEY`, `AGENT_DAILY_LIMIT`), DEPLOY_CLOUDFLARE (migrations + secret + status check), ARCHITECTURE (agent data flow), the README feature list. | A fresh clone without a key still runs with zero config |
| 3.5 | **Production:** the maintainer sets the secret; deploy the API and Studio; smoke test; phase review with the maintainer. | Maintainer sign-off |

**3.1 as built** (`apps/api/src/agent/`):
- `tools.ts`: the MCP tools as Claude tools (Zod → JSON Schema, sorted, byte-identical on every request). `publish_flow_ota`, `undo_last_change` and `redo_last_change` are excluded; a call to one comes back to the model as an error.
- `runTurn.ts`: a streaming manual loop (`client.beta.messages.stream`). Tools run one at a time, in order. Limits per turn: 40 tool calls, 20 model calls, 180 s. A refused or truncated response never runs its tools. Thinking is never sent to Studio.
- History: Studio sends the earlier messages as plain text (the last 20). The system prompt and tools never change, and per-turn Studio context goes in the user message, so the prompt cache keeps hitting.
- One undo per turn: `LiveWorkspaceService.beginCheckpoint()` and `endCheckpoint()` collapse the turn's edits into one undo step.
- `usage.ts` with `migrations/0004_agent_usage.sql`: turns and tokens per workspace per UTC day, in D1 (or SQLite when self-hosting; in memory without a database). A turn that never reached the model is given back.
- Routes: `GET /v1/agent/status`; `POST /v1/agent/chat` (SSE events `text`, `retry`, `tool_call`, `tool_result`, `error`, `done`). `409` while a turn is running in the workspace, `429` with `code: agent_quota` at the daily limit, `503` with `code: agent_disabled` without a key. Rate limit 10 messages a minute per caller.
**3.2 as built** (`apps/studio/src/agent/`):
- `agentClient.ts` reads the SSE stream with `fetch` (EventSource can't POST). `AgentPanel.tsx` is the tab. `App.tsx` shows the tab only when `/v1/agent/status` says the agent is on.
- Before each reply, Studio pushes its latest canvas edits to the server draft. Afterwards, the reply's edits become one Studio undo step (`⌘Z`). "Undo all" restores the draft from before the reply, and that is itself undoable.
- Agent edits don't raise the MCP toast; the tab shows them as steps.
- One chat per browser (localStorage) with "New chat". A picker for older chats is left for later.
- **3.5 progress (2026-12-22):**
  - D1 migration 0004 applied. Deployed API 69607e2d and Studio 741693ea.
  - The maintainer set `ANTHROPIC_API_KEY`.
  - D1 migration 0005 applied. Deployed API a0aa6da5 and Studio 32cb7ac3, with attachments, memory and readable `400`s.
  - Deployed API `21b8ba47` and Studio `f0de8195`, with step 3.3 reliability/compaction, in-band `/v1/agent/chat` flow sync fix, and per-screen Accept/Decline/Revise review.
  - Smoke test: `/health`, `/v1/flows/main_onboarding`, `/v1/agent/status` (`enabled: true`, `claude-opus-5-5`, 0 of 50 used), `/v1/agent/memory` (`enabled: true`), and `app.kopees.com` (`App-BgtMonoX.js` includes per-screen review) all pass.
  - Left for 3.5: confirm live screen edits + per-screen review in a real chat at app.kopees.com, then Phase 3 sign-off.

## Phase 4: SDK speed and smoothness

- **Speed:**
  - ✅ prefetch the next screen's images;
  - ✅ de-duplicate in-flight fetches in `KopeesClient`;
  - ✅ an optional loading component within the 700 ms budget (invariant 3), which now covers storage and the response body too.
- **Animation:** ✅ pure TS with the native driver (invariant 4), curves that match Studio, no flash before a transition, and "reduce motion". Staggered entrances need no schema field: Auto-Stagger in Studio (Prototype tab) sets each element's delay, and the SDK plays them.
- **Reliability:** ✅ host callbacks that throw don't stop the flow (no time limit on permissions: the system dialog waits for the person). ✅ Memoized block renderers.
- **Metrics:** ✅ time to the first screen and from tap to next screen (`onScreenTiming`, the debug log and `screen_viewed` properties). The API accepts the timings but doesn't store them; showing them in Studio belongs to Phase 5b. Dropped frames can't be measured from JS while the native driver animates, so they're part of the device check.
- **Schema:** new animation fields follow the parity checklist.
- **Verification:** the Expo demo on a low-end Android with network throttling, the 60 fps check, and the offline fallback.

## Phase 5: Original, launch-quality templates

- **What:** replace the templates named after real apps with about 10 original category templates: nutrition, fitness, meditation and sleep, finance, language learning, habits and productivity, recipes, dating, journaling, and SaaS activation. Each gets an original name, copy and color system.
- **What they show off:** quizzes, personalization, a loader, permission prompts, a plan-ready finish, and tasteful motion. No paywalls.
- **Look:** each has its own colors, lettering, backgrounds and way of asking. Drawn stickers float, fall or rise, cards slide past, and numbers are picked on a ruler or slider.
- **Reviews:** eight have a screen with sample reviews. They are marked `sample`, and a flow that has any can't be published from Studio, the API or MCP.
- **Assets:** 64 stickers drawn from simple shapes in `packages/core/src/stickers.ts`, so most screens need no hosted files. Seven templates also show free photos from Unsplash (`PHOTOS` in `templates.ts`), loaded from its servers and meant to be replaced.
- **Where they live:** in `packages/mcp/src/templates.ts`, so MCP and Studio share one source. The theme presets with third-party names are renamed; MCP still accepts the old ids.
- **Verification:** `templates.test.ts` validates every template, each one renders in the Expo demo, and the maintainer reviews them for design.

## Phase 5b: Analytics storage at scale

**Why:** today each workspace's Durable Object keeps only its latest 50,000 analytics events (`MAX_STORED_EVENTS` in `apps/api/worker/index.ts`; the same cap in memory and SQLite), which a busy app fills in days. Since F.4, funnels come from lasting counts per flow, step and platform, but anything new (date ranges, quiz answers, time to complete) still needs the raw events. D1 isn't the answer either: it's built for many small databases (10 GB each), not one large event table. Accounts and keys stay in D1 (see the decisions log).

| Step | What | Acceptance |
|---|---|---|
| A.1 | **Choose the store:** compare Cloudflare Workers Analytics Engine, ClickHouse, and Postgres through Hyperdrive (partitioned by day) on cost per million events, retention, the queries we need (funnel by placement, variant and day; A/B comparison), latency from the edge, data residency (R.5), and what self-hosters run. Write it up as `docs/adr/0001-analytics-store.md`. | ✅ The maintainer picked per-workspace counts in the Durable Object, with Queues and an R2 archive (2026-12-23) |
| A.2 | **Ingestion:** `POST /v1/events` validates and enqueues to Cloudflare Queues, and answers right away. A consumer writes batches to the chosen store and archives raw events to R2 (NDJSON per workspace and day), so nothing is lost if the store changes. Retries and a dead-letter queue. | ✅ Deployed and turned on 2026-12-23 (#111, #112): 301 of 301 queued test events reached the archive. p95 did rise, from 162 to 289 ms measured from Dhaka, because the queue is slower to accept a batch than the nearby object. The SDK doesn't wait for this call |
| A.3 | **`AnalyticsStore` interface** (record, funnel and A/B queries by date range) with two adapters: SQLite for self-hosting (zero config stays) and the chosen cloud store. Shared contract tests, like `store.contract.test.ts`. | ✅ The existing `FlowRepository` interface covers this, so there's no second one. All three versions pass `store.contract.test.ts` |
| A.4 | **Daily rollups** for funnels and A/B results, read by the Analytics page and the `get_funnel_analytics` MCP tool. Backfill existing Durable Object events, then remove the 50,000 cap. | ✅ Older raw events move to the archive by themselves, and an hourly job counts failed batches again. With the archive on there's no cap. Deployed in #113 |
| A.5 | **Scale and privacy:** a load test (about 1 million events a day for one workspace), retention settings, deleting a workspace's events on request, and docs (SELF_HOSTING, ARCHITECTURE). | ✅ `EVENT_RETENTION_DAYS`, and **Delete raw events** for owners. Load-tested locally (ADR 0001): a 90-day report takes under 1 ms. kopees.com keeps raw events for 365 days (maintainer, 2026-12-23). Deployed in #114 |

## Phase 6: Launch hardening

- **Performance:**
  - 🟡 Lighthouse budgets in CI (`npm run lighthouse`), and a local load test of `GET /v1/flows` and `POST /v1/events` (`npm run load-test`). Done (#118). ✅ On Cloudflare too (2026-12-30), with the maintainer's OK: 3,000 flow loads and 290 batches of events in one minute, to a test workspace in the EU, with no errors and every person counted. Measured from the maintainer's Mac, 95% of flow loads took 34 ms or less. Batches of events took 269 ms in the middle and 3.2 s at the 95th percentile, probably the wait until the EU queue confirms them. Apps send them in the background, so people don't notice, but it's worth a look after launch.
  - ✅ Cloudflare's request logs leave out what follows the `?`, because flow requests have the app user's id there. (#131)
  - ⬜ Traces: useful, but they count toward billed usage, so they need the maintainer's OK. Start with 1% of requests (`[observability.traces]`, `head_sampling_rate = 0.01`).
  - ✅ Real-user Web Vitals for Studio, measured by Studio itself and written to the API's log (#132, see [DEPLOY_CLOUDFLARE](DEPLOY_CLOUDFLARE.md#how-fast-studio-is-for-real-users)).
  - ❌ Smart Placement: not used. Flows are answered from KV near the phone, and each workspace's data has its own place, so there is no single spot to move the Worker to.
- **Background work:** analytics ingestion and rollups moved to Phase 5b.
- **Hygiene:** 🟡 `knip` for unused code (`npm run unused`) and package security (`npm run audit`), both in CI next to the secret scan. Done (#119). zod 4: tried, and [proposed to wait](https://github.com/kopees-org/kopees/issues/130), because it adds 84 kB (compressed) to every app. One accepted warning until 2027-03-31, see `scripts/audit.mjs`.
- **Product:** 🟡 a landing page (`apps/site`, live at [kopees.com](https://kopees.com) since 2026-12-26), 🟡 docs (`docs/QUICK_START.md` and `docs/BLOCKS.md` written), 🟡 privacy policy and terms (live since 2026-12-29, checked by a lawyer), a data processing agreement (live), a status page (service to be decided later), and `security.txt` (live).
- **Deleting workspaces and accounts:** ✅ built and deployed (#127, [proposal](https://github.com/kopees-org/kopees/issues/126)). ✅ Tried on production with an EU workspace (2026-12-30): editing, publishing, loading and analytics worked, and after deleting it, its key stopped within 40 seconds. Left: check after 2027-01-06 that its data was erased.
- **Data processing agreement:** ✅ live since 2026-12-29 (`apps/site/data-processing.html`), checked by a lawyer.
- **Deleting one app user's data:** ✅ built and deployed (#129, Settings → Danger zone).
- Billing and media used to be out of launch scope. Since 2026-12-27 they are Phases 9 and 10.

## Phase 7: An editor that feels like a design tool

Asked for on 2026-12-27. The maintainer's new reference screenshots are in their "framer sample" folder: use them for how things work, and don't name or copy other products in the repo.

| Step | What | Done when |
|---|---|---|
| 7.1 | **Layer order:** bring to front, bring forward, send backward, send to back. From a right-click menu, the Layers panel (by dragging too) and shortcuts. | The order is the same in Studio and in all four SDKs, and undo works. Old flows look as before. |
| 7.2 | **Simple shapes:** rectangle, circle, line, triangle and similar, with fill, border, corners, size and rotation | Drawn the same in Studio and in every SDK, editable in the inspector, and available to agents (MCP). |
| 7.3 | **Easier adding:** pick a shape or text from the toolbar and draw it where it belongs, instead of going through a dialog. The full element list stays. | A new person can add a circle and place it without help. |
| 7.4 | **Everyday ease:** the gaps the reference screenshots show, such as selecting several elements, duplicating by dragging, aligning and grouping. The thread lists them with a proposal first. | The maintainer has tried it and is happy with it. |

7.1 and 7.2 change what flows contain, so they follow the parity checklist. Free placement must stay safe on small phones and with large text.

## Phase 8: New template styles

The current ten feel playful. The new ones should feel different from them and from each other.

| Step | What | Done when |
|---|---|---|
| 8.1 | **Directions:** one sample screen for each style: 3D, depth (layers that move at different speeds), classic, aesthetic, modern | The maintainer has picked the ones to build. |
| 8.2 | **What the format lacks** for them, such as depth on scroll or tilt. As few new properties as possible, after Phase 7's change. | Works in all SDKs, and stays still when someone has reduced motion on. |
| 8.3 | **The templates,** each a complete onboarding | Pictures of every screen reviewed in light and dark, on a small phone too. |
| 8.4 | Browse templates **by style** in Studio, and show some on the landing page | Live. |

Rules that stay: original designs, onboarding only, pictures with a license that allows it, made-up reviews can't be published, calm motion.

## Phase 9: Pricing and payments

The hosted version gets paid plans. Self-hosting stays free, complete and without any billing.

| Step | What | Done when |
|---|---|---|
| 9.1 | **Research and proposal:** what each thing costs us (AI replies, events and their storage, flow requests, uploaded files), what comparable products charge and give for free, and two or three plans with prices and limits | The maintainer has chosen the plans, prices and currency. **Nothing is built on prices before that.** |
| 9.2 | **Where billing code lives.** `GOVERNANCE.md` says it may live outside this repository. | Decided and written down as an ADR. A fresh clone still runs with no Stripe account. |
| 9.3 | **Plans and limits in the API:** each workspace has a plan, usage is counted, and limits are enforced on the server | Tests for every limit. Reaching one never breaks onboarding in a live app. |
| 9.4 | **Stripe, in test mode:** checkout, the customer portal (change card, cancel, invoices), webhooks that check their signature and can arrive twice or out of order | A test subscription can be bought, changed, cancelled, and fail to renew, and the plan follows each time. |
| 9.5 | **Pages:** pricing on the landing page, Billing in workspace settings for owners, and a clear message when a limit is near | Tried in a browser on a computer and a phone. |
| 9.6 | **Taxes:** GST/HST and sales tax for customers elsewhere | Handled by Stripe's Managed Payments (decided 2026-12-29). 🟡 On, with a first sale on 2026-12-30. Left for the maintainer to find out: income tax, and sales in places it doesn't cover. |
| 9.7 | **Real payments,** switched on for the launch, together with the pricing page and the legal pages (`docs/PAYMENTS.md`, "Going live"). ✅ On since 2026-12-29 | One real purchase by the maintainer: done on 2026-12-30, and canceled the same day. The payment is kept, so a refund was tried in test mode only. |

What the free plan has to get right:

- **Generous where it costs us little** and makes people stay: designing, templates, several flows, every SDK, publishing, and working together.
- **Limited where each use costs us money:** AI replies (today up to 50 per workspace a day on our key, and one person can own 20 workspaces, so this needs a limit per person too), stored events and stored files. AI media runs on people's own accounts.
- **A live app is never held hostage.** Over a limit, flows keep loading. We tell the owner and stop the extras, not the onboarding.

Who does what: Claude never types in keys or card details. The maintainer creates products and keys in Stripe, saves the keys as Wrangler secrets, and approves the change to live mode.

## Phase 10: Media and AI generation

| Step | What | Done when |
|---|---|---|
| 10.1 ✅ | **Uploads:** pictures, vector art and animations, kept per workspace (Cloudflare R2, or a folder when self-hosting) and served with long caching | Works in Studio and all SDKs, in the workspace's region, with size limits. Deleting a workspace deletes its files. Vector files can't run scripts: Studio turns SVG into a picture, which phones can draw too. Also for backgrounds, cards, stickers and profile pictures. |
| 10.4 ✅ | **Motion in flows:** video and Lottie that load without slowing the first screen, with a still picture as a fallback | Checked on a slow network and with reduced motion on, in Studio and with the React Native and Android SDKs in an emulator. Later also seen playing on an iPhone simulator, in the native iOS app and in Flutter. Still to see on a real phone. |

### After launch: AI pictures and motion

Put off by the maintainer on 2026-12-29. It's the first thing to pick up after launch, and it needs no SDK update, because 10.4 is in SDK 0.2.0.

| Step | What | Done when |
|---|---|---|
| 10.2 | **Higgsfield's written OK** for the setup below, asked for at support@higgsfield.ai. Their terms were read on 2026-12-28 | The answer is noted here. If they say no, the maintainer chooses another way. |
| 10.3 | **Connect Higgsfield in Studio:** people sign in to their own Higgsfield account from the workspace settings, then make pictures and short motion clips from the media picker | Studio says before connecting that Higgsfield may train its AI on what people enter and make, and before generating that it uses their credits. The sign-in permission is stored encrypted, never sent to a phone, and deleted when they disconnect. Results are copied into the workspace's files, so flows keep working without the connection. |
| 10.5 | **The Studio agent can make artwork** with a consistent character | Uses 10.3. |

What [their terms](https://higgsfield.ai/terms-of-use-agreement) (version of 2026-12-16) say. This is our reading, not a lawyer's:

- **A product like ours is allowed** if it adds value of its own and doesn't resell access (1.2, 11.5).
- **Sign-in instead of API keys.** A key is for its owner's use only and must not be shared (11.3), so asking people for theirs may break the rules. Using Higgsfield's MCP connection from other companies' apps and platforms is covered (11.13).
- **Commercial use** of the results is allowed (4.4).
- **Training:** Higgsfield may train its AI on what people enter and make, unless they have an enterprise agreement (4.4).
- **Our duties:** no hint that Higgsfield endorses us (11.8), a clear privacy notice (11.6), and not calling the results human-made (11.7).

What it costs people: the MCP connection uses the credits of their normal plan. The API has [its own dollar balance](https://higgsfield.ai/creator-hub/help-center/integrations/what-is-the-higgsfield-api).

Still open: Higgsfield recommends its API for building into a product, and describes [MCP](https://higgsfield.ai/creator-hub/help-center/integrations/what-is-higgsfield-mcp) as being for AI agents, which is why we ask first. Their server offers OAuth sign-in with registration of new apps, but we haven't tried whether it accepts Kopees. Read the terms again before starting.

## Phase 11: Company, legal pages and go-live

1. **Register the business name (owner: maintainer; put off on 2026-12-27).** Ontario asks a sole proprietor to register any business name other than their own full name, in the [Ontario Business Registry](https://www.ontario.ca/page/ontario-business-registry-all-services). **Decided on 2026-12-29: not for now.** The question is in the list for the lawyer. Stripe, invoices and the legal pages have to name the same business.
2. **Legal pages.** The drafts name the sole proprietor, Toronto and Ontario law. They cover payments too: prices, renewal, cancelling, refunds and taxes, and Stripe as a company that handles data. A lawyer is fine with them (2026-12-29). The street address stays out, because the maintainer doesn't want it public. Connecting Higgsfield is added when that is built, after launch. They are live since 2026-12-29, together with the pricing page.
3. ✅ **Release every SDK** with the new elements: step 12.8, done on 2026-12-30.
4. **Checks with real people and phones:** ✅ every SDK on a phone with the Feature check flow (sounds, shaking and tilting included), and creating and deleting an EU workspace. The Studio agent was tried with the real model. Left: VoiceOver and TalkBack.
5. **Running it:** ✅ a load test on Cloudflare, and emails (12.4). An alert when costs jump is on too (2026-12-30). A status page comes after launch.
6. ✅ **Go:** launched on 2026-12-31, with the maintainer's final yes. See the [launch checklist](#launch-checklist).

## Phase 12: Finishing the product before launch

Asked for by the maintainer on 2026-12-29, and done on 2026-12-30.

| Step | What | Done when |
|---|---|---|
| 12.1 ✅ (#205) | **"Use Template" makes a new flow:** a new draft in the flow library, not attached to any campaign. The button says "Use Template" also when the template is used already, and makes another flow | Using a template twice gives two drafts, and no campaign or live flow changes. |
| 12.2 ✅ (#208) | **Email sign-in,** next to GitHub and Google. Needs 12.4 | Someone without a GitHub or Google account can sign up, sign in and accept an invite. Attempts are limited, a code or link works once and expires, and nobody can find out which addresses have an account. Someone who signed in with Google or GitHub before gets the same account for the same verified address. The privacy page covers it. |
| 12.3 ✅ (#208) | **A new sign-in page.** Today's looks empty. Designed together with 12.2 | The maintainer likes it. It works on a phone, with the keyboard and with a screen reader, in light and dark, and still loads fast. |
| 12.4 ✅ (#208) | **Email through Cloudflare:** invites first, then sign-in. The code for invites is built (U.7b) and switched off | The maintainer's two steps in Cloudflare are done (see the open items), and a real invite arrives in an inbox and not in spam. Without a mailer, self-hosting still works: Studio shows a link to copy. |
| 12.5 ✅ (#204) | **More phone models in the editor's preview** | Current iPhones and common Android phones, with the right screen size, corners and camera cutout. |
| 12.6 ✅ (#206, #210) | **Clear pages and texts in all of Studio:** what belongs together is in one place, such as AI & MCP under Integrations instead of in the home tabs, and Settings is in order | Every page has been looked at for its place, title, texts and empty state, in light and dark and on a small window. Old links still open the right page. The maintainer has seen pictures of it. |
| 12.7 ✅ (#202, #207) | **Text Styling and icons:** clearer font labels and the phone's own fonts by name (merged, #202), and a menu with icon libraries | Live in Studio. Icon licenses allow the use. |
| 12.8 ✅ | **One release of every SDK,** after the last change to the format. Released on 2026-12-30: npm 0.13.1 (core 0.13.0), iOS and Flutter 0.3.0, Android 0.3.1 | All are published, and a test flow with the new features plays in each. |

Also live. What changes the look or behavior of flows needs the SDK versions of 12.8 in the app:

| What | Pull request | Needs the SDK release |
|---|---|---|
| Members per plan: 1, 3 and 15 | #189 | No |
| The Output panel: what the app gets from a flow | #190 | No |
| The AI agent: saved chats per flow, formatted replies, and the workspace's brand assets | #191, #193, #200 | No |
| Brand assets, shared by all flows of a workspace | #192 | No |
| A limit on the fields of one object in a request | #194 | No |
| A browser never keeps a missing file after a deploy | #198 | No |
| Fonts and text styles | #195 | Yes |
| Interactions (tap, swipe, press and hold, shake, tilt), sounds, calculated results and number ranges | #200 | Yes |
| The current plan stands out in Billing, asked for after the first real purchase | #214 | No |
| An admin for the whole server, for one account, with payments that can be marked as refunded ([ADMIN](ADMIN.md)) | #217, #220 | No |
| Fixes found with the Feature check flow: stickers that turn on Android, and movement there and back in React Native | #215, #219 | Yes, Android 0.3.1 and npm 0.13.1 |

## Phase 13: Blog

Asked for on 2026-12-30: publish posts that are useful right now, before and around the launch.

- **Pages:** kopees.com/blog, a page per post, a feed and a sitemap. A post is a Markdown file in `apps/site/blog`, and stays a draft until it has a date (`apps/site/README.md`).
- **First posts:** the store rules for server-driven screens on 2026-12-30, then how onboarding works offline, three to four days later. The launch post is dated 2026-12-31, launch day. The offline post was brought forward to the same day, and now also covers speed, security and scale.
- **Before any post goes out:** check every claim against the code, the published SDKs and the official pages. Leave out what customers can't use yet.
- **Publishing** always needs the maintainer's yes.

---

## Later idea: RevenueCat and Superwall

**Not decided.** The maintainer asked on 2026-12-31 to keep this here and will think about it later. Nothing gets built before a yes.

The idea: Kopees keeps doing the onboarding, and works well with the tool an app uses for its paywall. RevenueCat comes first, then Superwall.

| Step | What | Good to know |
|---|---|---|
| 1 | **Pass the data on.** When someone finishes onboarding, the flow version they saw and the answers the developer picks go to the paywall tool, so paywalls can be targeted by them | The smaller step. The React Native SDK stays free of native modules, so the app's own RevenueCat or Superwall SDK has to do the sending |
| 2 | **Bring revenue back.** Kopees receives purchase events, matches them to the person, and shows trials, purchases and revenue per person for each flow version in a campaign's results | Needs a way to receive events and match people, which Kopees doesn't have yet. It also needs a decision on scope: today Kopees is onboarding only, with no such wording in its metrics |

**A small first step:** show a flow's `variantId` (such as `control` or `flow_2`) in Studio. It's the value people would see in their paywall tool, and today Studio shows it only where two flows have the same name.

**Why it needs thought:** both tools now build multi-step flows themselves ([Superwall's onboarding guide](https://superwall.com/docs/dashboard/guides/using-superwall-for-onboarding-flows.md), [RevenueCat Flows](https://www.revenuecat.com/blog/company/effortless-optimization-introducing-flows-and-checkpoints)). Kopees would stand out by being open source and working with either one.

---

## Verification (every step)

- **Every step:** `npm run build && npm run typecheck && npm test`, the 7 required CI checks, and the `verify-and-log` skill.
- **Studio:** the bundle budget (`npm run size --workspace=@kopees/studio`) and a Playwright check of the changed UI.
- **SDK:** the Expo demo on a device.
- **Agent:** the eval script.
- **Published packages:** a changeset.
