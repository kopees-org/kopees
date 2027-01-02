# Deliverables & Acceptance Criteria Checklist

What "done" means for each step. The plan, order and status live in `docs/LAUNCH_PLAN.md`; each merged step is logged in `progress.md`.

## Deliverable 1: Composable Atomic Block Schema (`@kopees/core`)
- [x] Add standalone atomic blocks: `heading`, `subtext`, `badge`, `media`, `button`, `spacer` (divider/gap).
- [x] Add `TypographyStyleSchema` (`fontSize`, `fontWeight`, `textColor`, `align`, `lineHeight`) for text elements.
- [x] Allow `quiz_single` and `quiz_multi` to omit inline `question`/`subtitle` when paired with standalone `heading` & `subtext` blocks, while keeping backward compatibility for existing payloads.
- [x] Upgrade `DEMO_FLOW` and all 12 screen templates so screens are composed of editable, independently selectable atomic + interactive blocks (e.g., `heading` + `subtext` + `quiz_single`).
- [x] Unit tests validate every atomic & compound block, typography, layout offsets, gradients, animations, and routing.

## Deliverable 2: React Native SDK Parity (`@kopees/react-native`)
- [x] Render all 6 new atomic blocks (`heading`, `subtext`, `badge`, `media`, `button`, `spacer`) with full typography, alignment, width/height, X/Y offset, padding, corner radius, and opacity support.
- [x] Support inline `button` actions (`next`, `back`, `skip`, `complete`, `permission`).
- [x] Maintain zero native module requirements (pure TypeScript RN/Expo) and clean `tsc` build.

## Deliverable 3: Element-Level Layers Tree & "+ Add Element" Catalog (`apps/studio`)
- [x] Left sidebar clearly shows **Screens** AND a dedicated **Layers** tree for the selected screen (`Header`, each individual `Block` in order, and `Footer CTA`).
- [x] Users can **add any element** (`Heading`, `Subtext`, `Badge`, `Visual Media`, `Quiz Single`, `Quiz Multi`, `Text Input`, `Feature List`, `Social Proof`, `Comparison`, `Loader`, `Permission`, `Trial Timeline`, `Inline Button`, `Spacer / Divider`) onto **any** screen (templated or blank).
- [x] Users can reorder elements (Up/Down), duplicate elements, and delete elements inside a screen with full Undo/Redo (`⌘Z` / `⌘⇧Z`).

## Deliverable 4: Granular Tap-to-Edit, Drag/Arrow Nudge & Full Inspector (`apps/studio`)
- [x] Tapping any individual block on the phone preview selects **only that block** (`block:<id>`), never forcing the whole screen stack to move together.
- [x] Selected element shows Figma-style Forest Green bounding frame + element label + drag-to-nudge handle (`⋮⋮`) with clean Undo snapshots, and supports arrow-key nudging (`↑ ↓ ← →` 2px, `Shift+Arrow` 10px) + 1-click **Reset Position**.
- [x] Right Inspector edits **every single field** of every block type:
  - `heading` & `subtext`: text, font size, font weight, line height, alignment, custom text color + theme reset, layout X/Y/W/Pad/opacity/radius/effect.
  - `quiz_single` & `quiz_multi`: optional inline title & **subtitle/subtext**, answerKey, required/autoAdvance, **full option editing** (emoji + 1-click emoji strip, label, **option subtitle**, add/remove).
  - `social_proof`: rating, review count, **add/edit/remove testimonials** (author, role, quote).
  - `feature_list`: **add/edit/remove feature items** (icon, title, description).
  - `comparison`: before/after labels, **add/edit/remove comparison rows**.
  - `loader`: duration, **add/edit/remove loader steps**.
  - `paywall_handoff` (legacy since 2026-12-21; onboarding only): offering key, **add/edit/remove trial timeline steps**. Still editable in older flows, no longer in the Add menus.
  - `badge`, `media`, `button` (including `permissionType`), `spacer`, `text_input`, `permission`, `hero`, `media_showcase`, `custom`: 100% editable.

## Deliverable 5: Production Verification & Autonomous Self-Review
- [x] All 4 workspace packages compile with zero TypeScript errors (`npm run build`).
- [x] All unit, Studio template/element, and API tests pass (`npm test` — 14/14 passing).
- [x] Self-review pass completed and all 7 identified UX/polish issues fixed and verified.
- [x] `progress.md` updated with complete iteration log and verification results.

## Deliverable 6: Expo Device Demo & Claude Code Project Files (`examples/expo-demo`, `.claude/`)
- [x] `examples/expo-demo`: an Expo app (SDK 58, RN 0.88) that consumes `@kopees/core` and `@kopees/react-native` from `packages/*/dist` via `metro.config.js`. It has a single React/RN/zod copy (verified with the bundle source map) and is isolated from the root workspace's React 19.3.1 / RN 0.89.
- [x] It runs on physical iOS and Android devices through Expo Go. The **Local (LAN)** API target is derived automatically from Expo's `hostUri`. The Hosted, Custom and Offline targets also work.
- [x] The debug panel has: health check, a flow probe (network / cache / fallback source + latency), clear cache, an A/B user-ID regenerator, color scheme and timeout controls, a live event log, and the last completion's answers with copy.
- [x] Host integrations are injected through SDK props: AsyncStorage `storage`, `expo-haptics`, lazy-loaded permission handlers (push / location / ATT), `lottie-react-native`, and the `customScreens` example (`NativePromo`).
- [x] Verified: `npx tsc --noEmit` is clean, `npx expo-doctor` passes 20/20, the `expo export` iOS + Android bundles build, the LAN API serves 200 and 304 (ETag), and the SDK client goes network, then cache, then fallback against the LAN API.
- [ ] Manual device pass of `examples/expo-demo/TESTING.md` on iOS and Android (owner: user).
- [x] Claude Code project files:
  - root `CLAUDE.md`;
  - `.claude/settings.json` (safe allowlist; deploys gated);
  - 7 skills (`sdui-block-change`, `rn-sdk-change`, `run-expo-demo`, `publish-flow-ota`, `mcp-tool-change`, `verify-and-log`, `deploy-cloudflare`);
  - the `sdui-parity-reviewer` agent;
  - `examples/expo-demo/CLAUDE.md`.

## Deliverable 7: Open-source foundations

- [x] Renamed to the `@kopees/*` npm scope, with deprecated aliases for the old export names.
- [x] Licenses: Apache-2.0 (`packages/*`, `examples/*`) and AGPL-3.0 (`apps/*`), plus root explainer and NOTICE.
- [x] Contributor docs: README, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, GOVERNANCE, ROADMAP, ARCHITECTURE, SELF_HOSTING, MAINTAINING.
- [x] GitHub issue forms, PR template, CODEOWNERS and labels.
- [x] CI (build, typecheck and tests on Node 22/24, Expo typecheck, gitleaks, DCO, Docker), Changesets release, CodeQL and Dependabot.
- [x] `npm run dev` one-command stack, backward-compatibility fixtures and public API contract tests.
- [x] Self-hostable: generic wrangler configs, `.env.example`, Docker and compose, startup key guard.
- [x] Commits use the project identity `Team Kopees <team@kopees.com>`, not a personal one.
- [x] GitHub org `kopees-org` with kopees.com verified. The `protect-main` ruleset requires PRs, signed commits and the 7 CI/CodeQL checks. team@, security@ and conduct@ are live through Cloudflare Email Routing.
- [x] Repo public at github.com/kopees-org/kopees. CI is green on GitHub, including the Docker job.
- [x] npm org `@kopees` with trusted publishing (OIDC, provenance). See `docs/MAINTAINING.md`.
- [x] A GitHub App token (`kopees-release-bot`) for the Changesets release PR, so CI runs on it.
- [x] First npm releases from CI: `0.2.0`, then `0.3.0` (Node 22+).

## Deliverable 8: Multi-tenant foundation (launch plan, Phase 1)

- [x] 1.1 SQL storage: one migration set for Cloudflare D1 and `node:sqlite`; workspace-scoped `SqlFlowRepository`; flow version history and audit log; `DATABASE_PATH` persistence for self-hosting; shared repository contract tests.
- [x] 1.2 API keys: `kp_sec_…` and `kp_pub_…` keys, SHA-256 hashed, revocable, audited; requests routed to the key's workspace; `/v1/keys` create, list and revoke; isolation tests (A can't read B's flows, analytics or keys); keyless requests keep using `default`.
- [x] 1.2 Live SDK check (deployed to production on 2026-12-20, smoke-tested): per-workspace `sdk_installs` heartbeats (no PII), the `GET /v1/studio/sdk-status` route and `sdk_heartbeat` SSE events (also from the Worker's KV fast path over Durable Object RPC); Studio **Connect app** page; SDK `publishableKey`, `appVersion`, `debug`, dev-build fallback warnings and `verifyKopeesSetup()`.
- [x] 1.3 One Durable Object per workspace (the edge resolves keys through D1, and the object binds to its workspace and re-checks keys), KV keyed per workspace with `default`'s keys unchanged. Off until the D1 binding exists (1.7). Verified with `wrangler dev` and local D1.
- [x] 1.4 GitHub and Google sign-in with sessions: OAuth code flow (PKCE for Google), verified emails only, personal workspace on first sign-in, hashed session tokens in `__Host-` HttpOnly cookies, CSRF Origin guard, cookie CORS for Studio only, edge session routing on Cloudflare. Tested with mocked providers on SQL and in memory.
- [ ] 1.4 Real sign-in check with the user's OAuth apps. Local GitHub browser sign-in works. Google client created and its credentials verified; the Google browser check and the production secrets are next (owner: user).
- [x] 1.5 Studio sign-in screen (configured providers, error messages, workspace-key escape hatch), session mode (cookie plus `X-Kopees-Workspace`, SSE via `?workspace=`), account menu with workspace switcher and sign-out, API keys dialog (create with show-once, list by prefix, revoke with confirmation). Key mode is unchanged when the server has no sign-in.
- [x] 1.6 Security baseline: in-memory rate limits on sign-in, events, keys, publish and writes (`429` + `Retry-After`); a 256 KB events body limit; Studio `_headers` with a strict CSP, HSTS and frame-ancestors; CORS locked to the Studio origin (1.4); audit entries for publish, keys, workspaces and sign-in.
- [x] 1.7 Production migration to D1 and a "Kopees Demo" workspace: D1 `kopees` created and migrated, `default` renamed "Kopees Demo", API and Studio deployed with steps 1.3–1.6. Existing flows, ETags and `STUDIO_API_KEY` unchanged. Production sign-in turns on once the OAuth secrets are set.
- [x] 1.8 First-run workspace setup after sign-in (workspace name, app name and platforms, first use case, where to start; skippable), `PATCH /v1/auth/workspaces/:id` with session, Origin and role checks, migration `0003_workspace_setup`. API keys dialog layout fixed.

## Deliverable 9: Studio shell in the style of Figma and Framer (launch plan, Phase 2)

- [x] 2.1 Editor spec in `DESIGN.md` ("Studio editor": layout, density, selection, shortcuts, motion), shell tokens (`src/shell/tokens.css`), self-hosted Inter and Mona Sans variable fonts, and Google Fonts removed from the page and the CSP.
- [x] 2.2 Shell layout: a Studio menu replaces the page tabs (with a live dot); 48px top bar with Device/Canvas and Edit/Preview; compact density layer (`src/shell/shell.css`: 32px rows, 28px controls, 11–13px type); Screens size to content above Layers; quiet add buttons (white pill for Publish only). Checked with headless Chromium screenshots in dark, light, Device and Canvas views.
- [x] 2.3 Keyboard shortcuts and the ⌘K command palette (`src/shell/shortcuts.ts`, `CommandPalette.tsx`): navigation, edit, view, zoom and screen commands; ⌘D, ⌫, ⌘±, ⇧0/⇧1, ⌘\, ⌘↵, Esc; platform-aware key labels; typing and modal guards. Also fixed screen rows not taking clicks under the hover actions.
- [x] 2.4 Load heavy pages on demand; virtualized long lists; initial JS under 250 kB gzip.
  - Initial JS 81 kB gzip (was 200 kB in one file); editor 166 kB. CI enforces 250 kB for both (`npm run size`).
  - Virtualized lists deferred: the longest lists are capped (MCP activity 60, SDK installs 200) or short (40 MCP tools, ~40 elements). Revisit if a list grows unbounded.
- [x] 2.5 Split `styles.css` into tokens and per-component files.
  - Now 19 files in `apps/studio/src/styles/` (`theme.css` holds the color tokens), imported in cascade order by `index.css`. The built CSS is byte-identical to before.
- [x] 2.6 Lighthouse ≥ 90 (Performance, Accessibility) and a walkthrough with the user.
  - [x] Lighthouse (local production build, 2026-12-21):
    - Sign-in screen, mobile: Performance 98, Accessibility 100.
    - Editor, mobile: Performance 92, Accessibility 96.
    - Editor, desktop: Performance 100, Accessibility 100.
    - Production sign-in measured 85 / 100 before these fixes; re-measure after the deploy.
  - [x] Walkthrough with the maintainer (2026-12-21: "its fast"; Phase 2 closed).
  - [x] Production after deploy: sign-in Performance 90 (median of 89, 92 and 90), Accessibility 100, Best Practices 93.

## Deliverable 10: Regional data and latency (launch plan, Phase 1b)

Goal: every request is fast wherever the app's users and the Studio's editors are, and workspaces can choose where their data lives.

- [x] R.1 Measure: `Server-Timing` (auth, kv, do, edge with data centre) on every Worker response; `scripts/latency.mjs`; a manual **Latency** workflow for a second region (GitHub runners); baseline in `docs/DEPLOY_CLOUDFLARE.md`. The edge also resolves the workspace once per request (KV misses no longer look the key up twice).
- [x] R.2 Edge key cache in KV (`src/kvKeyCache.ts`: filled on first use, purged on revoke, re-checked against D1 in the background every 5 minutes), so app traffic doesn't wait on D1. `/health` is answered at the edge; `?deep=1` checks the Durable Object.
- [x] R.3 D1 global read replication with the Sessions API for reads.
  - [x] Code: the edge reads sessions and keys through `withSession('first-unconstrained')`, and a miss is checked again on the primary.
  - [x] `read_replication` is `auto` on the prod `kopees` database (2026-12-20). The latency script shows no regression.
- [ ] R.4 Durable Object placement: `workspaces.region` and `locationHint`, defaulting to the creator's continent.
  - Folded into R.5 (decided 2026-12-20). Cloudflare already creates a new workspace's object near its first request, which is the creator's own Studio session: sign-in never contacts the new object. So the hint would rarely change placement. The region column lands with R.5 residency, where it is needed. Existing objects, including Kopees Demo in APAC, can't move without a data copy.
- [x] R.5 Code: EU, US or Asia-Pacific (preferred, not guaranteed) for new workspaces, with the region in the workspace id ([issue 115](https://github.com/kopees-org/kopees/issues/115)).
- [x] R.5 In production (#117): EU and US stores created, `REGIONS` set, and one test workspace checked in each region.
- [x] R.6 Docs: regions in DEPLOY_CLOUDFLARE, SELF_HOSTING and ARCHITECTURE; self-hosting stays single-region with zero config.

## Deliverable 11: Studio UX v2, modelled on pro design tools (launch plan, Phase 2b)

Interaction patterns from reference screenshots of a pro web-design editor; the Kopees look stays as in `DESIGN.md`. No third-party branding or assets.

- [x] U.1 "Studio UX v2" spec in `DESIGN.md`; mockups signed off by the maintainer (2026-12-21). Scope note: onboarding only, no paywall features or copy.
- [x] U.2 Top bar v2 (insert tools; flow name and placement; undo/redo, issue count, Preview, blue Publish at AA contrast), Studio menu with mode shortcuts (Editor ⌥1 and Connect ⌥4 now; A/B tests ⌥2, Analytics ⌥3 and Settings ⌥5 reserved for U.9–U.11) plus Quick actions, and the floating view bar (Device/Canvas, light/dark, zoom).
- [x] U.3 Left panel tabs (Screens, Layers, Assets) with search; resizable panels (drag, keyboard, double-click reset), widths and tab remembered. Assets lists the flow's media (selects where it is used) and theme colors (copy hex).
- [x] U.4 Right panel: "Design" renamed "Style"; all 17 Inspector sections collapsible with remembered state; Element Animation is a "+" until used. The Agent tab lands with Phase 3 (hidden without an AI key, so no placeholder now).
- [x] U.5 Color picker v2 (Solid/Linear/Radial tabs, 2D saturation/brightness square, hue & alpha sliders, editable HEX & alpha, eyedropper, flow & saved color styles in `shell/ColorPicker.tsx` and `AssetsPanel.tsx`) and Style-tab **Selection colors** (`shell/selectionColors.ts`) replacing all native `<input type="color">` inputs.
- [x] U.6 Device frame headers (`shell/DeviceFrameHeader.tsx` in Device view + consistent artboard headers in `FlowCanvas.tsx`); 60 fps drag-to-move elements on the phone (`shell/dragSnap.ts`, `PhonePreview.tsx`: pointer capture, `requestAnimationFrame` + `translate3d`, 1.03 lift & 160ms settle honoring `prefers-reduced-motion`, 6px vertical centre & 5px sibling horizontal centre `#ff5577` snapping guides, safe-area clamping, live `x  y` readout + zero-reflow Style panel `DragPositionBus`, real `<button>` move targets with 1px / 10px arrow-key nudge runs collapsing into one undo snapshot); expanded `offsetX`/`offsetY` (`±480`/`±800`) through the `sdui-block-change` checklist (`@kopees/core`, `@kopees/react-native`, Studio, MCP, changeset).
  - [x] U.6b Alignment guides for edges, middles, margins and equal gaps, and an 8px grid while moving (`shell/dragSnap.ts`, `shell/dragGuides.ts`).
- [x] U.7 Publish popover and Share popover (`shell/PublishPopover.tsx`, `shell/SharePopover.tsx`): the top-bar Publish button now opens a summary (placement with live dot, live version and age, app installs seen in the last 24 h, A/B variant note, blocking issues that open the issue list, "Copy flow URL"), and the blue "Publish vN" inside it is the confirmation (invariant 6); Share lists workspace members with role and "(you)" via new `GET /v1/auth/workspaces/:id/members` (SQL and in-memory stores, isolation tested), or explains single-workspace mode without sign-in, plus "Copy Studio link".
  - [x] U.7b Email invites with a role (`invites.ts`, `mailer.ts`, migration `0006_invites`): create, list, revoke and accept; 7-day single-use links bound to the invited verified email; 50 a day per workspace; Share popover form and pending invites; copyable link when no mailer is configured or a send fails.
    - [x] Invites by link live in production (2026-12-22): migration `0006` applied, API and Studio deployed.
    - [x] Emails turned on in production: Workers Paid confirmed, kopees.com onboarded for sending, and one real invite email received.
  - [x] Who published the live version, in Publish. Known for versions published after this was added.
  - [ ] Member presence in Share (not stored yet).
- [x] U.8 Workspace home (`HomePage.tsx`, `homeCards.ts`), Studio's first page: flow cards (thumbnail, name, placement, status, publish time) for every published variant and the draft; Live and Unpublished filters; search; "New flow" on a free placement; a confirm before unpublished changes are replaced.
  - [x] Folders on the Flows page (`flowLibrary.ts` `setFolder`, `FlowsPage.tsx`): move, rename, filter, and new flows land in the open folder.
- [x] F.1 Flow library (`apps/api/src/flowLibrary.ts`): every flow has its own draft and undo history; `/v1/studio/drafts` and `?draft=<id>`; MCP `list_flows`, `create_flow`, `open_flow`, `archive_flow` and `draftId`; single-draft workspaces upgrade in place.
- [x] F.2 Traffic shares per placement, separate for iOS and Android: `PUT /v1/studio/placements/:placement/traffic`, `platformWeights`, MCP `set_flow_traffic` (confirmed), migration `0007_platform_weights.sql`. The controls in Studio are F.3.
- [x] F.3 Studio: Home opens each flow's own draft (new, rename, duplicate, archive), "Make live" and a percentage editor with separate iOS and Android splits, both confirmed. Two people can work on different flows at once.
- [x] F.4 Analytics per flow (started, completed, people per screen), for everyone, iOS or Android, kept after it stops being live and after old events are pruned.
- [x] U.9 Settings page (⌥5): Account, General (name, agent memory), Members (invite, change role, remove), API keys, Usage (agent quota, app versions seen), Danger zone (leave). A workspace logo and deleting a workspace come later.
- [x] U.9b Create a workspace from the account menu or Settings; it opens on its setup, and nothing in it is live.
- [x] U.10 A/B tests page (⌥2): tests list, setup (flows, control, split, everyone or one platform, goal: finish the flow or reach a screen) and results (verdict, people, rate, chance to beat the control). Starting a test or making a flow live confirms first (invariant 6). A chart over time, new installs only and a notification opt-in goal come later.
- [x] Onboarding-only scope: "Finish" replaces "Paywall Handoff" across Studio, core messages and MCP. The trial timeline block is legacy (renders and edits, not offered). Demo flow, starter flows and templates have no paywall screens.
- [x] U.11 Analytics page (⌥3): flow starts, completed flows, completion rate and screen funnel, from 7 days to 52 weeks, filtered by platform and broken down by flow or platform, with hover and keyboard readings and a table. Built on `GET /v1/studio/analytics/:placement/daily`.
- [x] C.1 Campaigns, serving: several A/B tests on one placement, in order, for everyone or one platform, on top of the placement's split; pause, resume and reorder (`apps/api/src/flowTests.ts`, `chooseVariant` in core).
- [x] C.2 Results per campaign: `campaignId` in the flow response, the SDK's events and the counts, worked out for older SDKs. C.1 ships with it.
- [x] C.3 Campaigns page in Studio: several per placement, in order, with pause, resume, reorder and end (`apps/studio/src/TestsPage.tsx`).
- [x] C.4 People keep their flow when a split changes, also with released SDKs (`apps/api/src/keepFlow.test.ts`); change a campaign's split; MCP tools `list_campaigns`, `start_campaign`, `update_campaign`, `end_campaign`.
- [x] One slot per flow (#95): two flows on a placement can't share a variant, so their percentages move separately; flows that already did are separated. The campaign form has no Control choice: results compare with the flow that has the most users.
- [x] N.1 Campaigns with several audiences, and flows used on any placement (`apps/api/src/campaigns.ts`, migration 0013).
- [x] N.2 Sidebar on every page but the editor, real links and browser Back (`shell/AppSidebar.tsx`, `shell/route.ts`).
- [x] N.3 Campaigns list and campaign page, with audiences (`CampaignsPage.tsx`, `CampaignPage.tsx`, `CampaignDialogs.tsx`).
- [x] N.4 Flows page instead of Home; who sees a flow is decided only in campaigns (`FlowsPage.tsx`, `shell/MenuButton.tsx`).
- [x] N.5 Overview page, Studio's first (`OverviewPage.tsx`, `overview.ts`); MCP's `set_studio_view` can open it.
- [x] N.6 Unused code removed; accessibility pass over every page, the editor and its dialogs, in both themes.
- [x] U.11 follow-up: notification opt-in, the share of people who allowed notifications out of those who answered.
- [x] U.11 follow-up: the charts mark when flows were published, and when splits or audiences changed.
- [x] U.11 follow-up: time to complete, the median of how long people take (`flow_completed` sends `durationMs`). From SDK 0.8.0.
- [x] U.11 follow-up: how many people skip or go back on each screen, in the screen funnel. From SDK 0.9.0.
- [x] U.11 follow-up: fallback rate, the share of people who saw a saved or bundled flow. From SDK 0.9.0.
- [x] U.11 follow-up: quiz answers, how many people picked each option.
- [x] U.11 follow-up: loading time, how long people wait for a flow's first screen (median, and the slowest 5%).
- [x] U.11 follow-up: filter and breakdown by app version in Analytics (`funnel.ts`, migration `0016_daily_app_version.sql`).
- [ ] U.11 follow-up: Ask bar.

## Deliverable 12: AI chat agent in Studio (launch plan, Phase 3)

The agent edits flows through the MCP tools on the workspace's live session. It never publishes without confirmation, and it is off without `ANTHROPIC_API_KEY`.

- [x] 3.1 API (#64):
  - `GET /v1/agent/status` and streaming `POST /v1/agent/chat` (SSE);
  - per-workspace daily quota in D1 (default 50, `AGENT_DAILY_LIMIT`);
  - a tool-call cap and timeouts, with one undo per turn;
  - tests with a mocked model (`apps/api/src/agent/agent.test.ts`, 23 tests).
- [x] 3.2 Studio Agent tab (#65): streaming answer, inline tool steps, stop, "Undo all", "Publish?" with confirmation, quota line; hidden when the agent is off. Tests in `apps/studio/src/agent/agentPanel.test.tsx`; Playwright run against a mocked stream.
- [x] 3.2b Attachments and memory (#68): images, PDFs and text files on chat messages; Claude's memory tool per workspace in D1 (migration 0005) with a Memory view; the API's own message for `400` errors.
- [x] 3.3 Reliability rules, compact tool results, and eval suite (`apps/api/src/agent/prompt.ts`, `tools.ts`, `compact.ts`, `apps/api/src/agent.eval.ts`):
  - [x] System prompt rules (`block.id` addressing, explicit transition rewiring, onboarding-only scope, `validate_flow` before finishing) plus cached block/template/theme reference; legacy `paywall_handoff` stripped from agent tool schemas and blocked at runtime; compact tool results with `validateFlowGraph` issues surfaced on `validate_flow`; 21 scripted eval cases in `apps/api/src/agent.eval.ts` (excluded from CI; harness and checks tested in `agent.test.ts`).
  - [ ] On-demand live eval run with `ANTHROPIC_API_KEY` (`npm run eval:agent --workspace=@kopees/api`) and results recorded in `progress.md` (costs API credits; owner: maintainer).
- [x] 3.3b Reliable live canvas sync & per-screen review (maintainer dogfooding fix):
  - [x] `/v1/agent/chat` streams updated `flow` snapshots in-band after mutating tools and on `done`; Studio pauses outbound `PUT /v1/workspace` during agent turns, clears overlapping suppression timers, guards monotonic revisions, and falls back to `GET /v1/workspace` so edits always appear before and after Publish.
  - [x] Per-screen review card in Studio's Agent tab (`screenDiff.ts`, `AgentPanel.tsx`): jump to any changed screen, Accept or Decline individual screens (clean single-screen revert keeping transitions valid), Accept/Decline all, and multi-screen selection chips (`Changes for: …`) for targeted follow-up edits.
- [x] 3.4 Docs: `SELF_HOSTING.md`, `DEPLOY_CLOUDFLARE.md`, `ARCHITECTURE.md` (agent data flow), and `README.md` updated; fresh clone without `ANTHROPIC_API_KEY` still runs with zero config.
- [x] Saved conversations with the agent, a list per flow under History, with search, rename and delete (`apps/api/src/agent/chats.ts`, `apps/studio/src/agent/ChatHistory.tsx`).
- [ ] 3.5 Production:
  - [x] Secret set, API and Studio deployed, smoke test passed (2026-12-22).
  - [ ] A real chat at app.kopees.com and the phase review (owner: maintainer).

## Deliverable 13: SDK speed and smoothness (launch plan, Phase 4)

- [x] Loading (#92): `loadFlow` stays within `timeoutMs` even with slow storage or a slow response body, asks once when called twice, preloads the next screens' images, and takes an optional `renderLoading`.
- [x] Motion and redraws (#93): no flash before a transition, easing that matches Studio, "reduce motion", every screen starts at the top, and blocks redraw only when what they show changed.
- [x] Staggered entrances: Auto-Stagger in Studio sets each element's delay, and the SDK plays them. No new schema field.
- [x] Timings (#96): `onScreenTiming`, the `debug` log and `screen_viewed` properties say how long each screen took to be ready.
- [x] Screen readers (#105): buttons, quiz options, switches, headings, inputs and the progress bar have roles, names and states.
- [x] iPhone simulator check (#105): the whole flow in dark and light, five network failures, the offline fallback and a cold start offline (`examples/expo-demo/device-check`).
- [ ] Real devices: an iPhone with VoiceOver, and a low-end Android with TalkBack and a throttled network; 60 fps.
- [ ] Released to npm with the version-packages PR (#59; owner: maintainer).

## Deliverable 14: Original templates (launch plan, Phase 5)

- [x] Phones draw gradients, icon tiles and illustrations like Studio (#107).
- [x] Ten original category templates, in light and dark, shared by Studio, MCP and the AI agent, with no real app names or paywalls. Photos in seven of them are free ones from Unsplash.
- [x] Theme presets without third-party names; MCP still accepts the old ids.
- [x] Ten different looks: stickers and patterns behind screens (`screen.decor`), poster headings, picture tiles and chips, sliding cards and reviews, and pickers for numbers. All of it works in the SDK, Studio, MCP and the agent.
- [x] A flow with sample reviews can't be published until they are replaced or removed.
- [x] Six more, led by a picture or by type instead of stickers: 3D, glass, depth, classical, aesthetic and modern. The 3D pictures and landscapes are drawn by `scripts/template-art`, so they are ours to license, and each has a day and a night version.
- [x] `packages/mcp/src/templates.test.ts` checks validity, contrast, every path and every repeated answer.
- [x] Design review by the maintainer (2026-12-23, #109).

## Deliverable 15: Analytics at scale (launch plan, Phase 5b)

- [x] Store chosen and written up (`docs/adr/0001-analytics-store.md`).
- [x] People are counted once without a limit of 50,000 events (`peopleLedger.ts`).
- [x] Event queue with retries, a raw event archive and a place for failed batches (`eventPipeline.ts`), optional for self-hosters.
- [x] Queue and archive turned on in production (#112), and `/v1/events` p95 compared: 289 ms, up from 162. The SDK doesn't wait for it.
- [x] Older raw events move to the archive, and failed batches are counted again every hour.
- [x] Both deployed to production (#113).
- [x] Load test (local; results in ADR 0001), a retention setting, and deleting a workspace's raw events from Studio.
- [x] kopees.com keeps raw events for 365 days (maintainer's choice, 2026-12-23).
- [x] A.5 deployed (#114).

## Deliverable 16: Launch hardening (launch plan, Phase 6)

- [x] An owner can delete a workspace and restore it for 7 days; after that nothing of it is left in any store ([#126](https://github.com/kopees-org/kopees/issues/126)).
- [x] Anyone can delete their account, and no shared workspace loses its last owner that way.
- [x] Both deployed to production (2026-12-23).
- [x] An owner can delete one app user's data everywhere, including archive files shared with other people and batches still on their way.
- [x] That deployed to production (#129, 2026-12-23).
- [x] App users' ids stay out of Cloudflare's request logs (#131).
- [x] Privacy policy, terms and data processing agreement: checked by a lawyer, and live.

## Deliverable 17: Native SDKs (launch plan, Phase 6b)

- [x] The design is written up ([ADR 0002](adr/0002-native-sdks.md)).
- [x] iOS: flow format and engine in Swift, with the same answers as the TypeScript engine on every generated case.
- [x] iOS: a client with the time limit, saved flow, flow in the app, analytics and setup check.
- [x] iOS: every element drawn in SwiftUI, compared with the React Native app on all 99 template screens.
- [x] iOS: a demo app, running on a real iPhone (iPhone 16, 2026-12-24).
- [ ] iOS: a pass with VoiceOver on a real iPhone (owner: maintainer).
- [x] iOS: published for the Swift Package Manager (0.1.0, 2026-12-26).
- [x] Android: flow format, engine and client in Kotlin, with the same answers as the TypeScript engine on every generated case.
- [x] Android: every element drawn in Jetpack Compose, compared with the React Native app on all 99 template screens.
- [x] Studio's Connect app page and workspace setup cover Swift, Kotlin and Flutter.
- [ ] Android: the demo app on a real phone, and a pass with TalkBack (owner: maintainer).
- [x] Android: published on Maven Central (0.1.0, 2026-12-26).
- [x] Flutter: flow format, engine and client in Dart, with the same answers as the TypeScript engine on every generated case.
- [x] Flutter: every element drawn with Flutter's own widgets, compared with the React Native app on all 99 template screens on iPhone.
- [x] Flutter: compared with the React Native app on all 99 template screens on Android, and tried by hand in the emulator.
- [ ] Flutter: the demo app on a real phone, and a pass with VoiceOver and TalkBack (owner: maintainer).
- [x] Flutter: published on pub.dev (0.1.0, 2026-12-26).

## Deliverable 18: Editor like a design tool (launch plan, Phase 7)

- [x] 7.1 Layer order (front, forward, backward, back), the same in Studio and every SDK.
- [x] 7.2 Simple shapes in Studio, every SDK and MCP.
- [x] 7.3 Add shapes and text directly on the phone.
- [ ] 7.4 The everyday improvements from the reference screenshots, approved by the maintainer.

## Deliverable 19: New template styles (launch plan, Phase 8)

- [x] 8.1 Style directions chosen by the maintainer.
- [ ] 8.2 What the format needs for depth and 3D, in every SDK, still with reduced motion on.
- [x] 8.3 Complete templates, reviewed in light and dark and on a small phone.
- [ ] 8.4 Browse by style in Studio.

## Deliverable 20: Pricing and payments (launch plan, Phase 9)

- [x] 9.1 Costs and market research; plans, prices and currency chosen by the maintainer.
- [x] 9.2 Where billing code lives, as an ADR ([ADR 0003](adr/0003-billing.md)). A fresh clone runs without Stripe.
- [x] 9.3 Plans and limits enforced on the server. A limit never stops onboarding in a live app.
- [x] 9.4 Checkout, customer portal and webhooks in test mode.
- [x] 9.5 Pricing page, Billing settings and limit messages.
- [x] An Upgrade dialog opens wherever a plan limit stops someone and a bigger plan has more.
- [ ] 9.6 Taxes set up, confirmed by an accountant (owner: maintainer).
- [x] 9.7 One real purchase, made and canceled by the maintainer (2026-12-30). A refund was tried in test mode only.

## Deliverable 21: Media and AI generation (launch plan, Phase 10)

- [x] 10.1 Uploads per workspace, in its region, deleted with it.
- [x] 10.4 Video and Lottie in flows without slowing the first screen: the still picture first, and always with reduced motion on.

After launch (put off on 2026-12-29):

- [x] 10.2 Higgsfield's terms read and written down in the launch plan.
- [ ] 10.2 Higgsfield's written OK for people signing in to their own account from Studio (owner: maintainer).
- [ ] 10.3 Pictures and motion made in Studio with the person's own Higgsfield account; the sign-in stored encrypted and deleted when they disconnect; results kept in the workspace's files.

## Deliverable 22: Company, legal pages and go-live (launch plan, Phase 11)

- [x] Legal name, address and governing law chosen: a sole proprietor in Toronto, Ontario (owner: maintainer).
- [x] "Kopees Inc." removed from Stripe (owner: maintainer).
- [ ] "Kopees" registered as a business name in Ontario (owner: maintainer; put off on 2026-12-27).
- [x] Legal pages updated for payments. That text appears only once plans are sold.
- [x] Legal pages checked by a lawyer.
- [x] Legal pages live.
- [x] Every SDK released with the new elements.
- [x] kopees.com's page shown to signed-out visitors at app.kopees.com.

## Deliverable 23: Live output in the editor

- [x] The editor shows what the app gets from a flow, and it updates with every edit and while the flow plays.
- [x] Code that reads the answers, for each SDK.
- [x] One text to copy for a coding agent.

## Deliverable 24: Brand assets

- [x] Logo, app icon, icons and images kept per workspace, with a name and a note, and shared by its flows.
- [x] Added, changed, used and removed in the editor, under Assets.
- [x] The Studio agent gets the list with every message and can look at each picture.
- [x] Any media, many files at once, in folders and zips too: pictures, videos, Lottie animations, sounds, fonts and documents. Videos and sounds are converted in the browser.
- [x] Animations and videos play in the editor. Sounds, fonts and backgrounds are one click away.
- [x] The Studio agent opens videos, animations and documents, searches a long list, and uses the team's own fonts.

## Deliverable 25: Fonts and text styles

- [x] Font, weight, size, italic, underline, strikethrough, capitals and letter spacing for headings, subtexts, badges and buttons.
- [x] A font for headings and one for all other text, set for the whole flow.
- [x] Shown by the React Native, iOS, Android and Flutter SDKs, and by the phone's own letters while a font isn't there.
- [x] The MCP tools and the AI agent can find and set fonts.
- [x] SDKs released with fonts.
- [ ] Own font files uploaded in Studio.

## Deliverable 26: Scenes and interactions

- [x] Movement after a tap, a long press, a swipe or an answer, with the main button, or when a screen opens, and then to any screen.
- [x] Backgrounds with parts that move on their own.
- [x] Played by the React Native, iOS, Android and Flutter SDKs and Studio's preview, and edited in Studio's inspector.
- [x] The MCP tools and the AI agent can make them.
- [x] SDKs released with interactions.

## Deliverable 27: Calculated results

- [x] Numbers worked out from answers, with words for each range, shown in texts and passed to the app.
- [x] Branching on ranges of numbers.
- [x] The same results in the React Native, iOS, Android and Flutter SDKs and Studio's preview.
- [x] Edited in Studio, and made by the MCP tools and the AI agent.
- [x] SDKs released with calculated results.

## Deliverable 28: Sounds, shaking and tilting

- [x] Sounds with an interaction or for a whole screen, built in or from an own file.
- [x] Interactions that start with a shake, and stickers and background layers that follow the phone.
- [x] In the React Native, iOS, Android and Flutter SDKs and Studio, and made by the MCP tools and the AI agent.
- [x] Listened to and tried on real phones.
- [x] SDKs released with them.

## Deliverable 29: Finishing the product before launch (launch plan, Phase 12)

- [x] 12.1 "Use Template" always makes a new draft flow in the library, and changes no campaign.
- [x] 12.2 Sign-up and sign-in by email, with limits on attempts, and one account per verified address.
- [x] 12.3 A new sign-in page, approved by the maintainer.
- [x] 12.4 Email sent through Cloudflare, with one real invite received. Self-hosting still works without it.
- [x] 12.5 More phone models in the editor's preview.
- [x] 12.6 Pages, places and texts in all of Studio reviewed, with AI & MCP under Integrations. Old links still work.
- [x] 12.7 Text Styling labels, the phone's own fonts by name, and icon libraries.
- [x] 12.8 Every SDK released: npm 0.13.1 (core 0.13.0), iOS and Flutter 0.3.0, and Android 0.3.1.

## Deliverable 30: Icon libraries

- [x] About 19,000 icons from five open-source libraries in 16 styles, with a search, in Studio's Insert panel, for icon elements and buttons, and as colored pictures for stickers.
- [x] Shown by the React Native, iOS, Android and Flutter SDKs and Studio's preview, with a built-in icon for older SDKs and when a picture can't be loaded.
- [x] The MCP tools and the AI agent can find and use them.
- [x] SDKs released with them.

## Deliverable 31: An admin for the whole server

- [x] A page in Studio with sign-ups, workspaces, plans, AI use and health, only for the address in `ADMIN_EMAIL`, checked by the API on every request.
- [x] Controls that ask first and are logged: free plans, checking a plan with Stripe, restoring a workspace, revoking a key, signing someone out, pausing the AI agent.
- [x] Every payment of the last 12 months, with a button to mark it as refunded and a note.
- [x] Off by default for self-hosted servers, and documented in `docs/ADMIN.md`.
- [x] Live on kopees.com, and looked at by the maintainer.

## Deliverable 32: Results per campaign, and analytics for all of them

- [x] A campaign's Results tab has its numbers over time, its flows compared, a screen funnel per flow and its quiz answers.
- [x] An audience's results have the funnels and quiz answers of its own people.
- [x] Analytics adds up and compares every campaign, and each leads to its results.
- [x] Results can be limited to one version of a flow, with the screens it had, and to the days since a publish. An audience for everyone can be split by platform.
- [ ] The SDKs say which version of a flow a person saw.
- [ ] A chart over time for one audience.

## Deliverable 33: Speed checklist

- [x] Loading shapes, time limits on every call, paging of the flow list, one request for the Overview's numbers, and archiving that shows at once.
- [x] WebP pictures in templates and on the blog, kept by browsers for a day.
- [x] Anonymous speed reports from kopees.com, and traces for 1 in 100 API requests.
- [x] The editor measured on a simulated slow device.
- [ ] Studio and an app with the SDK tried on a real cheap Android phone.
