# OnboardKit Studio — Autonomous Build & Iteration Progress

## Baseline (Before Composable Refactor)
- Monorepo established: `@onboardkit/core`, `@onboardkit/api`, `@onboardkit/react-native`, `@onboardkit/studio`.
- Figma grey dark mode, light mode, forest green accent, multi-device iOS/Android preview, Flow Map branching canvas, Screen Gallery modal, Delete Confirmation modal, Media Picker (3D/Art/Emoji/URL/Device/Lottie), and Gradient Editor implemented.
- **User-Identified Gaps to Solve Now:**
  1. Selecting content on a screen selected the entire monolithic block instead of individual Title, Subtext, Media, or Options.
  2. Subtext / subtitle editing and option/item sub-editors were missing on several blocks (e.g. `quiz_single`).
  3. Users could not add new elements (Heading, Subtext, Media, Badge, Button, Spacer, etc.) into an existing/templated screen or manage per-screen layers.

---

## Iteration Log

### Iteration 0 — Planning, Specs & Playbook
- **Status:** Completed
- Created `docs/GOALS_AND_OBJECTIVES.md`, `docs/DELIVERABLES_AND_ACCEPTANCE.md`, `docs/STUDIO_SKILLS.md`, and `progress.md`.
- Next: Loop 1 — Upgrade `@onboardkit/core` schema & composable demo/template flows.

### Iteration 1 — Atomic Composable Schema (`@onboardkit/core`)
- **Status:** Completed & Verified (`npm run build --workspace=@onboardkit/core`, 11/11 tests passing)
- Added 6 first-class atomic blocks: `heading`, `subtext`, `badge`, `media`, `button`, `spacer` (divider/gap), each with independent `layout`, alignment, dimensions, and typography (`fontSize`, `fontWeight`, `align`, `textColor`, `lineHeight`).
- Made inline titles/subtitles optional on compound blocks (`quiz_single`, `quiz_multi`, `social_proof`, `loader`, `permission`, `feature_list`, `comparison`, `paywall_handoff`) while preserving full backward compatibility.
- Upgraded `DEMO_FLOW` so every screen is composed of independently selectable layers (e.g. `goal_quiz` now has separate `heading`, `subtext`, and `quiz_single` layers).
- **Self-Review:** Clean, zero breaking changes, Zod validation catches invalid screens and transitions.

### Iteration 2 — React Native SDK Parity (`@onboardkit/react-native`)
- **Status:** Completed & Verified (`npm run build --workspace=@onboardkit/react-native` passed with zero errors)
- Implemented native rendering for all 6 atomic blocks (`heading`, `subtext`, `badge`, `media`, `button`, `spacer`) with full typography, alignment, width/height, X/Y offset, padding, opacity, and inline button actions (`next`, `back`, `skip`, `complete`, `permission`).
- Made compound block headings/subtitles optional to pair cleanly with standalone `heading` and `subtext` layers.

### Iteration 3 & 4 — Composable Layers Tree, Add Element Catalog, Tap-to-Edit & Drag Nudge
- **Status:** Completed & Verified (`npm run build` + 11/11 tests passing)
- Replaced monolithic `blocks[0]` editing with per-`blockId` `SelectionTarget` (`frame | header | cta | block:<id>`).
- Added Figma-style **Layers** tree in the left sidebar showing Header, every Block layer (with Up/Down/Delete controls), and Footer CTA.
- Created `AddElementModal.tsx` with 15 composable elements users can drop onto ANY screen (templated or blank).
- Upgraded all 12 screen templates in `AddScreenModal.tsx` (including a new **Blank Custom Canvas**) to compose independent `heading`, `subtext`, `badge`, `media`, and interactive layers.
- Added direct drag-to-nudge (`⋮⋮` handle on selected layer/CTA) + keyboard arrow-key nudging (`2px` / `Shift+Arrow 10px`) + 1-click Reset Position.
- Added full Typography controls (`fontSize`, `fontWeight`, `align`, custom `textColor`) for Heading & Subtext, plus option subtext editing on Quiz blocks and full editors for Social Proof, Feature List, Comparison, Loader, Permission, and Trial Timeline.

### Iteration 5 — Autonomous Self-Review & Polish Fixes
- **Self-Review Findings Identified:**
  1. Dragging an element updated live state without pushing a pre-drag snapshot to Undo history (`⌘Z` wouldn't revert the drag).
  2. Delete buttons were missing on `social_proof` testimonials, `comparison` rows, and `paywall_handoff` timeline steps.
  3. Inline `button` block with `action="permission"` lacked the `permissionType` selector (`push` / `att` / `location`).
  4. `heading`/`subtext` lacked a Line Height control; `badge` lacked background color + theme reset.
  5. Quiz option emoji lacked a 1-click quick-pick emoji strip.
  6. First block's `⋮⋮` drag pill (`top: -22px`) could clip slightly when `contentAlign === 'top'` due to `.phone-body` top padding (`18px`).
  7. Needed automated test validating all 12 screen templates and all 15 composable element creators against `FlowSchema`.
- **Applying all 7 fixes now…**
- **All 7 Fixes Verified (`npm run build && npm test`):**
  1. Added `onDragStart` pre-drag undo snapshot (`pushHistorySnapshot`) so `⌘Z` cleanly reverts visual drags.
  2. Added Delete buttons (`aria-label`) on `social_proof` testimonials, `comparison` rows, and `paywall_handoff` timeline steps.
  3. Added `permissionType` selector (`push` / `att` / `location`) when inline `button.action === 'permission'`.
  4. Added Line Height slider on `heading` / `subtext` and Pill Fill + Theme Reset on `badge`.
  5. Added 1-click quick emoji strip on Quiz option cards alongside custom emoji input.
  6. Increased `.phone-body` top padding to `26px` so the first layer's `⋮⋮` drag handle never clips in Top-aligned layouts.
  7. Added `apps/studio/src/templates.test.ts` validating all 12 screen templates, all 15 composable elements, and multi-block composition against `FlowSchema`.

## Final Status — Studio Production-Ready
- **Build:** `npm run build` — 4/4 workspace packages compiled cleanly (`apps/studio` built in 400ms).
- **Tests:** `npm test` — **14/14 passing** across `@onboardkit/core` (8), `@onboardkit/studio` (3), and `@onboardkit/api` (3).
- **Acceptance Criteria:** 100% checked off in `docs/DELIVERABLES_AND_ACCEPTANCE.md`.

### Iteration 6 — Per-Element Independent Vertical Alignment Fix
- **Bug Fixed:** Vertical alignment buttons (`Top` / `Middle` / `Bottom`) when editing an individual element were previously updating `screen.contentAlign`, which shifted every element on the screen together.
- **Solution:**
  - Added `'flow'` as the default for `ElementLayoutSchema.verticalAlign` (`'flow' | 'top' | 'center' | 'bottom'`).
  - Vertical alignment buttons in the Inspector now pin **only the selected element** to Top, Middle, or Bottom without moving any sibling layers (clicking the active pin again or clicking **Reset** returns it cleanly to natural flex flow).
  - Whole-screen stack alignment remains cleanly isolated on **Frame → Vertical Stack**.
  - Synced identical pinning behavior into `@onboardkit/react-native` (`OnboardingFlow.tsx`).

### Iteration 7 — Custom Illustrative Element & Layer Iconography
- Created `apps/studio/src/ElementIcons.tsx` with custom mini-UI SVG illustrations for every element type:
  - Chip/pill tag icon for `badge`, radio-button cards for `quiz_single`, checked checkbox cards for `quiz_multi`, cursor input box for `text_input`, headline + accent bar for `heading`, paragraph lines for `subtext`, framed horizon + sparkle for `media`, pill button with arrow for `button`/`cta`, split before/after columns for `comparison`, star-rating quote card for `social_proof`, progress ring for `loader`, bell + badge dot for `permission`, vertical node path for `paywall_handoff`, and progress bar for `header`.
- Applied across both the **Add Element** modal cards (`46×46` illustrated icon tiles) and the **Layers** tree in the left sidebar (`22×22` crisp icons).

### Iteration 8 — Flow Map Dragging, Mouse Zoom, Sticky Notes & Uniform Form Controls
- **Uniform Inspector Field Sizing (`36px`):** Standardized `.field select`, `.field input`, `.fig-num-input`, and `.rule-cond-grid` controls to a uniform `36px` height with custom dropdown chevrons (`appearance: none`) so macOS selects never look thinner than adjacent numeric inputs.
- **Mouse-Wheel Zoom & Draggable Flow Map Nodes:**
  - Added cursor-centered mouse wheel / trackpad zoom (`0.35x`–`1.8x`) on the Flow Map canvas (and `Ctrl/Cmd + Wheel` zoom on the Single Device stage).
  - Made every phone node and the Paywall Handoff node freely draggable on the Flow Map with live 60fps SVG Bezier connector updates, persisted in `ScreenSchema.canvasPos`, plus a 1-click **Auto-Layout** button and Undo support (`⌘Z`).
- **Sticky Notes on Flow Map:** Added `StickyNoteSchema` to `@onboardkit/core` and a **+ Sticky Note** button in the Flow Map HUD with draggable, resizable, 4-color pastel notes (`Yellow`, `Mint`, `Sky Blue`, `Rose Pink`) and inline editing.

### Iteration 9 — Templates Hub Main Page, Top App Templates, Full-Screen Media & Resizable Sticky Notes
- **Resizable Sticky Notes:** Persisted `width` & `height` on `StickyNoteSchema` and added a zoom-aware bottom-right corner resize grip (`sticky-resize-handle`) so sticky notes resize smoothly at any Flow Map zoom level.
- **Full-Screen Background Visuals & Full-Bleed Media:**
  - Added `ScreenBackgroundMediaSchema` (`media`, `overlayOpacity`, `blurPx`) and `MediaBlockSchema.fullBleed` across `@onboardkit/core`, `@onboardkit/react-native`, `PhonePreview.tsx`, and `Inspector.tsx`.
  - Users can now set full-screen photography, illustrations, device assets, or Lottie visuals with adjustable dark scrim & blur on any screen, or toggle **Full-Bleed (Edge-to-Edge)** on any `media` layer.
- **Templates Hub Main Page (`TemplatesPage.tsx`) + Real-World App Playbooks (`appTemplates.ts`):**
  - Researched and built faithful, composable multi-screen templates for **Cal AI**, **ReciMe**, **Headway**, **PhotoRoom**, **Linear**, and **FocusFlow**.
  - Made **Templates** the clean landing hub with category filters, search, live dual-phone previews, **Use Template**, and **Start Blank Flow**, plus a 1-click **Templates | Studio** switcher in the top bar.

### Iteration 10: Expo Device Demo & Claude Code Project Files
- **Claude Code setup:**
  - Added a root `CLAUDE.md` covering the monorepo map, commands, invariants (parity, `block.id`, the never-block SDK, pure-TS SDK, schema versioning, OTA confirmation), conventions and auth.
  - Added `.claude/settings.json`, 7 workflow skills under `.claude/skills/`, and the read-only `sdui-parity-reviewer` agent.
- **`examples/expo-demo`:**
  - A new Expo SDK 58 app for real-device testing.
  - `metro.config.js` maps the SDK to `packages/*/dist` and pins `react`/`react-native`/`zod` to the app. The root hoists RN 0.89 / React 19.3.1, while Expo 58 needs RN 0.88.2 / React 19.3.0.
  - `tsconfig.json` `paths` mirrors that for types.
  - The debug panel covers API target, health, flow probe, cache, A/B user ID, scheme and timeout, the event log, and answers.
  - Haptics, permissions, Lottie, AsyncStorage and custom-screen integrations are injected through props.
- **Root:** added the `npm run dev:expo` script.
- **Self-review:**
  - TypeScript 6 deprecates `baseUrl`, so I removed it.
  - Directory-style `paths` skipped RN's `exports`-based types, so they now point at concrete `.d.ts` files.
  - Fixed the `sdk:watch` script's working directory.
  - Permission modules are imported lazily so Expo Go platform limits can't crash startup.
- **Verification:**
  - `npx tsc --noEmit` is clean and `npx expo-doctor` passes 20/20.
  - `expo export` builds the iOS and Android bundles (723 modules). The source map shows no modules from the root `node_modules`, and the SDK comes from `packages/*/dist`.
  - LAN API: `/health` returns 200, the flow returns 200 with ETag `W/"main_onboarding-control-v1"`, and a request with `If-None-Match` returns 304.
  - SDK client end to end: network, then cache (ETag), then cache while offline, then fallback.
  - The manual device checklist (`examples/expo-demo/TESTING.md`) is still pending with the user.

### Iteration 11: Open-source foundations (Supabase-style open core)
- **Status:** Completed and verified. Not yet committed: the first commit is waiting on the maintainer's GitHub noreply identity.
- **What changed:**
  - **Rename:** `@onboardkit/*` → `@kopees/*` across 62 files.
    - `KopeesClient` and `createKopeesMcpServer` replace the old names, which stay exported as deprecated aliases.
    - MCP resource URIs changed from `onboardkit://` to `kopees://`, and the binary from `onboardkit-mcp` to `kopees-mcp`.
    - `ONBOARDKIT_*` env vars are still honored.
  - **Licenses:** Apache-2.0 for `packages/*` and `examples/*`; AGPL-3.0 for `apps/*`. The root `LICENSE` explains the split, alongside `LICENSE-APACHE`, `LICENSE-AGPL` and `NOTICE`.
  - **Publish metadata** on every package: `files`, `publishConfig` with provenance, `repository`, keywords, and internal dependencies pinned to `^0.1.0`. npm READMEs were added for core, react-native and mcp.
  - **Git:** initialized on `main`. The nested template `.git` in `examples/expo-demo` was moved out (backup in the session scratchpad). `.gitignore` was hardened, `.gitleaks.toml` allowlists the public dev key, and the staged tree scans clean.
  - **Community files:**
    - Root: `README` (rewritten), `CONTRIBUTING`, `CODE_OF_CONDUCT` (Contributor Covenant 2.1), `SECURITY`, `GOVERNANCE`, `ROADMAP`.
    - Docs: `docs/ARCHITECTURE.md`, `docs/SELF_HOSTING.md`, `docs/MAINTAINING.md`.
    - `.github/`: issue forms (bug, feature, new block, proposal), PR template, CODEOWNERS, labels.
    - `CLAUDE.md` gained an "Open source" section.
  - **Automation:**
    - CI: Node 20/22 build, typecheck and tests; Expo demo typecheck; gitleaks; DCO check; Docker build and smoke test.
    - Changesets release with npm provenance, CodeQL, and Dependabot.
  - **Contributor workflow:**
    - `npm run dev` runs the API and Studio together.
    - Backward-compatibility fixtures in `packages/core/test/fixtures/flows` are checked by `compat.test.ts`.
    - Public API contract tests cover the ETag/cache headers, public access, sticky A/B, the 426 schema gate, 404, and the events 202/400 responses.
  - **Self-hosting:**
    - Generic `wrangler.toml` files. The kopees.com production config moved, unchanged, to `wrangler.kopees.toml`, and the deploy scripts pass `-c`.
    - Studio's production `VITE_API_URL` moved from a committed `.env.production` into the `deploy:studio` script.
    - Added `.env.example`, `.dev.vars.example`, a `Dockerfile` (api and studio targets), `docker-compose.yml` and an nginx config.
    - The Node server now refuses to start with `REQUIRE_AUTH=1` and a missing or placeholder key.
- **Self-review findings and fixes:**
  - A duplicate `bin` key after the rename: fixed.
  - Built test files would have shipped to npm: excluded via `files`.
  - The gitleaks fingerprint ignore wouldn't match in CI history mode: replaced with a config allowlist.
  - A self-hosted Node server could fall back to the public dev key: now guarded.
  - A self-hosted Studio would silently target api.kopees.com: fixed by removing `.env.production`.
- **Verification:**
  - `npm run build` ✅; `npm run typecheck` ✅; `npm test` 47/47 ✅ (38 before, plus 9 new).
  - Expo demo `tsc` ✅ and `expo export --platform ios` ✅.
  - `npm pack --dry-run` ships only `dist`, README and LICENSE ✅.
  - `wrangler deploy --dry-run`: the production config is unchanged (kopees-api, KopeesHub DO, same KV) ✅.
  - `npm run dev` serves the API and Studio ✅; the compiled Node API with auth returns 200/401 as expected ✅.
  - The license scan of dependencies found no copyleft in published packages ✅.
  - No relative doc links are broken ✅.
  - Docker images are not built locally (Docker isn't installed); the CI `docker` job verifies them.

### Iteration 12: GitHub launch, branch protection and the release pipeline
- **Status:** Completed. Two items are waiting on the maintainer.
- **Repo:**
  - Published at github.com/kopees-org/kopees (public). kopees.com is verified on the `kopees-org` org.
  - Commits use `Team Kopees <team@kopees.com>` and are SSH-signed.
- **Protecting main:**
  - A single repo ruleset, `protect-main`: PR required (admins can bypass the single approval), signed commits, resolved threads, no force push or deletion.
  - 7 required checks, with the branch up to date: Node 20 and 22 build/typecheck/test, Expo demo typecheck, Secret scan, DCO sign-off, Docker images build, and CodeQL `analyze`.
  - Repo settings: merge commits off; branches deleted after merge.
- **CI and release fixes:**
  - #12: the DCO check skips `[bot]` commits, because the Changesets "Version Packages" commit has no sign-off.
  - #14: changelogs use `@changesets/cli/changelog`, so they no longer credit personal GitHub accounts. Dependabot ignores majors of zod (the FlowSchema contract), typescript and Expo-managed async-storage.
  - #18: Dependabot groups `vite` with `@vitejs/*` and ignores TypeScript majors in the Expo demo.
  - #23: `release.yml` moved to the `changesets/action` v2 input names. The v1→v2 bump (#1) passed PR CI but broke Release on main, because PR CI never runs `release.yml`.
  - Actions may now open PRs (repo and org), with the default token kept read-only. Release opens #13 "chore: version packages" (0.2.0).
- **Dependencies:**
  - Merged: changesets/action 2, checkout 7, setup-node 7, codeql-action 4, vitest 5, @changesets/cli 3, hono 5.
  - Closed: zod 4 (root and demo), TypeScript 7 (root and demo), async-storage 3, changelog-github, and plugin-react 6 without vite 8.
- **Verification:** every merge was checked first: the branch was up to date and all 7 required checks passed on its exact head commit. CI and Release are green on main.
- **Open:**
  - A GitHub App token for the release PR. PRs opened by GITHUB_TOKEN don't trigger CI.
  - The `@kopees` npm scope, and `NPM_TOKEN` or trusted publishing. Don't merge #13 before both are done; merging it publishes.
  - Triage the Dependabot majors #19–#22.
  - Hono 5 has not been deployed to the Worker yet.
  - The `@kopees-org/maintainers` team that CODEOWNERS points at doesn't appear to exist.

### Iteration 13: First npm release, release bot, Node 22 and dependency triage
- **Status:** Completed. The production deploy is done.
- **Release pipeline:**
  - The GitHub App `kopees-release-bot` opens the Version Packages PR (#25), so CI runs on it.
  - npm trusted publishing (OIDC) with no tokens; packages accept only 2FA or OIDC publishes. The release job uses npm 11.5.1+ (#27).
  - `@kopees/core`, `@kopees/react-native` and `@kopees/mcp` **0.2.0** were published from CI with SLSA provenance. 0.1.0 was a one-time manual publish to claim the names.
  - Fixed: npm 11 silently dropped the `kopees-mcp` bin because its path started with `./` (#26).
- **Node:** Node 22+ is required (Node 20 reached end of life). CI tests Node 22 and 24, and the ruleset requires both (#28). The change is queued as 0.3.0 in the Version Packages PR.
- **Dependencies:**
  - Merged: `@hono/node-server` 2, with 8 security fixes (#20), and concurrently 10 (#21).
  - Studio moved to Vite 8 together with `@vitejs/plugin-react` 6 (#31).
  - Closed: vite-only bumps and `@types/node` 26 (#19, #22, #30).
  - Dependabot now skips `@types/node` majors.
- **Deploy:** the API (Hono 5, node-server 2) and Studio were deployed to production. Smoke tests: `/health` ✅, `GET /v1/flows/main_onboarding` 200 plus a conditional 304 ✅, `/mcp` without a key returns 401 ✅, security headers ✅, app.kopees.com 200 ✅.
- **Verification:**
  - `npm run build`, `npm run typecheck` and `npm test` (47/47) pass, as do all 7 required CI checks on every merge.
  - `npm run dev` checked locally: API, Studio and the `/v1` proxy.
- **Next:** the launch plan's Phase 1 (multi-tenant accounts, D1, per-workspace keys and the security baseline).

### Iteration 14: Multi-tenant storage, API keys and the live SDK check (launch plan, Phase 1 steps 1.1 and 1.2)

**1.1 SQL storage (#33).** Migrations in `apps/api/migrations` run on both D1 and `node:sqlite`. `SqlFlowRepository` is scoped to one workspace and keeps immutable flow versions and an audit log. `DATABASE_PATH` persists self-hosted data. `FlowRepository` is now async. Republishing a variant keeps its position, which fixes silent A/B re-bucketing.

**1.2 API keys and workspace routing.**
- `apps/api/src/keys.ts` and `db/sqlKeyStore.ts`: secret and publishable keys. Each has ~190 random bits, is stored as a SHA-256 hash and is looked up by a 16-character prefix. Create and revoke are written to `audit_log`.
- `apps/api/src/tenancy.ts`: `CallerResolver` maps a key to a workspace and caches verified keys for 30 s. `WorkspaceRouter` creates each workspace's repository, live draft and health monitor on first use.
- `app.ts`: a single auth middleware. Publishable keys get 403 on private routes, and unknown or revoked `kp_` keys get 401. Keyless requests and `STUDIO_API_KEY` both use `default`. New routes `/v1/keys` (GET, POST, DELETE) and a 2 MB body limit. Publishing still always needs a secret key.

**Live "is my app connected?" check** (user request).
- `apps/api/src/sdkHealth.ts` and migration `0002_sdk_installs.sql`: SDK flow fetches and event batches leave PII-free heartbeats. Each install gets four checks: reached, flow delivered (404 and 426 explained), analytics, SDK version. Writes are throttled to one per 10 s unless something changes. Updates are pushed as `sdk_heartbeat` SSE events and served at `GET /v1/studio/sdk-status`.
- The Worker forwards fast-path heartbeats to the Durable Object over RPC.
- SDKs before 0.4 are detected by request shape, so existing APKs show up too.
- Studio **Connect app** page (`ConnectPage.tsx`): install, key and snippet steps, plus live install cards.
- SDK: `publishableKey`, `appVersion` and `debug`; fallback warnings in dev builds that say why; `loadFlow().diagnostics`; `verifyKopeesSetup()`. `SDK_VERSION` is synced from package.json by `scripts/sync-sdk-version.mjs` in `version-packages`.
- MCP `set_studio_view` accepts `page: 'connect'`.

**Self-review.**
- A flaky key-list order was fixed: lists now sort by insertion order (`rowid`), not by creation time plus a random id.
- The SDK version check passes whenever the SDK identifies itself, not by comparing version numbers.
- `verifyKopeesSetup` takes `apiUrl`, matching `<OnboardingFlow>`.
- The cross-package end-to-end test moved to `apps/api/test/` so the API's `rootDir` stays clean.
- No schema change, so parity is untouched. The SDK still never blocks: logging can't throw, and `verify` never throws. No native dependencies.

**Verification.**
- `npm run build` ✅, `npm run typecheck` ✅ (Node and Worker), `npm test` 97/97 ✅.
- Expo demo `tsc` ✅; `expo export` iOS bundle ✅ (724 modules).
- Built server with SQLite and `REQUIRE_AUTH=1`:
  - creating a publishable key works, and the raw key isn't on disk;
  - the key routes requests and survives a restart;
  - forged keys get 401, and the publishable key on a private route gets 403;
  - both SDK generations appear in `sdk-status`, with 2 SSE heartbeats.
- `wrangler dev`: the KV fast-path fetch reached the Durable Object over RPC, showed as a healthy install and streamed over SSE. `/v1/keys` answers 501 on the Worker until D1 (step 1.7).

### Iteration 15: Deploy of 1.2, then one Durable Object per workspace (Phase 1 step 1.3)

**Deploy.** API version `7739c8ad…` and Studio version `44ec9198…`. Smoke tests:
- health OK; flow 200 with `X-Flow-Variant`; `/mcp` without a key 401; forged `kp_pub_` key 401; `/v1/keys` 501 (no D1 yet); Studio 200.
- An SDK-shaped fetch showed as a healthy, live install in `/v1/studio/sdk-status`, through the KV fast path and Durable Object RPC.
- Note: right after the deploy, the old Durable Object instance served the previous code for about a minute, until it restarted.

**1.3, per-workspace Durable Objects** (`apps/api/worker/index.ts`):
- The edge resolves `kp_` keys to a workspace through D1, using `CallerResolver` and `SqlKeyStore` with a 30 s cache per isolate. Unknown or revoked keys get 401 at the edge.
- Requests are forwarded to `HUB.idFromName('ws:<id>')`. `default` keeps its object (`default`) and data. The edge overwrites `X-Kopees-Workspace-Id`, so clients can't choose a workspace.
- Each object binds to its workspace on first use and stores it. It re-verifies keys against D1. A key from another workspace gets 404 (`UnknownWorkspaceError` in the router middleware). New workspaces start without the demo flow.
- KV keys are `ws:<id>:placement:<name>`, and `default` keeps `placement:<name>`, so live apps are unaffected. Heartbeat RPC takes the workspace id.
- Everything stays off until the `DB` binding exists. `wrangler.toml` has a commented D1 block for self-hosters. Production turns it on in step 1.7.

**Verification.**
- `npm test` 98/98, including a new test that an instance serving one workspace returns 404 for any other. Typecheck and build ✅.
- `wrangler dev` with local D1:
  - migrations 0001 and 0002 applied, and two workspaces were seeded with hashed keys;
  - A published and read its flow, from the object first and then from KV;
  - keyless, legacy-key and B-key reads of A's flow got 404, and B's placement list was empty;
  - a forged workspace header got 404 or 401, and A's publishable key on a private route got 403;
  - `/v1/keys` read D1 inside the object; per-workspace SDK status worked, and default's status was empty;
  - a new key worked, then got 401 after it was revoked.
  - KV contained only `ws:ws_testA:placement:a_flow`.

### Iteration 16: Release 0.4.0 and sign-in with GitHub and Google (Phase 1 step 1.4)

**Release.** Merged version PR #35. `@kopees/react-native` 0.4.0 (publishable key, debug, `verifyKopeesSetup`) and `@kopees/mcp` 0.4.0 were published from CI with SLSA provenance. The version PR also updated `version.ts` through `scripts/sync-sdk-version.mjs`, as designed.

**1.4, sign-in** (`apps/api/src/auth.ts`, `db/sqlAuthStore.ts`):
- **Routes:** `/v1/auth/providers`, `/:provider/start`, `/:provider/callback`, `/me` and `/logout`.
- **Providers:** the GitHub OAuth app flow (primary verified email from `/user/emails`), and Google with PKCE (userinfo, `email_verified`).
- **State and redirects:** the state is checked against a 10-minute HttpOnly cookie, and `?return=` accepts only paths, so there are no open redirects.
- **Users:** verified emails only, and one email is one user across providers. The first sign-in creates the user, their workspace and an owner membership in one transaction, retrying once if two sign-ins race.
- **Sessions:** 256-bit tokens in `__Host-kopees_session` (HttpOnly, Secure, `SameSite=Lax`, 30 days); only the SHA-256 hash is stored, and expired sessions are pruned.
- **Session callers:** a session acts like a secret key in one of the user's workspaces (`X-Kopees-Workspace`, or their first; 403 if they're not a member). Writes require Studio's `Origin`. CORS echoes `STUDIO_URL` with credentials, and `*` stays for everyone else.
- **Worker:** the edge resolves sessions through D1, and the workspace's object re-checks them. Sign-in settings come from vars and secrets, and need the D1 binding.
- **Dev:** the API's `npm run dev` loads the gitignored `.env.local`. The Vite proxy now keeps the Host header, so redirect URIs and cookies use `localhost:5173`.

**Verification.**
- `npm test` 116/116, including 18 sign-in tests with mocked GitHub and Google on SQL and in memory:
  - sign-in and personal workspace; session acting on its own workspace; CSRF guard; two users kept apart; linking accounts by the same email;
  - the PKCE challenge matches the verifier; forged state, unverified email and open redirects are rejected; sign-out; an unconfigured provider gets 404.
- Typecheck ✅.
- Through the dev proxy: `start` redirects to GitHub with `redirect_uri=http://localhost:5173/v1/auth/github/callback`.

### Iteration 17: Studio sign-in, workspace switcher and API keys (Phase 1 step 1.5)

**Studio**
- `AuthGate.tsx` (wraps `<App>` in `main.tsx`):
  - no sign-in on the server: workspace-key mode, exactly as before;
  - signed in: session mode, reopening the last workspace if the user still belongs to it;
  - otherwise `SignInScreen.tsx`, which shows the configured providers, readable `auth_error` messages, and "Use a workspace key instead" (remembered in the browser).
- `apiConfig.ts` session mode: `credentials: 'include'` plus `X-Kopees-Workspace`, and never an API key. A 401 sends the user back to sign-in. The SSE URL uses `?workspace=` with `withCredentials`.
- `AccountMenu.tsx` in the top bar: avatar or initials, workspace switcher (`menuitemradio`; switching reloads for a clean draft), API keys, sign-out. In key mode it offers API keys and changing the key.
- `KeysDialog.tsx`: create publishable or secret keys (shown once, with copy), list by prefix with last-used date, revoke with an inline confirmation; 501 explained. Styles in `auth.css`, with no `transition: all` and reduced motion respected.

**API:** a session's workspace can also be chosen with `?workspace=` on GET, because EventSource can't send headers. This applies on Node and at the Worker edge.

**Verification**
- `npm test`: Studio 26 tests, including sign-in screen, workspace choice, account menu, keys table and session-mode headers. Build and typecheck ✅.
- Your GitHub local OAuth app: credentials checked against GitHub's token endpoint (`bad_verification_code` for a dummy code, meaning the ID and secret are valid). Through the dev servers: providers `["github"]`, `/me` 401, and `start` → GitHub login with `redirect_uri=http://localhost:5173/v1/auth/github/callback`.

### Iteration 18: Security baseline (Phase 1 step 1.6)

**What changed**
- `apps/api/src/rateLimit.ts`: a fixed-window `MemoryRateLimiter` (capped at 20k keys) and a `rateLimit` middleware that answers `429` with `Retry-After`. Per-minute rules:
  - sign-in start and callback: 30 per IP;
  - `POST /v1/events`: 300 per IP;
  - key create and revoke: 20 per caller;
  - publish: 30 per caller;
  - other writes (`/v1/workspace`, `/mcp`, `/v1/mcp/execute`): 600 per caller.

  Flow delivery isn't limited. On Cloudflare the counters live in each workspace's Durable Object.
- `POST /v1/events` has a 256 KB body limit; other routes keep 2 MB.
- Node: `TRUST_PROXY=1` takes the client IP from `X-Forwarded-For`; otherwise the socket address is used.
- Studio: `src/securityHeaders.ts` and a Vite plugin write `dist/_headers`. It contains:
  - a CSP with `script-src 'self'` that allows the `VITE_API_URL` origin;
  - HSTS, `frame-ancestors 'none'`/`X-Frame-Options: DENY`, `nosniff`, Referrer-Policy, Permissions-Policy and COOP;
  - immutable caching for `/assets/*`.
- Docs: a "Security defaults" section in SELF_HOSTING, `TRUST_PROXY` in the configuration reference and `.env.example`.

**Self-review**
- There are two Hono copies (5.x in apps/api, 4.x under `@hono/node-server`), so `getConnInfo` needs a type cast in `server.ts`. Behavior is the same.
- The built `index.html` has one external module script and no inline script. The bundle has no `eval` or `new Function`, so a strict CSP is safe.
- Already in place from earlier steps: CORS locked to `STUDIO_URL` and audit entries for publish, keys, workspaces and sign-in.

**Verification**
- `npm run build` ✅, `npm run typecheck` ✅, `npm test`: 132 passed. This includes new rate-limit tests (per IP, per caller, window reset, 413 on large batches) and CSP tests.
- `wrangler dev` on the built Studio serves the CSP, HSTS and X-Frame-Options on `/` and `immutable` on `/assets/*`.

### Iteration 19: Production on D1 (Phase 1 step 1.7)

**What changed**
- Created the D1 database `kopees` (APAC) and applied `0001_init` and `0002_sdk_installs` remotely. Renamed the `default` workspace "Kopees Demo".
- `apps/api/wrangler.kopees.toml`: the `DB` binding, plus `[vars]` STUDIO_URL, AUTH_BASE_URL and GOOGLE_CLIENT_ID (public). The OAuth secrets are Worker secrets, set by the maintainer.
- Deployed the API (version fbe90f59) and Studio (version ef634bf8), which shipped steps 1.3–1.6 to production.
- `docs/DEPLOY_CLOUDFLARE.md`: an "Accounts database (D1)" section.

**Verification (production)**
- `/health` ok; `GET /v1/flows/main_onboarding` 200 with the same ETag `W/"main_onboarding-control-v6"` as before.
- `/mcp` without a key 401, an unknown `kp_sec_` key 401, `STUDIO_API_KEY` on `/v1/keys` (reads D1) and `/v1/workspace` 200.
- app.kopees.com serves the CSP and HSTS.
- `/v1/auth/*` is 404 until an OAuth secret is set (by design); Studio falls back to key mode.

### Iteration 20: Studio editor spec and self-hosted fonts (Phase 2 step 2.1)

**What changed**
- `DESIGN.md` gains a "Studio editor (product UI)" part:
  - layout: a fixed top bar with tools, left panel (Screens, Layers, Assets), canvas of phone artboards, right properties panel;
  - density tokens, selection and focus rules, Figma-compatible shortcuts, motion and performance rules.

  Research note: Figma UI3's floating bottom toolbar drew largely negative forum feedback (it covers the canvas), so the tools stay in the top bar.
- `apps/studio/src/shell/tokens.css`: chrome sizes, 32px rows, 28px controls, 11–13px type, motion durations (0 under reduced motion).
- Fonts are self-hosted with `@fontsource-variable/inter` (opsz + wght) and `@fontsource-variable/mona-sans` (SIL OFL 1.1). The Google Fonts links are removed, and so are the Google domains in the CSP.

**Verification**
- Studio tests 29 passed (CSP test now asserts no Google Fonts).
- `tsc` ok, and the build emits woff2 per script. Browsers load only the Latin subsets via `unicode-range`.

### Iteration 21: Studio shell layout (Phase 2 step 2.2)

**What changed**
- `src/shell/StudioMenu.tsx`: the brand and the current page as a menu button (Editor, Templates, Connect app, MCP & agents, light/dark interface). It shows a green dot when an app or an MCP client is live, and has arrow-key navigation and Esc. It replaces the four page tabs and the theme button.
- Top bar: 48px; quiet file name and version; segmented controls labelled "Device" and "Canvas" that never wrap.
- `src/shell/shell.css`, loaded after `styles.css`, is a density layer from the 2.1 tokens covering:
  - the top bar and panel headers;
  - one-line screen rows with hover/focus actions, and 28px layer rows;
  - a compact canvas toolbar and flow-map HUD;
  - 28px Inspector controls with 11px labels.

  White pills remain only for Publish.
- `vite.config.ts`: `KOPEES_API_PROXY` points the dev proxy at another API port (useful when 8787 is taken), and `__dirname` is replaced by `import.meta.dirname`.
- `DESIGN.md`: the editor layout now matches what's built (Screens above Layers, like Figma's Pages above Layers).

**Self-review**
- The Studio is visually checked with headless Chromium: the editor at 1440 and 1280px, the menu open, Templates, the Canvas view, and light mode. No page errors.
- Known, pre-existing: switching views can mark the flow "Unsaved". Left for the edit/sync work.

**Verification**
- `npm run build` ✅, `npm run typecheck` ✅, `npm test`: 134 passed (2 new Studio menu tests).

### Iteration 22: First-run workspace setup and the API keys dialog (step 1.8)

User feedback after the first production sign-ins:
- the API keys dialog had no inner padding;
- there was no setup after sign-in.

**What changed**
- `migrations/0003_workspace_setup.sql`: `workspaces.setup_json` and `workspaces.onboarded_at`; the `default` (Kopees Demo) workspace counts as set up.
- API:
  - `PATCH /v1/auth/workspaces/:id` (session cookie, Studio Origin, owner or admin; validated name, app name, platforms and use case; audit `workspace.update`; rate limited);
  - `/v1/auth/me` returns `onboarded` per workspace;
  - CORS allows PATCH.
- Studio:
  - `WorkspaceSetup.tsx`, three skippable steps: workspace name, about your app, where to start. It opens Templates, the editor or Connect app;
  - AuthGate shows it to owners and admins of a workspace that isn't set up;
  - the keys dialog gets padding and a proper title.
- Docs: SELF_HOSTING sign-in section.

**Not done:** a data-region choice. Production has one D1 database (APAC); per-workspace regions would need a database per jurisdiction, so that's a later decision.

**Verification**
- `npm test`: 138 passed. New tests:
  - the setup API on SQL and in memory: guards, validation, isolation, CORS;
  - static renders of the setup screen.
- Headless Chromium walkthrough with mocked sign-in: all three steps, and the PATCH body is exactly what was entered. The keys dialog was checked after creating a key.

### Iteration 23: Regional data added to the launch plan

The user asked for regional data in the plan. It's added as **Phase 1b** (Deliverable 10, R.1–R.6), with the roadmap updated to match.

**Measured from Dhaka:**
- `GET /v1/flows`: about 50 ms, from the KV edge cache;
- `/v1/workspace` with a key: about 100 ms, via D1 and the Durable Object.

The latency cost of a single region falls on key lookups and Studio requests from far away, so the speed steps (edge key cache, D1 read replicas, Durable Object placement) come first, right after step 2.3. Data residency (per-jurisdiction D1 and Durable Objects) lands before launch hardening.

### Iteration 24: Official logos for platforms

User feedback: show official logos wherever the app names a platform, and make the "Built with" choice big and prominent. This is saved as a standing design rule in `DESIGN.md` ("Third-party logos").

**What changed**
- `BrandIcons.tsx`: Expo, React, Swift, Android, Flutter and Kotlin marks from Simple Icons (CC0-1.0; Expo in `currentColor`), plus a neutral Web globe.
- First-run setup: "Built with" is a 3-column grid of large logo cards. Each card has a check badge, an accent selected state, and "Supported", "Coming soon" or "Planned" under the name.
- Connect app: a "Works with" row (Expo, React Native, iOS · Swift soon).

**Verification:** build, typecheck and tests pass. Headless Chromium screenshots of the setup grid with two choices selected, and of the Connect header.

### Iteration 25: Keyboard shortcuts and the ⌘K command palette (Phase 2 step 2.3)

**What changed**
- `src/shell/shortcuts.ts`: `matchShortcut` (⌘ on macOS, Ctrl elsewhere; Shift+digit by physical key; zoom keys on any layout), `formatShortcut`, `isTypingTarget` and `filterCommands`.
- `src/shell/CommandPalette.tsx`: the ⌘K / ⌘/ palette.
  - Combobox and listbox semantics; arrow keys, Enter, Esc; focus returns to where it was.
  - It mounts fresh on each open, and Enter filters the live input so fast typing never runs a stale result.
  - It covers navigation, API keys, undo/redo, duplicate/delete, add element/screen, Device/Canvas views, preview, panels, zoom, preview colour mode, interface theme, and every screen.
  - Publishing is deliberately left out of it.
- Global shortcuts in `App.tsx`: ⌘D, ⌫/⌦, ⌘+/⌘−, ⇧1/⇧0, ⌘\ (hide panels), ⌘↵ (preview), Esc (select the screen). They're ignored while typing or when a dialog is open.
- A top-bar search button shows the platform's shortcut.

**Self-review fix:** the 2.2 hover actions on screen rows covered the right half of the row, so clicks there didn't select the screen. Only the buttons take clicks now.

**Verification**
- 9 new unit tests for the shortcut helpers.
- A headless Chromium run:
  - the palette opens, searches, runs "Canvas view", closes and reopens clean;
  - ⌘D duplicates a layer (3→4) and ⌘Z undoes it;
  - Esc then ⌘D duplicates the screen (7→8);
  - ⇧0 gives 100% and ⇧1 gives 64%;
  - ⌘\ hides the panels.

### Iteration 26: Latency measurement (Phase 1b step R.1)

**What changed**
- `src/serverTiming.ts`: a small `Server-Timing` builder and parser.
- The Worker edge adds it to every response:
  - `auth`: key or session lookup;
  - `kv`: edge flow cache;
  - `do`: the workspace's Durable Object;
  - `edge`: total, with the Cloudflare data centre.

  CORS exposes the header.
- The edge resolves the workspace once per request. A flow-cache miss used to look the key up twice; it now reuses the first result.
- `scripts/latency.mjs`:
  - reports first, p50 and p95 per check, with the median server time per stage;
  - optional `KOPEES_PUBLISHABLE_KEY` and `KOPEES_API_KEY` checks (never printed);
  - `--json` output.
- `.github/workflows/latency.yml`: manual workflow that runs the script from GitHub's runners and writes a job summary.
- `docs/DEPLOY_CLOUDFLARE.md`: a "Measure latency" section with the 2026-12-20 baseline from Dhaka.

**Verification**
- 3 new unit tests; build, typecheck and 148 tests pass.
- `wrangler dev`: headers present on flows, workspace and health; a bad publishable key still gets 401.
- The production baseline was measured before deploy.

### Iteration 27: Edge key cache and edge health (Phase 1b step R.2)

**What changed**
- `apps/api/src/kvKeyCache.ts`: `KvCachedKeyStore` wraps any `KeyStore` with Cloudflare KV.
  - Entries are `apikey:<lookup prefix>` → key id, workspace, kind, prefix and the SHA-256 hash (never the key), and expire after 24 h.
  - `verify` compares hashes in constant time on a hit. On a miss it asks the database and caches a positive answer in the background.
  - Every 5 minutes per key the database is asked again in the background: this keeps `last_used_at` current and drops keys revoked elsewhere.
  - `revokeKey` deletes the entry. If KV fails, the database answers.
  - `drain()` returns pending background work for `waitUntil`.
- Worker: the edge `CallerResolver` and the Durable Object's key store both use it, so a revoke in Studio purges KV. Background work is passed to `waitUntil`.
- Worker: `GET /health` is answered at the edge (with the data centre); `?deep=1`, or a deploy missing `STUDIO_API_KEY`, falls through to the Durable Object.
- `docs/DEPLOY_CLOUDFLARE.md`: the Dhaka and US baseline, and how edge key checks and revocation timing work.

**Self-review**
- The full key is never written to KV; only its hash, which D1 already stores.
- Revocation now takes up to about 90 s to reach every location (KV local cache 60 s plus the 30 s isolate cache). This is documented.
- Self-hosting on Node is unchanged: it doesn't use KV.

**Verification**
- 5 new unit tests (cache hit, forged key with the same prefix, background re-check and revoke elsewhere, revoke purge, KV failure).
- `wrangler dev` with a local D1:
  - edge `/health` reports the data centre, and `?deep=1` reaches the object;
  - a new publishable key gets 200 and appears in KV as `apikey:…`;
  - revoking it removes the entry, and the key gets 401 after the isolate cache expires.

### Iteration 28: D1 read replicas for edge reads (Phase 1b step R.3, code)

**What changed**
- Worker: `replicaReadsOf(env.DB)` sends each read statement through `withSession('first-unconstrained')`, which goes to the nearest D1 read replica. Writes through it throw. If the runtime has no `withSession`, it uses the database directly.
- `SessionResolver` takes an optional `primary` store. A miss on the replica is checked once on the primary before the caller is turned away: a missing session, or a requested workspace the replica doesn't list yet. A cache entry the primary answered is not checked again until it expires. A side effect: a workspace created moments ago no longer gets a 403 for up to 30 s from a stale isolate cache.
- `SqlKeyStore(db, reads = db)`: `verify` looks the key up on `reads`, then on `db` if it's missing there. `last_used_at` and all other writes go to `db`. A revoked row on the replica is final.
- The edge session resolver and edge key store use the replica. The Durable Objects stay on the primary.
- `docs/DEPLOY_CLOUDFLARE.md`: how replica reads work, the lag trade-off, and how to turn replication on or off (dashboard or REST API).

**Self-review**
- Read-your-writes: anything new (sign-in, workspace, key) falls back to the primary, so it works on the first request.
- Anything deleted moments ago (a signed-out session, a revoked key) can be accepted for as long as the replica lags, usually under a second. That's well inside the existing ~90 s KV revocation window, and it's documented.
- A bogus token costs one replica read plus one primary read, then the answer is cached. Before this change it cost one primary read.
- Self-hosting is unchanged: Node passes one database, so `reads === db`.
- Until replication is turned on, D1 sends every query to the primary, so it's safe to deploy first.

**Verification**
- `npm run build`, `npm run typecheck` (including the Worker tsconfig) and `npm test`: 161 tests pass. 8 are new in `apps/api/src/replicaReads.test.ts`, which uses an empty second SQLite database as the worst-case lagging replica.
- `wrangler deploy --dry-run` bundles.
- `wrangler dev` with a local D1:
  - a session cookie gets 200 on a Studio route, both with and without a workspace header;
  - a workspace the user doesn't belong to gets 403, and no cookie gets 401;
  - a brand-new publishable key is accepted at the edge, and a forged key gets 401.

### Iteration 29: D1 read replication on in production (Phase 1b step R.3, rollout)

- API deployed with #51 (version 2f007981). Smoke tests:
  - `/health` OK at DAC;
  - flow 200;
  - a bogus key and a bogus session get 401;
  - the workspace key gets 200.
- The maintainer turned on read replication for the prod `kopees` D1 in the dashboard. `wrangler d1 info` shows `read_replication.mode: auto`.
- Latency after the change (p50), no regression:
  - Dhaka (DAC): health 16 ms, flow 23 ms (kv 3).
  - US (DFW, GitHub runners): health 21 ms, flow 23 ms (kv 4).
- These checks don't read D1, so they can't show the replica gain. The gain is on Studio session lookups and first-time key checks outside APAC.

### Iteration 30: Studio loads on demand (Phase 2 step 2.4)

**What changed**
- `main.tsx`: the editor (`App`) is its own chunk. Its download starts at once, alongside the session check, so the sign-in screen paints without it and a signed-in user doesn't wait twice.
- `App.tsx`: the Templates and MCP pages use `React.lazy`. The MCP engine is imported only when a tool runs. `preloadLazyPages()` fetches all three in an idle callback after the editor paints.
- `shell/LazyBoundary.tsx`: Suspense plus an error boundary. If a chunk fails (offline, or a deploy replaced it), it shows "Reload Studio" instead of a blank page.
- `scripts/check-bundle-size.mjs` (`npm run size`): a 250 kB gzip budget for initial JS and for the editor; CI runs it after the build.
- `docs/STUDIO_SKILLS.md` §4 Load Speed Skill.
- R.4 decision recorded (folded into R.5; see the deliverables).

**Numbers (gzip)**
- Before: one 200.6 kB file.
- After: initial 81.2 kB, editor chunk 84.6 kB, MCP engine 18.5 kB, Templates 9.0 kB, MCP page 7.2 kB.

**Self-review**
- Not split: the add-screen and add-element modals. They export helpers the editor and Inspector use eagerly, so splitting them means moving code between files. That's for a later step.
- Virtualized lists deferred: no list is long enough (see the deliverables).
- The error state reuses `.primary-btn`, with `role="alert"` for the error and `role="status"` while loading.

**Verification**
- build, size, typecheck, test: 161 pass.
- Headless Chromium against `vite preview` (my own API on 8788 and preview on 5174):
  - the editor renders;
  - the lazy chunks load on idle;
  - the Templates and MCP pages open;
  - a 404 on the Templates chunk shows the reload message, with the top bar still working.

### Iteration 31: Studio styles split by component (Phase 2 step 2.5)

**What changed**
- `apps/studio/src/styles.css` (6,578 lines) is split along its existing section markers into 19 files in `apps/studio/src/styles/`:
  - `theme.css`: color tokens;
  - `base.css`, `workspace.css`, `inspector.css`, `phone.css`, `mcp-page.css`, `templates-page.css` and the rest, one per component.
- `styles/index.css` imports them in the original order, with a note to keep the cascade order. `main.tsx` imports `styles/index.css`.
- References updated: `auth.css`, `connectPage.css`, `shell/tokens.css`, `shell/shell.css`, `DESIGN.md`.

**Self-review**
- Rule order is unchanged, so the cascade is unchanged.
- The Templates and MCP page CSS still ships with the first load. Moving it into their lazy chunks would change cascade order, so that needs a selector audit first; left for later.

**Verification**
- The built CSS (`index-*.css`, `App-*.css`) is byte-identical before and after, with the same content hashes.
- build, size (81.2 / 165.8 kB), typecheck and test: 161 pass.

### Iteration 32: Lighthouse pass (Phase 2 step 2.6)

**Baseline**
- app.kopees.com sign-in, Lighthouse mobile: Performance 85, Accessibility 100, Best Practices 89.
- Findings:
  - the editor chunk (122 kB unused) downloaded on the sign-in screen;
  - no preconnect to the API;
  - 11px fine print;
  - Cloudflare's auto-injected Web Analytics beacon is blocked by Studio's CSP (a console error, and it collects nothing).

**What changed**
- `src/editorChunk.ts`: the editor download starts at once only in a browser that has opened the editor before (a `localStorage` hint). Otherwise AuthGate starts it the moment it finds a session or key mode. New visitors no longer download it on the sign-in screen, and signed-in users still don't wait for the session check and then the editor.
- `vite.config.ts`: when `VITE_API_URL` is cross-origin, the build adds `<link rel="preconnect" crossorigin="use-credentials">` for the API. Same-origin and self-hosted builds are unchanged.
- Accessibility:
  - The fine print (`.auth-fine`) is now 12px.
  - The phone's element label (`.zone-drag-handle`) uses #0070d9 (4.86:1; the accent gives 3:1).
  - The ⌘K button's and zoom button's accessible names include their visible text.
  - `.sel-chip` has a 24px minimum height.

**Results** (local production build, median of 3 runs where repeated)
- Sign-in, mobile: Performance 94 → 98, LCP 2.7 s → 2.1 s, unused JS 119 → 48 kB.
- Editor, mobile: Performance 91 → 92, Accessibility 93 → 96. The remaining hit-size findings come from squeezing the desktop editor into a 412px viewport.
- Editor, desktop: Performance 100, Accessibility 100.

**Verification**
- build, size (81.1 / 165.6 kB), typecheck and test: 163 pass, including 2 new tests for the editor hint.

### Iteration 33: Phase 2 closed; Phase 2b planned (Studio UX v2)

- Phase 2 signed off by the maintainer, who found it fast. Production numbers are recorded in Deliverable 9.
- The maintainer shared reference screenshots of a pro web-design editor. Their interaction patterns became Phase 2b (Deliverable 11, steps U.1–U.9):
  - workspace home;
  - top bar and app menu with mode shortcuts;
  - left Screens / Layers / Assets tabs;
  - right Agent / Style tabs;
  - floating canvas toolbar;
  - color picker v2;
  - publish and share popovers;
  - settings page.
- U.1–U.4 come before Phase 3, because the AI agent lives in the right panel's Agent tab. The screenshots stay outside the repo, and we copy no third-party branding.

### Iteration 34: Studio UX v2 spec signed off (Phase 2b step U.1)

- A clickable mockup covering editor, workspace home, settings, A/B tests and analytics was signed off by the maintainer on 2026-12-21. The mockup is private to the maintainer and not part of the repo.
- `DESIGN.md` gained a "Studio UX v2" section with these parts:
  - shell (top bar, Studio menu with ⌥1–5, resizable panels, floating view bar);
  - drag-to-move on the phone, covering pointer capture, `translate3d` per frame, a 160ms settle, centre snapping with guides, arrow-key nudge and one undo per drag;
  - the A/B tests page;
  - the Analytics page, with a chart-type list, breakdowns, annotations, tooltips and a funnel;
  - popovers and pages.
- The section reconciles two earlier rules. Publish is now the one blue fill, and the floating bar holds view controls only, while insert tools stay in the top bar.
- Scope decision: Kopees is onboarding only. There are no paywall features, and no paywall wording appears in copy, metrics, samples or templates.
- Deliverable 11 changes: U.1 ticked, U.2 and U.6 detailed, and U.10 (A/B tests page) and U.11 (Analytics page) added.
- Verification: docs only, so there is no build impact.

### Iteration 35: Onboarding only: "Finish" replaces "Paywall Handoff"

- The maintainer decided Kopees is strictly onboarding: no paywall features and no paywall copy.
- The end of a flow is now **Finish** everywhere:
  - the canvas terminal node;
  - the "Finish flow" button action and the "Finish" next-target option;
  - the publish issue label ("No Path to Finish");
  - the core validation messages;
  - the MCP descriptions and simulation summary;
  - the preview completion text.
- The legacy `paywall_handoff` (trial timeline) block stays in the schema, the SDK renderer, Studio's preview and the Inspector, so published flows keep working and stay editable. The Inspector marks it as legacy. It is no longer in Studio's Add Element or Add Screen menus or in the MCP catalogs. MCP enums still accept it, so this is not a breaking change.
- Content changes:
  - `DEMO_FLOW` ends on a "Plan Ready" feature list.
  - The MCP starter flows (SaaS, Wellness, Creator) end on an "All Set" screen.
  - The four app templates end on a plan-ready screen.
  - The "paywall" use case is gone from workspace setup (Studio and API).
  - The SDK snippets use `onFinished` instead of `presentPaywall`.
  - The ROADMAP non-goal was rewritten.
- New tests: the catalogs and Add menus don't offer the block, and the starter flows, demo flow and app templates are valid with no paywall or trial copy.
- Verification: build, typecheck and 172 tests pass. Bundle size: initial 81.0 kB, editor 165.5 kB gzip.

### Iteration 36: Top bar v2, Studio menu shortcuts, floating view bar (Phase 2b step U.2)

- **Top bar:** a three-column grid:
  - left: the Studio menu, then the insert tools (Add screen, Add element, Add text). Add text inserts a heading in one undo step.
  - centre: the flow name, the placement pill and the version (with "Unsaved").
  - right: search, the account, undo and redo, an issue count (only when publishing is blocked), Preview (toggle) and Publish.
- **Publish** is the one blue fill, `#0074e0`. The brand `#0099ff` gives white text only 3.0:1 contrast; `#0074e0` gives 4.6:1.
- **Studio menu:** mode shortcuts with fixed numbers, Editor ⌥1 and Connect app ⌥4. ⌥2, ⌥3 and ⌥5 are reserved for A/B tests, Analytics and Settings. A Quick actions (⌘K) entry was added. The shortcuts work on every page but not while typing, match the physical key (on macOS ⌥1 types "¡") and appear in the command palette.
- **`CanvasViewBar`:** a floating bar at the bottom of the canvas with Device/Canvas, light/dark preview and zoom (Device view). The canvas toolbar keeps only platform, device and Restart. The Edit/Preview segment became the Preview button.
- Removed the CSS for the old top-bar segments, file meta, inline Add Element button and light/dark toolbar.
- **Verification:**
  - build, typecheck and Studio tests pass (50), including the new view bar and shortcut tests;
  - Playwright against local dev: ⌥4 opens Connect, ⌥1 returns to the Editor, Add text adds one layer and ⌘Z removes it, and Preview toggles `aria-pressed`;
  - screenshots checked in Device view, Canvas view and with the menu open.

### Iteration 37: Left panel tabs, search, Assets, resizable panels (Phase 2b step U.3)

- **Left panel:** Screens, Layers and Assets tabs (`role="tablist"`, arrow keys, last tab remembered) and one search field that filters the open tab, matching every word. Double-clicking a screen opens its layers. Layers keeps the Header, Page content and Footer regions.
- **Assets** (`shell/AssetsPanel.tsx`, `shell/flowAssets.ts`): the media used in the flow, found by walking each block and screen background and deduped per screen. Clicking one selects the screen and the block that uses it. The theme colors for the previewed mode are listed too; clicking one copies its hex, with a toast and a fallback message.
- **Resizable side panels** (`shell/PanelResizer.tsx`, `shell/panelLayout.ts`): drag the inner edge. Width updates go to the CSS variable once per frame without React re-renders and are committed on release. Arrow keys resize by 8px (Shift 32px), and Home or a double-click resets. Limits: left 200–420px, right 260–460px. Widths are kept in localStorage, and storage failures are ignored.
- Removed the old Screens-over-Layers split CSS.
- **Verification:**
  - build, typecheck and Studio tests pass (57), including width clamping and storage, search matching and asset collection;
  - Playwright on local dev: the "quiz" search shows 2 screens, double-click opens Layers, and a left drag of +80px gives 328px (`aria-valuenow` agrees);
  - Shift+← on the right handle gives 320px, both widths and the tab survive a reload, and a double-click resets to 248px.

### Iteration 38: Collapsible Style sections (Phase 2b step U.4)

- The Inspector's "Design" tab is now "Style" (the internal id stays `design`).
- `shell/FigSection.tsx` is a collapsible section: a caret button with `aria-expanded`/`aria-controls`, header actions shown while open, and collapsed state kept in localStorage with storage errors ignored. An optional `empty` state shows only the title and a labelled "+".
- All 17 Inspector sections across Style, Prototype, Theme and Code were converted mechanically (same titles, actions and bodies). The diff is limited to section wrappers, without reformatting the rest of the file.
- Element Animation on the Style tab is a "+" until the element has an entrance or loop animation. It resets per selection.
- The Agent tab is deferred to Phase 3. It would be hidden without an AI key anyway, so a placeholder would show nothing.
- **Verification:**
  - build, typecheck and tests pass, including new FigSection tests;
  - Playwright: the tabs read Style/Prototype/Theme/Code, collapsing Position & Alignment survives a reload, and "Add element animation" reveals the presets;
  - screenshots checked.

### Iteration 39: The launch plan moves into the repo

- New `docs/LAUNCH_PLAN.md`, the single source of truth for the plan:
  - how we work;
  - a status table per phase;
  - open items waiting on the maintainer;
  - a decisions log;
  - every phase with its steps and PR numbers;
  - the detailed Phase 3 plan (3.1–3.5).

  It replaces a plan file kept outside the repo.
- Fixed stale items: Phase 5 no longer mentions a paywall handoff (onboarding only); ROADMAP ticks what has shipped (Changesets releases, `npm run dev`, self-hosting guide, contract tests, edge key cache and read replicas, Kopees Cloud basics) and adds the AI agent and email invites.
- `docs/DELIVERABLES_AND_ACCEPTANCE.md` points to the plan, puts Deliverables 10 and 11 in order, ticks 2.6 (all its parts were done) and adds Deliverable 12 (Phase 3).
- `CLAUDE.md` lists `docs/LAUNCH_PLAN.md` first among the docs.
- Docs only, so nothing to build.

### Iteration 40: Studio AI agent API (Phase 3, step 3.1)

- New `apps/api/src/agent/`:
  - **tools:** the Kopees MCP tools as Claude tools, minus `publish_flow_ota`, `undo_last_change` and `redo_last_change`;
  - **turn loop:** streaming, on the official `@anthropic-ai/sdk`; tools run in order through `executeMcpTool` on the workspace's live draft, so Studio sees each edit over SSE;
  - **limits:** 40 tool calls, 20 model calls and 180 s per turn; refused or truncated responses never run tools;
  - **model:** `claude-opus-5-5` at `medium` effort with server-side refusal fallbacks, overridable by `AGENT_MODEL` and `AGENT_EFFORT`;
  - **caching:** a frozen system prompt and sorted tools, plain-text history, and per-turn Studio context in the user message.
- `LiveWorkspaceService.beginCheckpoint()` and `endCheckpoint()`: all edits in one agent turn are a single undo step.
- Daily quota: `migrations/0004_agent_usage.sql` and `SqlAgentUsageStore` (D1 in production, SQLite when self-hosting), in memory without a database. Default 50 replies per workspace per UTC day (`AGENT_DAILY_LIMIT`). A turn that never reached the model is given back.
- Routes: `GET /v1/agent/status`, `POST /v1/agent/chat` (SSE). `409` while busy, `429` at the limit, `503` without `ANTHROPIC_API_KEY`. New rate rule: 10 agent messages a minute per caller.
- Docs: `.env.example`, the SELF_HOSTING configuration table, DEPLOY_CLOUDFLARE (the secret), and the 3.1 notes in `docs/LAUNCH_PLAN.md`.
- Self-review:
  - the agent can't publish: invariant 6;
  - no key leaks into events or logs: API errors map to fixed messages, and a test checks this;
  - a fresh clone still runs with zero config: the agent is simply off.
- Verification:
  - `npm run build` and `npm run typecheck` pass;
  - `npm test`: 210 tests in 31 files pass, 23 of them new in `agent.test.ts`;
  - `wrangler deploy --dry-run` bundles the Worker at 453 KiB gzip.

### Iteration 41: Studio Agent tab (Phase 3, step 3.2)

- New `apps/studio/src/agent/`:
  - `agentClient.ts`: the status call, and the chat stream read with `fetch` (SSE frames can split across chunks);
  - `AgentPanel.tsx`: the tab, with the quota line, "New chat", suggestions, tool steps, the streamed answer, Stop, "Undo all", and "Publish…" with an inline confirmation.
- `Inspector.tsx` takes an optional `agentTab` and puts Agent first. `App.tsx` shows it only when `GET /v1/agent/status` reports the agent is on.
- How edits behave:
  - Studio pushes its latest canvas edits to the server draft before each reply.
  - A reply's edits become one Studio undo step.
  - "Undo all" restores the draft from before the reply (itself undoable).
  - Agent edits no longer raise the MCP toast.
- The chat is kept per browser (localStorage, last 30 replies). Earlier replies go to the API as plain text.
- Accessibility:
  - one `role="status"` announcement per reply, instead of every streamed word;
  - a labelled textarea, and Enter sends;
  - steps carry hidden "running", "done" or "failed" text;
  - the spinner stops for reduced motion, and there is no `transition: all`.
- `DESIGN.md`: the right panel and Agent tab spec now describe what shipped.
- Verification:
  - `npm run build` and `npm run typecheck` pass;
  - `npm test`: 220 tests in 32 files pass, 10 of them new in `agentPanel.test.tsx`;
  - Studio size: editor 172.7 kB gzip (+3.2 kB), initial 81.1 kB, budget 250 kB.
- Playwright run against the local Studio with a mocked agent API and mocked draft writes:
  - the tabs are Agent, Style, Prototype, Theme and Code, and the quota reads "12 of 50 today";
  - Enter sends, and Stop shows while the reply runs;
  - the steps and answer stream in, and the quota updates to 13;
  - focus returns to the input;
  - "Publish…" asks for confirmation, "Undo all" works, and the chat survives a reload;
  - choosing Style leaves Agent.

### Iteration 42: Agent deployed (Phase 3, step 3.5, part 1)

- Applied D1 migration `0004_agent_usage.sql` to production. `wrangler d1 migrations list` showed only 0004 pending, and the `agent_usage` table exists.
- `npm run build` passes, and `npm test` passes all 220 tests.
- Deployed the API (version 69607e2d) and Studio (version 741693ea).
- Smoke test:
  - `/health` is ok;
  - `GET /v1/flows/main_onboarding` returns `200`;
  - `/v1/agent/status` with the workspace key returns `enabled: false` (no key yet), and `401` without the key;
  - the deployed App chunk contains the Agent tab.
- Waiting on the maintainer: `wrangler secret put ANTHROPIC_API_KEY`, then a real chat check.

### Iteration 43: Plan: analytics storage at scale (Phase 5b)

- The maintainer asked whether D1 is healthy for very large production data. The answer, recorded in the decisions log of `docs/LAUNCH_PLAN.md`:
  - D1 holds only control-plane data and stays.
  - The real gap is analytics events: a cap of 50,000 per workspace in Durable Object storage.
- Added Phase 5b (A.1–A.5) before Phase 6:
  - choose the store (an ADR);
  - Queues ingestion with an R2 archive;
  - an `AnalyticsStore` interface with SQLite and cloud adapters;
  - daily rollups and removing the cap;
  - a load test, retention and deletion.
- Phase 6's Queues bullet now points to 5b.
- Docs only.

### Iteration 44: Agent attachments, memory, and readable 400 errors (3.2b)

- The maintainer set the key and got "The AI service returned an error (400)". The handler had thrown away the API's message, so the cause couldn't be seen.
  - Studio now shows the API's own explanation for a `400`, such as "Your credit balance is too low". API error bodies never contain the key.
  - The status code, request id and message are logged for `wrangler tail`.
- **Attachments:**
  - Up to 4 images (PNG, JPEG, WebP, GIF, at most 5 MB each), PDFs (at most 10 MB) or text files (Markdown, CSV, JSON or plain text, at most 200 KB).
  - The API validates them (`agent/attachments.ts`) and sends them as image and document blocks before the text.
  - The chat route has its own 24 MB body limit; every other route keeps 2 MB.
  - Studio offers an Attach button, paste and drag-and-drop, and shows chips with thumbnails. Photos are scaled to a longest side of 1568 px.
  - The chat history keeps file names only.
- **Memory:**
  - Claude's memory tool (`memory_20250818`) through the SDK's `betaMemoryTool`, with our own handlers (`agent/memory.ts`).
  - Files live under `/memories`, one set per workspace, in D1 or SQLite (`migrations/0005_agent_memory.sql`).
  - Limits: 50 files, 20,000 characters each, 200,000 in total. Paths outside `/memories` are refused.
  - New routes `GET` and `DELETE /v1/agent/memory`. Studio's Memory view lists the notes, and each one, or all of them, can be forgotten.
  - The system prompt tells the agent to check its memory, keep notes short, and never save secrets or end-user data.
- **RAG:** not added. The decisions log explains why.
- Verification:
  - `npm run build` and `npm run typecheck` pass;
  - `npm test`: 235 tests pass;
  - Studio editor 174.7 kB gzip; the Worker bundle is 457 KiB gzip.
- Playwright run against mocked endpoints:
  - Memory lists the notes and Forget works;
  - two files attach as chips, and the request carries them with the right types;
  - the chips clear after sending, and the turn shows the attached names.

### Iteration 45: Agent attachments and memory deployed (3.5, part 2)

- Applied D1 migration `0005_agent_memory.sql` to production. It was the only migration pending, and the `agent_memory` table exists.
- `npm run build` passes, and `npm test` passes all 235 tests.
- Deployed the API (version a0aa6da5) and Studio (version 32cb7ac3).
- Smoke test:
  - `/health` is ok, and `GET /v1/flows/main_onboarding` returns `200`;
  - `/v1/agent/status` reports `enabled: true` with `claude-opus-5-5` and 0 of 50 used: the turn that failed earlier was given back;
  - `/v1/agent/memory` returns an empty list;
  - the App chunk contains the Attach and Memory controls.
- Waiting on: the maintainer trying a real chat. If it fails again, the error now names the reason.

### Iteration 46: Agent reliability and evals (Phase 3, step 3.3)

- **System prompt reliability rules and cached reference (`apps/api/src/agent/prompt.ts`):**
  - Tightened the static, cache-friendly system prompt with explicit rules to address blocks by `block.id` and screens by `screen.id` (never by index), patch existing blocks with `update_element` instead of recreating them, explicitly rewire `set_screen_transitions` when adding or reordering screens, run `validate_flow` before finishing any edit turn, keep onboarding-only scope (no paywalls, pricing, trials or `paywall_handoff`), and use safe media only.
  - Added the compact Kopees reference (screen templates, flow templates, theme presets, all 16 composable element types and key props, copy interpolation tokens, transition operators, color modes, and limits) directly in the cached prompt.
  - Included `previewColorMode` in the per-turn `<studio_context>` block.
- **Onboarding-only tool guards (`apps/api/src/agent/tools.ts`, `runTurn.ts`):**
  - Stripped legacy `paywall_handoff` from the JSON Schema enums sent to Claude on `add_screen` and `add_element`.
  - Added runtime guard `blockedAgentToolInput` blocking `paywall_handoff` creation via `add_screen`, `add_element`, or `import_flow_json`.
- **Compact tool results (`apps/api/src/agent/compact.ts`, `runTurn.ts`):**
  - Strips default layout, CTA style, and animation fields, drops redundant `revision` and empty `warnings`, summarizes created blocks on `add_screen`/`duplicate_screen`, omits full block echoes on `update_screen`, and lowers the single-result cap from 24,000 to 12,000 characters.
  - Enriches `validate_flow` with `validateFlowGraph` from `@kopees/core` so the agent (and Studio's step summary) immediately sees `publishReady: false` and structured `graphIssues` (`unreachable_screen`, `disconnected_screen`, `no_completion_path`, `dead_end_screen`, `missing_target`).
- **On-demand eval suite (`apps/api/src/agent.eval.ts`, `npm run eval:agent --workspace=@kopees/api`):**
  - 21 scripted requests across 6 categories (copy & elements, screens & graph integrity, conditional branching & copy interpolation, theme & motion, full flow creation, and guardrails) with deterministic checks (`FlowSchema`, `validateFlowGraph`, `block.id` preservation, `simulatePath`, `interpolateCopy`, onboarding-only and publish refusal, workspace memory, read-only Q&A).
  - Excluded from Vitest / CI (`*.eval.ts`, costs API credits). Supports `--dry-run`, `--filter=`, `--model=`, `--effort=`, and `--json`.
- **Self-review findings & fixes:**
  - Verified `add_screen`/`add_element` enum assertions also check positive entries (`'hero'`, `'heading'`) so an accidental `undefined` enum can't silently pass.
  - Updated `add-two-step-checkin-sequence` and `build-fresh-running-flow` simulations to read the first real option ID from the created quiz block rather than assuming a hardcoded ID.
  - Added CLI `--effort` validation against the allowed effort levels.
- **Verification:**
  - `npm run build` and `npm run typecheck` (including `worker/tsconfig.json`) pass.
  - `npm test`: **242 tests in 32 files pass** (41 in `agent.test.ts`, 7 new covering prompt rules, paywall schema/runtime guards, compact tool results, `validateFlowGraph` surfacing, and the eval suite harness).
  - `npm run eval:agent --workspace=@kopees/api -- --dry-run` (all 21 cases) and `--filter=guardrails` (4 cases) run cleanly.
  - Studio bundle: initial 81.1 kB gzip, editor 174.7 kB gzip (budget 250 kB); Worker dry-run bundle: 462 KiB gzip.
  - Live eval run against Claude pending local `ANTHROPIC_API_KEY` (`ANTHROPIC_API_KEY=... npm run eval:agent --workspace=@kopees/api`).

### Iteration 47: Agent live canvas sync fix, per-screen Accept/Decline/Revise, and Phase 3.4 docs

- **Root cause investigated from production dogfooding (`app.kopees.com`):**
  - The user's real chat completed 25 tool steps cleanly on `/v1/agent/chat`, yet none of the edits appeared on Studio's screens (before or after Publish).
  - Three bugs caused this: (1) `/v1/agent/chat` never streamed the updated `flow` in-band and `endTurn` never fetched `GET /v1/workspace`, relying 100% on the separate `EventSource('/v1/workspace/events')` connection; (2) Studio's `workspace_updated` listener scheduled uncancelled `setTimeout(..., 120)` resets of `suppressOutboundRef` while the agent was still running, letting Studio's 320 ms debounced `PUT /v1/workspace` overwrite newer agent edits mid-turn; (3) no monotonic revision check prevented stale SSE frames from reverting newer snapshots.
- **Sync fix (`apps/api/src/agent/runTurn.ts`, `apps/studio/src/agent/agentClient.ts`, `AgentPanel.tsx`, `App.tsx`):**
  - `/v1/agent/chat` now emits `{ type: 'flow', flow, revision, studioState }` after every mutating tool call and includes the final `flow` on `done` whenever `changed` is true.
  - Studio applies those `flow` events live, pauses outbound `PUT /v1/workspace` while an agent turn is in flight (`agentTurnActiveRef`), clears overlapping suppression timers (`suppressTimerRef`), ignores older revisions (`lastRemoteRevisionRef`), and falls back to `GET /v1/workspace` in `endTurn` if `done.flow` is absent.
- **Per-screen review & multi-screen follow-up (`apps/studio/src/agent/screenDiff.ts`, `AgentPanel.tsx`, `shell.css`):**
  - After any turn that modifies screens, the Agent tab shows a **Changed screens** checklist with **Accept all** / **Decline all** and per-screen actions: click a screen name to preview it immediately, **Accept** (keep), **Decline** (reverts only that screen while preserving all other screens and keeping transitions schema-valid; undoable via `⌘Z`), or select one or **multiple** screens (`Revise` / checkbox / `+ This screen`) to scope the next prompt via `Changes for:` chips.
- **Self-review findings & fixes:**
  - Fixed a leftover CSS fragment at the bottom of `apps/studio/src/shell/shell.css`.
  - Updated `revertScreen` in `App.tsx` to refresh `flowRef.current` synchronously so rapid consecutive per-screen declines never read stale state.
  - Handled Stop/abort mid-turn in `AgentPanel.tsx` when `flow` events already arrived so `endTurn` still collapses the undo step and shows changed screens.
- **Docs (Phase 3, step 3.4):**
  - Updated `docs/SELF_HOSTING.md`, `docs/DEPLOY_CLOUDFLARE.md`, `docs/ARCHITECTURE.md` (agent data flow diagram and explanation), and `README.md` (AI-native editing + removed legacy "trial timelines" wording).
- **Verification:**
  - `npm run build`, `npm run typecheck` (including `worker/tsconfig.json`), and `npm test` (**247 tests in 32 files pass**).
  - Studio bundle: initial 81.1 kB gzip, editor 176.7 kB gzip (budget 250 kB); Worker dry-run bundle: 462.1 KiB gzip.

### Iteration 48: Agent reliability, live sync fix & per-screen review deployed (3.5, part 3)

- Built production API and Studio bundles (`VITE_API_URL=https://api.kopees.com`; initial 81.1 kB gzip, editor 176.8 kB gzip) with all **247 tests in 32 files passing**.
- Deployed API (`kopees-api`, version `21b8ba47`) and Studio (`kopees-studio`, version `f0de8195`) with maintainer approval.
- Smoke test:
  - `GET https://api.kopees.com/health` returns `200` (`ok: true`, `toolCount: 35`);
  - `GET https://api.kopees.com/v1/flows/main_onboarding?userId=smoke` returns `200`;
  - `GET https://api.kopees.com/v1/agent/status` returns `401` without key and `200` with key (`enabled: true`, `claude-opus-5-5`, 0 of 50 used);
  - `GET https://api.kopees.com/v1/agent/memory` returns `enabled: true`;
  - `https://app.kopees.com/` returns `200` and `App-BgtMonoX.js` contains the new per-screen review and in-band flow sync controls.
- Deferred **Mascots, workspace media hosting (R2) & motion graphics** to post-launch in `docs/LAUNCH_PLAN.md` per maintainer direction.
- Waiting on: maintainer smoke-testing a real chat on `app.kopees.com` to confirm live screen updates + per-screen Accept/Decline/Revise, then Phase 3 sign-off.

### Iteration 49: Color picker v2, saved color styles & Selection colors (Phase 2b, step U.5)

- **Color math & saved styles (`apps/studio/src/shell/colorMath.ts`):**
  - Lossless floating-point HSVA ↔ RGBA ↔ HEX (`#RGB`, `#RRGGBB`, `#RRGGBBAA`) conversion so adjusting alpha or opening the picker never drifts brand hex values.
  - Browser-persisted saved color styles (`kopees.colorStyles.v1`) with validation and delete support.
- **Color picker v2 (`apps/studio/src/shell/ColorPicker.tsx`, `shell.css`, `icons.tsx`):**
  - Anchored popover (`ColorPickerTrigger` & `FillPickerTrigger`) replacing all 19 native `<input type="color">` controls across `Inspector.tsx`.
  - Features: Solid / Linear / Radial tabs (with live gradient bar, stop selector, stop position, and angle controls), 2D saturation/brightness square (pointer capture + keyboard arrows), Hue and Alpha sliders, editable HEX and Alpha % inputs, screen Eyedropper (`window.EyeDropper` with `IconEyedropper`), clickable flow color swatches, and Saved color styles with inline **New color style** creation.
- **Selection colors (`apps/studio/src/shell/selectionColors.ts`, `Inspector.tsx`, `AssetsPanel.tsx`):**
  - Added collapsible **Selection colors** section on the Style tab showing every distinct effective color in the selected frame, block, or CTA, with one-click in-place replacement across all matching elements via Color Picker v2.
  - Surfaced saved color styles under **Saved styles** in the left **Assets** panel (click to copy hex, or delete).
- **Self-review findings & fixes:**
  - Caught HSV integer-rounding drift (`#FF5577` → `#FF5476`) in unit tests and switched `rgbToHsv` and `emitColor` to preserve floating-point HSV precision so all 24-bit hex colors round-trip bit-for-bit.
  - Removed now-unused `buildBackgroundFillCss` import from `Inspector.tsx`.
- **Verification:**
  - `npm run build` and `npm run typecheck` pass across all 5 workspaces (plus `worker/tsconfig.json`).
  - `npm test`: **255 tests in 33 files pass** (8 new tests in `apps/studio/src/shell/colorPicker.test.tsx`).
  - Studio bundle: initial `81.2 kB` gzip, editor `183.0 kB` gzip (budget `250 kB`).

### Iteration 50: Device frame headers & 60 fps drag-to-move with snapping guides (Phase 2b, step U.6)

- **Schema parity (`sdui-block-change` checklist):**
  - `packages/core/src/schema.ts`: exported `ELEMENT_OFFSET_X_LIMIT` (`480`) and `ELEMENT_OFFSET_Y_LIMIT` (`800`) and expanded `ElementLayoutSchema`, `ElementLayoutOverrideSchema`, `CtaStyleSchema`, and `CtaStyleOverrideSchema` `offsetX`/`offsetY` bounds (keeping `.default(0)` so older flows preserve their stacked layout).
  - `packages/react-native/src/OnboardingFlow.tsx`: elevated `zIndex: 2` for blocks with non-zero offsets alongside `translateX`/`translateY` parity with Studio.
  - `packages/mcp`: `update_element_layout` inherits expanded limits automatically; verified full-screen safe-area offsets + `resetPosition` in `packages/mcp/src/mcp.test.ts`.
  - Added patch changeset `.changeset/u6-expanded-element-offsets.md` for `@kopees/core` and `@kopees/react-native`.
- **Device frame headers (`apps/studio/src/shell/DeviceFrameHeader.tsx`, `App.tsx`, `FlowCanvas.tsx`):**
  - Added compact header bar above the phone frame in Device view (`▷ Screen name`, `Device · width`, quick `+` add-element button).
  - Upgraded Flow Map artboard headers in `FlowCanvas.tsx` with matching Play preview trigger, tabular device width chip, and quick `+` add-element action.
- **60 fps drag-to-move, snapping guides, live readout & accessible keyboard nudging (`apps/studio/src/shell/dragSnap.ts`, `PhonePreview.tsx`, `Inspector.tsx`, `App.tsx`, `shell.css`):**
  - Pointer capture directly on each element's semantic `<button class="zone-move-btn" aria-label="Move <Name> (arrow keys nudge)">` in Edit mode (`!interactive`), with 3px drag activation threshold so clicks select cleanly without pushing undo snapshots.
  - Zero React re-renders during drag: DOM rects measured once on `pointerdown`, updates written once per `requestAnimationFrame` as GPU-composited `translate3d(...) scale(1.03)` with soft lift shadow, `grabbing` cursor, `1.5px` accent outline, and a `160ms cubic-bezier(.2,.8,.2,1)` settle transition on drop (`transition: none` under `prefers-reduced-motion`).
  - Pure snapping & clamping (`computeDragPosition`): snaps element horizontal centre to screen vertical centre within `6px`, snaps element vertical centre to closest sibling horizontal centre line within `5px`, displays 1px `#ff5577` guide lines only while snapped, clamps strictly inside the phone safe area, and shows a live accent `x  y` readout below the dragged element.
  - `DragPositionBus` + `LiveOffsetFields` in `Inspector.tsx` keep Style panel X/Y inputs live during drag without re-rendering the editor.
  - Keyboard nudging: `1px` (`10px` with `Shift`), collapsing consecutive nudges on the same target (within 650ms idle) into one undo snapshot; one drag = one undo snapshot.
- **Self-review findings & fixes:**
  - Tightened body-block safe-area clamping in `PhonePreview.tsx` to measure the visible `.phone-body` viewport so dragged elements never clip under `.phone-topbar` or `.phone-footer`.
  - Cleared any in-flight `.is-settling` transition before measuring `zoneEl.getBoundingClientRect()` on drag start so rapid consecutive drags measure true un-scaled bounds.
  - Marked Edit-mode inner preview content `inert` + `pointer-events: none` so Tab order lands cleanly once per element on `.zone-move-btn`.
- **Verification:**
  - `npm run build`, `npm run typecheck` (including `worker/tsconfig.json`), and `examples/expo-demo` `npx tsc --noEmit` pass cleanly.
  - `npm test`: **265 tests in 34 files pass** (9 new tests in `apps/studio/src/shell/dragAndHeaders.test.tsx`, plus new offset parity tests in `@kopees/core` and `@kopees/mcp`).
  - Studio bundle: initial `81.2 kB` gzip, editor `186.5 kB` gzip (budget `250 kB`).

### Iteration 51: Publish and Share popovers (Phase 2b, step U.7)

- **Publish popover (`apps/studio/src/shell/PublishPopover.tsx`, `App.tsx`):**
  - The top-bar Publish button no longer publishes on one click. It opens a dialog (`aria-haspopup="dialog"`) showing the placement (green dot when live), the live version of the edited variant and its age, how many app installs fetched the placement in the last 24 h (from `/v1/studio/sdk-status`), an A/B note when other variants share the placement, and blocking issues as a button that opens the existing issue list.
  - The blue "Publish vN" inside is the confirmation (invariant 6); it is disabled while issues remain. "Copy flow URL" copies the public `GET /v1/flows/:placement` URL.
  - Focus moves into the dialog on open (the confirm, or the issues button when blocked); Esc and outside clicks close it, and Esc returns focus to the trigger.
  - `publishOta` now resolves `true`/`false` so the popover closes only on success; the placements list refreshes after each publish.
- **Share popover (`apps/studio/src/shell/SharePopover.tsx`):** members of the workspace with avatar or initials, name, email, role and "(you)"; in workspace-key mode (no sign-in) a one-line explanation. "Copy Studio link". Email invites are left out until the email provider is chosen.
- **API (`apps/api/src/auth.ts`, `db/sqlAuthStore.ts`):** `AuthStore.listMembers` (owners, then admins, then members; earliest first) and `GET /v1/auth/workspaces/:id/members` (session only, `no-store`, 404 for non-members, under the existing auth rate limit).
- **Self-review findings & fixes:**
  - The Playwright run caught that `GET /v1/studio/placements` returns variants with the whole `flow` nested, not a flat summary, so the popover said "Not published yet". Added `toPlacementSummaries` to normalize the real shape (tolerates malformed entries), plus a unit test against that shape.
  - Removed a "publish an earlier version again" rollback hint: Studio has no control for that yet.
  - No schema, SDK or MCP changes, so no parity items and no changeset (apps aren't published packages).
- **Verification:**
  - `npm run build` and `npm run typecheck` pass.
  - `npm test`: **278 tests in 35 files pass** (new: `apps/studio/src/shell/publishShare.test.tsx`, 11 tests; members route test in `apps/api/src/auth.test.ts` for both SQL and in-memory stores).
  - Studio bundle: initial `81.2 kB` gzip, editor `188.8 kB` gzip (budget `250 kB`).
  - Playwright against an isolated zero-config API (port 8797) and Studio (5183): opening Publish sends no publish request; Esc closes and refocuses; confirming "Publish v3" sends exactly one POST and the next opening reads "Publish v4"; Share shows the no-sign-in message and closes on an outside click; no page errors.

### Iteration 52: Deploy U.5–U.7; email provider decided

- Deployed API `5f002a37` and Studio `ce4e9781` from `main` (`5c674e0`) after `npm run build` and `npm test` (278 tests pass). No migrations.
- Smoke: `/health` ok, `/v1/flows/main_onboarding` 200, and the Studio bundle contains the Publish and Share popovers. Right after the deploy `/v1/auth/workspaces/:id/members` briefly answered 404 while a Durable Object still ran the old code; it answered 401 (expected without a session) within a minute.
- The maintainer chose Cloudflare Email Service for invites. Recorded in the decisions log, with the U.7b design and the Workers Paid requirement for sending to any address, in `docs/LAUNCH_PLAN.md`.

### Iteration 53: Email invites (Phase 2b, step U.7b)

- **API (`apps/api/src/invites.ts`, `auth.ts`, `db/sqlAuthStore.ts`, migration `0006_invites.sql`):**
  - Owners and admins create, list and revoke invites under `/v1/auth/workspaces/:id/invites`; `POST /v1/auth/invites/accept` joins the workspace. Writes are Origin-checked and rate-limited, and changes go to the audit log.
  - An invite works once, for 7 days, for the invited verified email only. Only the token's hash is stored. A new invite for an address replaces its pending one, and nobody can be invited as an owner.
- **Email (`apps/api/src/mailer.ts`):** a `Mailer` interface with a Cloudflare Email Service implementation. With no mailer, or when a send fails, the API returns the link. The production binding is commented out until the plan and sending domain are ready.
- **Studio (`shell/InvitePeople.tsx`, `InviteProblem.tsx`, `AuthGate.tsx`):** the Share popover has the form, "Copy invite link" and pending invites. An invite link asks for sign-in, joins, opens that workspace and removes the token from the address bar. A link that can't be accepted explains why.
- **Self-review findings & fixes:**
  - Open sign-up plus invite emails could be used for spam: added a cap of 50 invites a day per workspace, and names that read as links are left out of the email.
  - The provider's error message can contain the recipient's address, so only its error code is logged.
  - Accepting claims the invite and adds the member in one transaction, so a revoked or reused invite adds nobody.
  - The browser check showed a new invite as "expires in 6 days"; the days are now rounded.
  - No schema, SDK or MCP changes, so no parity items and no changeset.
- **Verification:**
  - `npm run build` and `npm run typecheck` pass, and `wrangler deploy --dry-run` bundles the Worker.
  - `npm test`: **298 tests in 35 files pass** (20 new, on both auth stores where they touch storage).
  - Studio bundle: initial `81.9 kB` gzip, editor `190.5 kB` gzip (budget `250 kB`).
  - Headless Chromium against an isolated API and Studio with three signed-in users: invite, copy the link, sign-in screen, wrong account, accept, already a member, revoke; no page errors. No real email was sent.

### Iteration 54: Deploy U.7b (invites by link)

- Merged #77 after all required checks passed, applied migration `0006_invites` to prod D1, then deployed API `1cd2906f` and Studio `29f28fe3` from `main` (`ad43537`).
- Smoke: `/health` ok, `/v1/flows/main_onboarding` 200, the invite routes answer 401 without a session, and the Studio bundle contains the invite form and sign-in copy. No invite was created in production.
- The email binding stays off until the account is on Workers Paid and kopees.com is onboarded for sending.

### Iteration 55: Workspace home (Phase 2b, step U.8)

- **Home (`apps/studio/src/HomePage.tsx`, `homeCards.ts`, `styles/home-page.css`):** Studio now opens on a grid of flow cards, one per published variant plus the draft, with All, Live and Unpublished filters, search, and links to Templates and Connect app. Other pages keep their `?page=` links.
- Opening another flow loads it into the workspace's one draft as a single undo step. If the draft has unpublished changes, the card asks first. "New flow" uses a placement no other flow has, so publishing it can't replace a live flow. Home never publishes.
- **MCP:** the Studio view-state tool accepts `page: "home"` (changeset: `@kopees/mcp` minor).
- **Self-review findings & fixes:**
  - The browser check caught a lost draft: a flow opened within 450 ms of Studio loading was never sent to the server, because that window ignores echoes of the server's own draft. Opening a flow, template or blank flow now always syncs.
  - If the flows can't be loaded, the page says so instead of claiming nothing is published.
  - Folders from the spec are left out: there's nowhere to store them yet.
- **Verification:**
  - `npm run build`, `npm run typecheck` and `npm test` pass: **305 tests in 36 files** (7 new).
  - Studio bundle: initial `81.9 kB` gzip, editor `190.7 kB` gzip (budget `250 kB`); Home loads on demand (3.5 kB).
  - Headless Chromium against an isolated API: cards, cancel, replace, undo, reload, new flow, filters; nothing published and no page errors.

### Iteration 56: Flow library (Phase 2b, step F.1)

- **API (`apps/api/src/flowLibrary.ts`):** a workspace holds up to 200 flows, each with its own draft and undo history. Routes under `/v1/studio/drafts` list, create, copy, rename, archive and open them. `/v1/workspace`, `/mcp`, `/v1/mcp/execute` and `/v1/agent/chat` take `?draft=<id>`; without it they use the current flow, so existing clients keep working.
- **Upgrade:** the existing draft becomes `main` under its old storage key, so a rollback still finds it. Published flows without a draft get one from their published version. No migration.
- **MCP:** `list_flows`, `create_flow`, `open_flow`, `archive_flow`, and an optional `draftId` on the other tools (39 tools). The Studio agent stays on the draft its turn started on.
- **Publishing keeps shares:** a republish no longer resets a variant's weight to 100, and a second flow on a live placement starts at 0 instead of taking users at once. Setting shares comes with F.2, so F.1 and F.2 should be deployed together.
- **Studio:** follows the current flow and sends each edit to the draft it belongs to.
- **Self-review findings & fixes:**
  - `load_flow_template` replaced the flow's placement and variant, so publishing could have overwritten another live flow. It now keeps them.
  - Undo history and revisions belong to one flow, so Studio starts over when another is opened. Otherwise undo would paste the old flow into the new draft.
  - Opening another flow during an agent turn is refused, because the turn's edits would land on the wrong canvas.
- **Known limit:** self-hosted drafts still live in memory (published flows are in SQLite), so an unpublished flow is lost on restart, as the single draft was.

### Iteration 57: Traffic shares for iOS and Android (Phase 2b, step F.2)

- **API:** `PUT /v1/studio/placements/:placement/traffic` replaces a placement's split: `shares`, plus an optional `ios` and `android` split. Shares are whole percentages that add up to 100, saved together. 100 for one flow makes it live and stops the others. It needs a secret key or a signed-in user, even in development.
- **Delivery:** `GET /v1/flows/:placement` picks the split by the platform the SDK already sends (older SDKs by user agent), so apps don't change. Unknown platforms use the shared split. The response has a `Vary` header, so shared caches keep platforms apart.
- **Core:** `platformWeights` on a variant (optional, older data still parses), `variantsForPlatform`, and up to 200 variants per placement (was 5).
- **MCP:** `set_flow_traffic` requires `confirm: true` (40 tools). The Studio agent can't use it.
- **Storage:** migration `0007_platform_weights.sql` adds two nullable columns. The Durable Object keeps the split with its placements, and refreshes the edge copy (up to about a minute).
- **Self-review findings & fixes:**
  - A flow live only on iOS would have counted as paused on Home and could have been archived. Both now look at every split.
  - Republishing keeps the platform shares too, in both storage backends.

### Iteration 58: Flow controls in Studio (Phase 2b, step F.3)

- **Home (`HomePage.tsx`, `HomeDialogs.tsx`, `homeCards.ts`, `traffic.ts`):** a card per flow with its share of users. Opening one opens its own draft, so nothing is replaced any more. New flow (name and placement), rename, duplicate, archive and restore.
- **Traffic:** "Make live" gives a flow 100% on both platforms. "Split users" edits whole percentages, shared or separate for iOS and Android, and can't be saved until they add up to 100. Both are dialogs that say they change live apps (invariant 6). With separate splits, platforms other than iOS and Android use the iOS one.
- **One flow per Studio:** each Studio streams its own draft (`?flow=` in the link), so two people can work on different flows. When an AI tool opens a flow, every Studio follows it (new `flow_opened` event).
- **Publish popover:** shows the flow's share of users, and says when nobody gets it yet.
- **Templates** still replace the open flow's content, but keep its placement and variant.
- **Self-review findings & fixes:**
  - Edits waiting for the 320 ms debounce are sent before another flow opens or Home loads, so none are lost or shown late.
  - A link to a flow that isn't in the workspace falls back to the current one.
  - Studio connects its sync only after the server's first snapshot, so a slow start can't write the starter flow over a real draft.

### Iteration 59: Results for each flow (Phase 2b, step F.4)

- **Lasting counts (`funnel.ts`):** each person is counted once per flow, step and platform when their event arrives. Before, funnels were worked out from raw events, so a stopped flow lost its results once a busy one filled the 50,000-event cap (or after 90 days in SQLite). The counts hold no user ids.
- **Storage:** a `funnel_counts` table in the Durable Object and in SQL (migration `0008_funnel_counts.sql`), both filled from the events already stored. Those older events don't say their platform, so they count only under Everyone.
- **API and MCP:** `GET /v1/studio/analytics/:placement?platform=ios|android`, and `platform` on `get_funnel_analytics`.
- **Studio Home:** started and completed on each card, and a Results dialog with people per screen and a platform switch.
- **Self-review findings & fixes:**
  - Only published flows and their screens are counted, so made-up names sent with a publishable key can't grow storage.
  - "Most people leave here" shows only for flows without branches or unpublished changes. Otherwise fewer people on a screen doesn't mean they left.
- **Limits:** someone who comes back after their events were pruned counts again. Republishing a flow adds to the same numbers. Date ranges come with U.11.

### Iteration 60: Settings page (Phase 2b, step U.9)

- **Settings (`SettingsPage.tsx`, ⌥5, `?page=settings&section=…`):** Account, General (workspace name, clearing what the agent remembers), Members, API keys, Usage (the agent's daily quota, app versions seen) and Danger zone (leave). The API keys dialog became the API keys section. A server without sign-in explains why there are no members.
- **Members API:** `PATCH` and `DELETE /v1/auth/workspaces/:id/members/:member`. Owners manage everyone, admins everyone but owners, and anyone can leave. Changes are in the audit log.
- **Self-review findings & fixes:**
  - A workspace always keeps an owner. The SQL write checks again, so two owners stepping down at once can't leave none.
  - Nobody can leave their only workspace, because Studio would have nothing to open.
  - An accepted invite link doesn't let a removed person back in.
- **Limits:** a removed person's requests can work for up to 30 seconds (the session cache), and a Studio they already have open keeps showing live edits until it reconnects. API keys they made keep working, and the dialog says so. Deleting a workspace and a workspace logo aren't built.
- **Deploy:** F.1 to F.4 went live on 2026-12-22. Published flows, drafts and earlier analytics carried over.

### Iteration 61: A/B tests page (Phase 2b, step U.10)

- **Tests (`apps/api/src/flowTests.ts`):** `GET` and `POST /v1/studio/tests`, `POST /v1/studio/tests/:id/end`. A test sets the split, remembers each flow's counts at the start, and counts from there. Ending it can make one flow live. Stored in D1 or SQLite (migration `0009_flow_tests.sql`) or in the Durable Object.
- **Studio (`TestsPage.tsx`, ⌥2):** setup, results and one-sentence verdict.
- **A fair verdict:** no winner before 1,600 people per flow (enough to see a 5-point difference 4 times out of 5). With more flows, a winner needs stronger evidence. A test with simulated equal flows checks that false winners stay rare.
- **Self-review findings & fixes:**
  - Changing the split by hand would silently spoil a running test, so the test ends and keeps its results. The Home dialogs say so. Changing the other platform's split doesn't end it.
  - The confirm dialog was inside the setup form, so its submit reached both. It moved outside.
  - The live flow is now the default control.
- **Limits:** someone who started a flow before the test and finishes during it counts as a finish, which matters only in the first hours. Checking a test again and again after 1,600 people raises the chance of a false winner a little. No chart over time, new-installs filter or notification goal yet. Agents have no tools for tests.

### Iteration 62: Analytics page (Phase 2b, step U.11)

- **Counts per day:** `funnel_daily` (migration `0010_funnel_daily.sql`, or the Durable Object) keeps how many people first reached each step on each day, by flow and platform. `GET /v1/studio/analytics/:placement/daily?from&to` returns them. Days come from the server's clock, because phones can be wrong. Days from before are worked out from stored events (up to 90 days back), without a platform.
- **Studio (`AnalyticsPage.tsx`, `LineChart.tsx`, ⌥3):** four charts, filters, breakdown, hover and arrow-key readings, a table. The chart is plain SVG, so no new dependency.
- **Self-review findings & fixes:**
  - The planned blue and violet looked the same to people with protanopia, so the series colors changed.
  - At phone width the chart was cut off on the right. The page's grid column can now shrink, on every page that uses it.
- **Limits:** the rate compares finishes and starts of the same days, so someone who starts at 23:59 and finishes after midnight counts on two days. Engagement and delivery charts need new counts, and come later (see U.11 follow-ups).

### Iteration 63: Campaigns, serving (step C.1)

- **Core:** `PlacementConfig.campaigns` (optional rules, in order) and `chooseVariant`: a person gets the first campaign that's for their platform, or else the placement's split. Each campaign shuffles people anew. Without campaigns, everyone gets the same flow as before.
- **API:** an A/B test is now a campaign on top of the split, and no longer replaces it. Several can run on a placement. `POST /v1/studio/tests/:id/pause` and `/resume`, `PUT /v1/studio/placements/:placement/campaign-order`. Running rules are stored with the placement (migration `0011_campaigns.sql`) and mirrored to KV, so the edge serves them.
- **Behavior changes:** ending a test without a winner returns people to the split. Changing the split by hand no longer ends a test. A flow in a running test can't be archived.
- **Upgrade:** tests started before this finish the way they worked, and can't be paused.
- **Limits:** a flow's results still mix its campaigns and the split, so this waits for C.2 before it's deployed. Studio still starts one test per placement, until C.3.

### Iteration 64: Results per campaign (step C.2)

- **Serving:** the flow response has `campaignId` (null when the placement's split chose), and the ETag includes it, so a phone notices when the same flow starts coming from another campaign.
- **SDK:** keeps `campaignId` with the cached flow and sends it with every event of that placement. No change for host apps.
- **API:** counts people per campaign, next to the counts per flow (`campaign_counts`, migration `0012_campaign_counts.sql`; a table in the Durable Object). A test's results come from its own counts, so two campaigns can share a flow. Ids that aren't an open campaign of the placement are ignored; a paused campaign still counts people who already have its flow.
- **Older SDKs:** the campaign is worked out the way the flow was chosen, and counts only when it gives the flow the person has. Right after someone reorders or edits campaigns, a person on an old SDK may be missed or counted in the new one.
- **Limits:** events that arrive after a campaign ends count for the flow, not the campaign.

### Iteration 65: Campaigns page (step C.3)

- **Studio:** A/B tests is now Campaigns (still ⌥2 and `?page=tests`). Campaigns are listed by placement, numbered in the order apps check them. A placement can have several, and a person can move, pause, resume and end them. Every change confirms first and says what apps will do.
- **When an earlier campaign takes the same people,** the form and the campaign say so.
- **Tests from before campaigns** can still only be ended.
- **Verified:** in a headless browser against the local API: two campaigns on one placement, reorder, pause, resume, end and make live, with the rules apps get checked after each; dark, light and phone width.
- **Limits:** audiences are everyone, iOS or Android. A campaign can't be edited after it starts.

### Iteration 66: People keep their flow (step C.4)

- **Serving:** the ETag an SDK sends for its cached flow says which flow, and which campaign, the person got before. They keep it while it still gets users there. So a split that goes from 50/50 to 25/75 moves nobody, in a campaign or in the placement's own split, and this works with SDKs already in apps. Nothing about people is stored.
- **They still move when** their flow gets no users, when an earlier campaign takes them, or when their campaign ends.
- **Campaign split:** `PUT /v1/studio/tests/:id/shares` and "Change split" in Studio, for the campaign's own flows.
- **MCP:** `list_campaigns`, `start_campaign`, `update_campaign`, `end_campaign` (44 tools). All but the list need `confirm: true`. The Studio AI agent can't use them.
- **Limits:** a person who reinstalls, or whose app clears its storage, is new. On SDKs that don't send `campaignId`, someone who kept their flow after a split change may be missed in the campaign's results.

### Iteration 67: SDK loading speed and reliability (Phase 4, part 1)

- **Within the limit, always:** `loadFlow` used to wait for storage with no time limit, then for the network, then for the flow to be saved. Now `timeoutMs` covers all of it. Slow storage gets half the time, and the request goes out without it; a saved copy that arrives later still replaces a failed request. Saving isn't waited for.
- **One request** when a placement is asked for twice at once (React StrictMode does this).
- **Images** of every screen that can come next load early, one step ahead, at the exact address the renderer uses.
- **Host callbacks:** a permission callback that throws counts as denied, and a second tap while the dialog is up doesn't skip a screen. Errors from haptics and from opening links are ignored.
- **New optional prop** `renderLoading`.
- **Not checked:** a real phone, a throttled network, and how much faster it feels.

### Iteration 68: SDK motion and redraws (Phase 4, part 2)

- **Transitions** start before the first paint, so a new screen doesn't flash. A running one stops when the next begins.
- **Easing** follows Studio's preview curves. Before, every non-spring easing used React Native's default.
- **Reduce motion:** screens and elements fade without moving, and loops stand still.
- **Scroll:** every screen starts at the top.
- **Redraws:** `MemoBlock` draws a block again only when something it shows changed. Blocks get callbacks that keep their identity.
- **Fixed:** an answer was lost when another question on the same screen moved on right after it, because the block passed on its own older copy of the answers.
- **Verified** by running the real component in a headless browser, with stand-ins for the native parts: 13 checks pass, and the version before fails 4 of them.
- **Not checked:** a real phone or simulator.

### Iteration 69: create a workspace (U.9b)

- **Studio:** **New workspace…** in the account menu and in Settings → General. It asks for a name, creates the workspace and opens it on the second step of its setup.
- **API:** `POST /v1/auth/workspaces` (session only, from Studio's own origin). One person can own up to 20, checked in the same transaction as the write.
- **Fixed:** switching workspaces changed where the open page saved before it reloaded. Choosing to stay with unsaved changes could then save them into the other workspace. A page now keeps its own workspace until it reloads.
- **Verified:** tests on SQL and in memory, and a browser check of the whole path: create, set up, switch back, stay with unsaved changes, phone width, and workspace-key mode.

### Iteration 70: one slot per flow, and a simpler campaign form

- **Reported:** in New campaign, changing one flow's percentage changed the other's too. Both flows had the variant `control` on one placement, so the form, the split and publishing treated them as one.
- **Cause:** new flows get their own variant, but a later edit could move one onto another flow's (for example `update_flow_metadata` with a new placement).
- **Fixed on the server:** `FlowLibrary` checks every edit, undo, redo and publish of a draft. Flows that already share a slot are separated when the flows are listed: the one that's published there keeps it, and the other gets a free variant and has to be published again.
- **Form:** no Control choice. The flow with the most users now is what the others are compared with, and the results name it.
- **Verified:** tests for each path and for old data, and a browser check of the reported case.

### Iteration 71: SDK timings (Phase 4, part 3)

- **Screen timing:** the first screen counts from opening onboarding, the others from the tap. It goes to `onScreenTiming`, the debug log and the `screen_viewed` event's `properties`. A new event name would make older self-hosted servers refuse the whole batch.
- **Measured on the JS thread,** when the screen is ready to draw. It isn't a frame rate.
- **Fixed:** the main button could show for a frame before its entrance animation.
- **Staggered entrances:** already there (Auto-Stagger sets element delays, and the SDK plays them), so no new field.
- **Verified** in the headless run of the real component: one timing per screen under React StrictMode, sent with the event, and a callback that throws doesn't matter. The button's flash wasn't reproduced; the fix follows from the order React runs effects.
- **Deployed 2026-12-22:** #95 (API `df402278`, Studio `097ca070`). Flows, splits and drafts unchanged.

### Iteration 72: docs brought up to date

- **Checked** every Markdown file in the repo against the code, the open pull requests and production. The older ones hadn't caught up with many flows, campaigns, Analytics, workspaces and the SDK work.
- **Updated:** README, roadmap, architecture, self-hosting, deploy guide, contributor and maintainer guides, goals, Studio playbook, MCP README, Expo demo docs, CLAUDE.md and the skills. The launch plan has a new "Next up", and Phase 4 has its own deliverable (13).
- **Wrong before:** Node 20 as the minimum (it's 22), 40 MCP tools (44), a green accent (it's blue), a "Publish OTA" button (it's Publish, then a confirmation), and an open AI agent item on the roadmap.
- **Found:** GitHub Discussions is off, but several docs link to it.

### Iteration 73: campaigns with audiences, and flows used anywhere (step N.1)

- **Campaigns** are placements with a name (`apps/api/src/campaigns.ts`, `/v1/studio/campaigns`). What the API called campaigns are now their audiences. Apps, the SDK and stored results don't change.
- **Any flow, any placement:** adding a published flow to a second placement links it, and every publish updates both. A flow that was never published moves to the placement and is published there.
- **Audiences** can have one flow, take on more later, and stop one at 0% while keeping its results. A flow at 0% doesn't hold up the verdict.
- **First flow on an empty placement** goes live for everyone, as before. Later ones get no users until someone gives them a share.
- **Changed on purpose:** `POST /v1/studio/tests` accepts one flow, and `PUT …/shares` accepts 0%. Two older tests expected errors there.
- **Not deployed.** Migration 0013 needs the maintainer's OK. In production, names and links live in the workspace's Durable Object.

### Iteration 74: one sidebar, and links that behave (step N.2)

- **Sidebar** on every page but the editor. It replaces the Studio menu and the separate navigation on Analytics and Settings. The old Home and Campaigns pages keep their inner list until N.3 and N.4 replace them.
- **Back and Forward** work between pages, sections, charts and flows. The address used to be replaced, so Back left Studio.
- **Accessibility:** real links, `aria-current`, focus on the page title after a step, a tab title per page, and Escape gives focus back to the button that opened a menu or the drawer.
- **Verified** in Chromium on spare ports, dark and light, at 1440, 1024 and 390px: history steps, the rail, the drawer, no sideways scrolling, and an axe scan. The sidebar has no serious issues. Contrast on Templates and AI & MCP in the light interface was already too low, and is left for N.6.

### Iteration 75: campaigns people can follow (step N.3)

- **List and page:** `CampaignsPage.tsx` and `CampaignPage.tsx` replace `TestsPage.tsx`. A campaign no longer needs two published flows first: create it, add a flow, and it's live.
- **Audiences** are listed in the order apps check them, with "Everyone else" last. Each has Flows, Results and Settings, and its own address.
- **Any flow** of the library can be added from the campaign, published if it wasn't, with its share of people in the same dialog.
- **Bug fixed:** the arrow keys (and undo) changed the open flow from pages that don't show it. Scrolling Settings with the arrow keys moved a layer. They now work only in the editor, and undo also on AI & MCP.
- **Verified** in Chromium against a local API: created a campaign, added two flows, added an iOS and an Android audience, reordered by keyboard and by dragging, paused, renamed. `GET /v1/flows` gave iOS the test's split, Android its one flow, and everyone else the normal split. axe found no serious issues on the screens and dialogs in the dark interface, or on the list and campaign page in the light one.

### Iteration 76: a quiet flow library (step N.4)

- **Flows** (`FlowsPage.tsx`) replaces Home. A card has a large preview, a name, when it was edited and one status. Its other actions moved to a menu, and "Make live" and "Split users" are gone: campaigns decide who sees what.
- **Add to a campaign** opens the campaign with the flow ready in its split, so going live always looks the same.
- **Editor:** the top bar says how many campaigns show the flow. The Publish popover lists all of them, says when a first publish goes to everyone, and can't publish before it knows.
- **Results** add up all the campaigns a flow is in.
- **Bug fixed:** with reduced motion turned on, every change in Studio showed a frame of broken layout. Transitions got a tiny duration instead of none.
- **Verified** in Chromium by mouse and keyboard: the menu, both layouts, a new flow from nothing to live, the popover for a new and a live flow, and an axe scan in both themes. No serious issues.

### Iteration 77: Overview (step N.5)

- **Overview** (`OverviewPage.tsx`, `overview.ts`) is Studio's first page: starts, completions and rate with a trend line, live campaigns, and the flows edited last. It adds up the daily counts of every placement.
- **New workspaces** see a checklist with one next step instead of empty charts.
- **MCP:** `set_studio_view` accepts `page: "overview"`. Nothing else in the tool changed.
- **Verified** in Chromium in both themes, at 1440, 1024 and 390px, with real events and with an example series for the trend lines (the server stamps events with the day they arrive). No serious axe issues.

### Iteration 78: Clean-up and accessibility pass (step N.6)

- **Text:** nothing in Studio's own interface is under 12px. Text inside phone previews and the Add element diagram keeps its size, because it is a picture of a phone.
- **Accent text** has its own token, `--accent-ink`: the same blue in dark, a darker one in light, so it passes AA on every surface.
- **Names and keyboard:** color pickers say their value, the preview's Back button is called what it shows, code blocks scroll by keyboard, and template previews are pictures to screen readers.
- **Removed:** CSS of the old menu, sidebar and flow cards, and helpers nothing used.
- **Verified** with axe in both themes: every page, at 390px too, the editor's tabs and layers, and its main dialogs. No serious issues left there.
- **Deployed 2026-12-23:** #96–#102, migration 0013 (API `a8014668`, Studio `3b7f5d52`). What apps get, splits and results compared before and after: unchanged.

### Iteration 79: Loading that recovers, and a quieter sidebar

- **Loading:** Overview, Flows and Campaigns try a failed read twice more before giving up, and then say why. One failed request used to blank the page without a reason. Writes are never repeated.
- **Sidebar and audiences:** the open item has a neutral fill and heavier text. The blue edge is gone.

### Iteration 80: screen readers and an iPhone simulator check (Phase 4)

- **Screen readers:** buttons, quiz options, switches, headings, inputs and the progress bar have roles, names and states. Back, Skip and Close are easier to tap.
- **Simulator check:** five Xcode UI tests against a local API behind a proxy that breaks the network (`examples/expo-demo/device-check`).
- **Fixed:** iOS caches responses itself. After one broken response, "not changed" answers made the broken copy look current, and an app without its own saved flow fell back until the next publish. The SDK now asks once more, with an ETag that never matches. The test failed before the fix and passes after it.
- **The test itself:** typed addresses lost letters, and iOS answered from its cache for the API's 30 seconds, so an early run never reached the broken network. The proxy now shortens that to a second.
- **Found, not fixed here:** `{{answers.goal}}` shows a quiz option's id ("Crafting your deep_work blueprint"), not its label.
- **Not checked:** a real phone, Android, VoiceOver by ear, and 60 fps.

### Iteration 81: the answer's own words in text

- **Reported by the simulator check:** the demo's loading screen said "Crafting your deep_work blueprint", because `{{answers.goal}}` is the option's id.
- **New token:** `{{answers.goal.label}}` shows the option's words, several joined with commas. Ids stay as they were, so published flows don't change. Older SDKs don't know the token and show its fallback, so always write one.
- **Everywhere:** the SDK, Studio's preview, the flow simulation and the agent's instructions. The demo flow and three starter templates use it, with sentences that read well with any option.
- **Verified:** tests in core, and the demo app on the iPhone simulator.

### Iteration 82: phones draw what Studio shows (Phase 5)

- **Released:** 0.5.0 of core, react-native and mcp (#59).
- **Found while planning the templates:** the SDK drew a gradient as one flat color and an illustration as a text label ("✦ focus orbit"). The theme's own gradient was ignored too.
- **One source:** `packages/core/src/visuals.ts` describes the six illustrations as simple shapes, the icon tiles' colors, and gradients as CSS. Studio draws them as SVG, and the SDK with plain views, so there's still no native module. The illustrations are redrawn to work with any theme, also one with white buttons.
- **Limits:** gradients on phones need React Native 0.76 or later with the New Architecture. Others show a flat color. Phones still draw an emoji on the icon tiles, where Studio has a white symbol.
- **MCP:** the server reports its real version instead of 0.1.0.
- **Verified:** all six illustrations, eight icons and three gradients on the iPhone simulator, in dark and light. Not checked on Android.

### Iteration 83: ten original templates (Phase 5)

- **What:** `packages/mcp/src/templates.ts` has ten complete flows: nutrition, fitness, sleep, finance, language, habits, recipes, dating, journal and team software. Each has a made-up name, its own words and colors, a light and a dark look, and most take another path for some answers. The templates named after real apps are gone.
- **One source:** Studio's Templates page and MCP's `load_flow_template` read the same list. The AI agent knows the new names. The older `saas_sprint`, `wellness_ai` and `creator_pro` still load, but aren't listed.
- **No invented proof:** the plan asked for social proof, but made-up ratings and quotes are easy to publish by mistake, so no template has them. The Social Proof element is still in the Add menu. No photos or hosted files either.
- **Theme names:** Framer Dark, Framer Spotlight and Framer Light are now Midnight, Spotlight and Clear Light. MCP still accepts `framer_dark` and `framer_spotlight`.
- **Found while testing:** the iPhone keyboard covered Continue on text questions. `<OnboardingFlow>` now keeps the button above it.
- **Tests:** every template is valid, readable (contrast of 4.5 or more in both looks), ends for every answer, reaches every screen, and only repeats answers it asked for, with a fallback.

### Iteration 84: templates that don't look alike (Phase 5)

- **Why:** the maintainer's review of the first ten was a no. They felt like one template in different colors, all on the same kind of gradient.
- **New pieces, all optional fields, so older SDKs ignore them:**
  - `screen.decor`: nine background patterns, and stickers that float, fall, rise or can be dragged. `screen.inkColor` is the text color for a painted screen.
  - 64 stickers drawn from simple shapes in core. Studio draws them as SVG and phones as plain views, so there's still no native module.
  - Headings at poster size with marked words, and `theme.font` (rounded, serif, condensed, mono).
  - `display` on quizzes (tiles, chips), features and reviews (grid, carousel, drifting sideways or up) and the loader (a percentage).
  - `text_input.picker`: a ruler, a tall ruler or a slider, with feet and pounds. The answer is a number.
- **Templates:** all ten are redesigned, each with its own colors, lettering, patterns and questions.
- **Sample reviews:** eight templates have a review screen. Its quotes are marked `sample`, and `validateFlowGraph` refuses to publish such a flow. Studio explains it next to the quotes.
- **Reduced motion:** stickers stand still, and drifting cards become a row to swipe or a grid.
- **Limits:** a sticker is up to about 20 views, so keep a screen to a dozen. Not checked on Android or a low-end phone.
- **Verified:** every template played from start to finish on the iPhone simulator, with the pickers dragged, and the other color mode in Studio's preview.
- **Found, not fixed here:** a template loaded in Studio within the first second after the page opens can be replaced by the saved draft that arrives after it.

### Iteration 85: photos, a back chevron and calmer motion (Phase 5)

- **Why:** the maintainer liked the new templates and asked for four changes: a chevron as a choice for the back button, stickers that don't all float, real photos in some templates, and a slower, subtler slide.
- **Back button:** `theme.backStyle` is `text` (the default), `chevron` or `round`. Studio's preview now shows what the phone shows; before, it drew its own arrow.
- **Photos:** a card in a feature list can have a `photo`, loaded one screen early. Seven templates use photos from Unsplash (free for commercial use, https://unsplash.com/license) on cards, behind a screen or as stickers. They load from Unsplash's servers, so replace them with your own before going live. A color shows until a photo has loaded.
- **Shade over background photos:** phones now draw the same light-to-dark shade as Studio (`mediaShadeCss`), where the phone can draw gradients.
- **Motion:** screens slide half as far, drifting cards move at half the speed, and the templates' screens take 420 ms instead of 280. Most template stickers stand still.

### Iteration 86: an event queue, an archive and exact counts (Phase 5b, A.2 and A.3)

- **Why:** a Durable Object knew whom it had counted only from its latest 50,000 events, all held in memory. In a busy app, a returning person was counted again.
- **People list:** `peopleLedger.ts` keeps one small row per person and step in the object's own SQLite, for 90 days after they were last seen. It's filled from the stored events the first time an object starts with this version. Raw events are no longer loaded into memory after that.
- **Queue and archive (optional):** with the `EVENTS` queue and `ARCHIVE` bucket bound, `POST /v1/events` is checked and queued at the edge. The consumer counts each batch in the workspace's object, then saves the raw events to R2. Without them nothing changes for self-hosters.
- **Failures:** each batch is retried on its own, for about two and a half hours, then kept in `failed-events/` in R2. If the queue itself is down, the edge does the consumer's work before answering. A failed save makes the object start again from storage, so memory and storage can't disagree.
- **Repeats:** a batch delivered twice counts nobody twice. Its archived lines repeat and share a `batchId`.
- **Limits:** the edge limits requests per server instance, so it's looser than the object's own limit. Nothing counts `failed-events/` again yet.
- **Verified** on Cloudflare's local runtime: data from the previous version kept its counts, 5,000 people sent twice counted as 5,000, and a batch that always fails ended up in `failed-events/` while the others were counted. Not tried on Cloudflare itself.

### Iteration 87: older events in the archive, failed batches counted again (Phase 5b, A.4)

- **Production:** the queue and archive are on since #112. 301 of 301 queued test events reached the archive. One request failed with a 500 during the rollout, cause not found; the next 300 worked. Accepting a batch takes longer than before (p95 289 ms, was 162), which the SDK doesn't wait for.
- **Older events:** an object with raw events from before the archive moves them to R2 with an alarm, 5,000 at a time, and deletes its copy only after R2 has them. File names depend only on the rows, so repeating a part overwrites the same files.
- **Failed batches:** an hourly job counts `failed-events/` again, on the day the events arrived, and moves them to the archive. A batch that still fails after a week goes to `uncounted-events/`, so it can't block newer ones.
- **Limits:** older events don't say which platform they came from, so their archive lines have `platform: null`. The job tries 100 batches an hour.
- **Verified** on Cloudflare's local runtime: 12,000 events stored by the previous version all moved with the counts unchanged. A batch that failed during an outage was counted once by the job, and running the job again changed nothing.

### Iteration 88: keeping and deleting raw events (Phase 5b, A.5)

- **Production:** #113 is deployed. The `default` workspace's 185 older events are in the archive.
- **Retention:** `EVENT_RETENTION_DAYS` sets how long raw events are kept, in SQLite (90 by default) and in the R2 archive (no limit by default). The API refuses to start, and the hourly job to delete, when the value isn't a whole number of days.
- **Deleting:** Settings → Danger zone → Delete raw events, or `DELETE /v1/studio/raw-events`. It removes raw events, the archive and the list of who was counted. Totals stay. Afterwards a returning person counts once more.
- **Who can:** an owner signed in to Studio. API keys made in Studio can't, because AI agents often hold one. On a server without sign-in, its own key can.
- **Load test:** 4.45 million events locally; results in ADR 0001. Not run on Cloudflare.
- **Limits:** it's the whole workspace, not one person. Events still in the queue arrive afterwards.
- **Verified** on Cloudflare's local runtime: with 30 days, only the 31 and 40 day old events were deleted; deleting everything emptied the archive with the total unchanged. The Studio button was pressed on a local server.

### Iteration 89: data regions (Phase 1b, R.5 and R.6)

- **Production:** #114 is deployed. kopees.com keeps raw events for 365 days.
- **Choice:** the owner of a new workspace picks Automatic, the EU, the US or Asia-Pacific, in first-run setup or the New workspace dialog. Settings → General shows it. Nothing appears unless the server sets `REGIONS`.
- **How:** the region is part of the workspace id (`ws_eu_…`), not a database column as first proposed. A column would have to be looked up and cached in several places, and a stale copy would write data to the wrong region. No migration was needed.
- **First workspace:** it's created at sign-in, before anyone can choose. Choosing replaces it with an empty one in the region. That's refused once setup is done, or if it has keys, invites or other members.
- **Asia-Pacific** is only a location hint, because Cloudflare has no guarantee there. Studio says so.
- **Agent notes** of a workspace with a region are kept in its Durable Object instead of the shared D1.
- **Verified** on Cloudflare's local runtime with four workspaces: flows and raw events landed only in their own region's KV and bucket, counts were right, and no workspace could read another's flow. With the EU bucket's binding removed, EU requests failed and the others worked.
- **Not verified:** real jurisdictions. The local runtime doesn't have them, so the test gave each region its own objects instead. Check one workspace per region in production before announcing it.

### Iteration 90: speed checks and a load test (Phase 6)

- **Data regions** are live on kopees.com (#116, #117). Three test workspaces, one per region, were checked in production and removed.
- **`npm run lighthouse`** loads Studio's Overview and Editor with Lighthouse's desktop settings and fails over a budget. On a Mac both score 99, with the main content shown in under 1 second.
- **`npm run load-test`** starts a temporary API and has 50 clients fetch flows and send events. It fails on a wrong answer or a miscounted person, not on speed.
- **Found and fixed:** self-hosted servers got slower with every stored event. To see if a person was already counted, SQLite read every earlier event of that step. Migration `0014` replaces the index. kopees.com doesn't use this table, so it wasn't affected.

| 50 clients, 10 s, Mac, SQLite | Before | After |
|---|---|---|
| Fetch a flow | 10,032/s, p95 5.8 ms | 9,996/s, p95 5.9 ms |
| Fetch an unchanged flow | 13,189/s, p95 4.4 ms | 12,927/s, p95 4.4 ms |
| Send 10 events | 135/s, p95 663 ms | 2,102/s, p95 29 ms |

- **Not done:** a load test on Cloudflare. It would add usage to the live account, so it's the maintainer's decision.

### Iteration 91: request limits, unused code and package security (Phase 6)

- **Production:** #118 is merged and migration `0014` is applied.
- **Request limits:** lists are counted before a body is validated (`jsonLimits.ts`). `POST /v1/events` takes at most 100 events, as before, and now answers a longer list with one short error. Other routes take 20,000 list entries in total.
- **`npm run unused`** (knip) finds code and dependencies nothing uses. It found one unused constant (removed) and a dependency of the API that wasn't listed (added). It runs in CI.
- **`npm run audit`** fails CI on known high or critical problems. One is accepted until 2027-03-31: zod's memory use on huge lists, which is only fixed in zod 4. Moving the flow schema to zod 4 affects shipped apps, so it needs a Proposal.
- **Not covered:** `examples/expo-demo` has 14 warnings in Expo's build tools. They come with Expo's own versions and aren't part of what we publish.

### Iteration 92: the kopees.com landing page, first draft (Phase 6)

- **Production:** #119 is merged and the API is deployed.
- **`apps/site`:** a single page in the dark look of `DESIGN.md`. A visitor picks one of the ten templates, the stage takes that app's color, and **Tap through it** plays the real flow in the page. Below it: Studio, a split slider for A/B tests, what happens offline, the SDK, and hosted or self-hosted.
- **Everything shown is real:** phones and the Studio picture come from the product. There are no customer names, numbers or reviews, because we have none yet.
- **Checked:** Lighthouse gives 100 in all categories on its simulated phone, with the production security headers on. The playable flow is about 150 kB and downloads only when asked for. A test makes sure every template is shown and has its pictures.
- **Not decided:** prices (the page doesn't mention any), and sign-up or waitlist (drafted with sign-up).
- **Found in Studio:** the flow map says "broken link" for a flow that only has example reviews left in it. The wording needs a fix.

### Iteration 93: a new logo

- **The mark:** a phone screen drawn as an outline, with the arms of a K beside it. The maintainer turned down a first version (the upright was too long to look like a screen) and picked this one from ten options.
- **Two weights:** at small sizes the thin version reads as "OK", so icons and anything under 64 pixels use a heavier one with the arms touching the screen.
- **Files and rules** are in `docs/brand`. The name is Mona Sans, turned into outlines.
- **Where it's used:** Studio (it also had no tab icon until now), the landing page and its social image, the README, and the Expo demo's icons and splash screen.
- **Not checked:** a trademark search. One web search found no other product called Kopees, but that isn't a legal check.

### Iteration 94: quick start, block reference, and privacy and terms drafts (Phase 6)

- **`docs/QUICK_START.md`** goes from no account to a flow in your app. **`docs/BLOCKS.md`** lists every block and field. `packages/core/src/docs.test.ts` fails when the page and the schema differ, and checks its JSON examples.
- **Privacy policy and terms** are drafts in `apps/site`, written from what the code stores. Facts only the maintainer knows are marked, and `npm run deploy:site` refuses to run while any are left. A lawyer hasn't checked them.
- **Found:** the SDK sends an `answer_selected` event with the text so far after every keystroke in a text field. That's more personal data than we need, and more events. Not changed yet: it's the maintainer's decision.
- **Missing for the promises in the drafts:** a data processing agreement, and a way to delete an account or workspace in Studio (by email for now).

### Iteration 95: typed text stays out of analytics (Phase 6)

- **Merged and live:** #120 (logo, landing page; Studio deployed, the landing page not yet) and #121 (docs, legal drafts).
- **The SDK** sent the text of a text field to analytics after every keystroke. Now it sends once that the field was filled in, without the text (`answerEvents.ts`). Apps still get the text in `onComplete`. Nothing in Studio used it.
- **Not covered:** apps on SDK 0.6 or older until they update, text already in the raw event archive, and values that an app's own custom screens set.

### Iteration 96: small launch items (Phase 6)

- **Merged:** #122. Typed text stays out of analytics from the next SDK release.
- **Legal drafts:** filled in what the maintainer agreed to: age 18, free for now, team@kopees.com, accounts deleted within 30 days, 30 days' notice of prices and 90 days' notice of closing.
- **`security.txt`** for kopees.com. A test fails a month before its date runs out.
- **Studio:** a flow with example reviews no longer says "broken link". The flow map counts issues and names this one.

### Iteration 97: the company on the legal drafts (Phase 6)

- **Released:** `@kopees/react-native` 0.7.0 (typed text stays out of analytics). #124 is deployed to Studio.
- **Privacy policy and terms** name Kopees Inc. in the United States. Still marked: street and city, the date, transfers outside the EU, the data processing agreement, the liability limit, and California law (to confirm).

### Iteration 98: delete a workspace or an account (Phase 6, #126)

- **Workspaces:** an owner types the name to delete one. It closes at once, can be restored for 7 days, and is then erased by the hourly job.
- **Accounts:** anyone can delete theirs. Workspaces only they are in go too; shared ones need another owner first.
- **Studio:** both dialogs, restoring in Settings → Account, and a screen for someone who is in no workspace (before, that was a sign-in loop).
- **Checked:** both account stores, every database table after erasing, the real Worker with local storage (nothing left in D1, KV, R2 or the Durable Object, a second workspace untouched, a late event dropped), and a click-through in Chrome.

### Iteration 99: data processing agreement draft (Phase 6)

- **Released:** deleting workspaces and accounts (#127), with migration `0015`.
- **Data processing agreement** for kopees.com, linked from the terms, the privacy policy and every footer. `deploy:site` also checks it for facts to fill in.
- **Corrected:** the privacy policy now says the AI agent can read result totals.
- **Found:** there is no tool to delete one app user's data, which the agreement promises on request.

### Iteration 100: delete one app user's data (Phase 6)

- **Studio:** an owner deletes a person by the `userId` the app gave them, in Settings → Danger zone.
- **API:** `DELETE /v1/studio/people`. Events and the counted-people entry go at once. On Cloudflare the archive is rewritten in the background, and again after 8 days for batches that were still being retried.
- **Checked:** both flow stores, more files than fit in one step, a failure halfway, a restart, and the real Worker with local storage (one person gone; other people and another workspace untouched; a batch on its way dropped).

### Iteration 101: ids out of the request logs (Phase 6)

- **Released:** deleting one app user's data (#129).
- **Request logs:** both Wrangler configs set `redact_query_string`. Flow requests have `?userId=…` in the address, so ids were kept in Cloudflare's logs for as long as those last.
- **zod 4:** tried in a copy. Flows validate the same, but apps grow by 84 kB compressed. Proposed to wait (#130).
- **Smart Placement:** decided against, reasons in the launch plan.

### Iteration 102: how fast Studio is for real users (Phase 6)

- **Studio** measures loading, reactions and layout jumps itself, without a library, and sends one report when a visit ends. Off unless built with `VITE_SPEED_REPORTS=1`, which `deploy:studio` sets.
- **API:** `POST /v1/studio-speed` logs it. No ids, cookies or workspace, only known words and numbers, and a limit per address. The privacy policy says so.

### Iteration 103: how many people allow notifications (Phase 2b, U.11)

- **API:** answers to the notification prompt are counted per flow, platform and day, like starts. Apps already send them, so there's no SDK release or migration. Counting starts with the deploy.
- **Studio:** Analytics → Notifications allowed. It says so when nobody was asked, and points to `onRequestPermission` when every answer is no.
- **Released:** #131 and #132. The status page is a later decision, noted in the launch plan.

### Iteration 104: changes marked on the charts (Phase 2b, U.11)

- **Studio:** a dotted line on the Analytics charts marks a day (or week) when a flow was published, or a split or audience changed. Pointing at it says what changed, and the table has a column for it.
- **API:** `GET /v1/studio/analytics/:placement/daily` also returns `changes`. Self-hosted servers read them from the audit log, with the past included. On Cloudflare each workspace's Durable Object notes them from now on, once per day, flow and kind.
- **Released:** notification opt-in (#133).

### Iteration 105: time to complete (Phase 2b, U.11)

- **SDK:** `flow_completed` carries `durationMs`, from the first screen to the last tap. Time with the app in the background counts too, which is why Studio shows the median and not the average.
- **API:** each person's first completion is counted in a range of seconds (`30-45`), next to the daily counts. No one's own time is kept in them, and there's no migration.
- **Studio:** Analytics → Time to complete. Charts can now show times, as well as people and percentages.
- **Released:** changes marked on the charts (#134).

### Iteration 106: skips and back taps (Phase 2b, U.11)

- **SDK:** after a tap on Skip, Back or a permission screen's "Not now", the next `screen_viewed` or `flow_completed` says so, with the screen it was on (`{ from, via }`). These aren't new events, because an older self-hosted API refuses a batch with an event it doesn't know.
- **API:** counts each person once per screen as `skipped` or `went_back`. Made-up screens are ignored. No migration.
- **Studio:** the screen funnel shows both numbers under each screen.
- **Released:** time to complete (#135) and `@kopees/react-native` 0.8.0 (#136).

### Iteration 107: fallback rate (Phase 2b, U.11)

- **SDK:** `flow_started` says what the person saw: the latest flow, a saved one, or the bundled one (`{ shown }`). The `source` on screen timings couldn't tell, because a saved flow the server confirmed is also `cache`.
- **SDK:** events that fail because the phone is offline, or the server has a problem (429 or 5xx), stay in memory and go out with the next ones, up to 200. They used to be dropped, which would have hidden most of the people this chart is about.
- **API:** counts each person once per kind. Bundled flows that were never published count together, without a flow. No migration.
- **Studio:** Analytics → Fallback rate.
- **Released:** skips and back taps (#137), API and Studio. SDK 0.9.0 isn't published yet.

### Iteration 108: quiz answers (Phase 2b, U.11)

- **API:** counts each person once per quiz and once per option they picked. Only options in the published flow count. Typed text and numbers aren't counted. No migration, and no SDK change: apps already send this.
- **Privacy:** the list that keeps people from being counted twice now says which options they picked. Deleting a person or the raw events clears it, as before. The privacy page draft says so.
- **Studio:** Analytics → Quiz answers, one block per quiz of a flow.
- **Released:** fallback rate (#139) and `@kopees/react-native` 0.9.0 (#138).

### Iteration 109: loading time (Phase 2b, U.11)

- **API:** counts how long each person waited for their first screen, in ranges of milliseconds, with their first view of it. No migration, and no SDK change: apps send this since 0.5.
- **Studio:** Analytics → Loading time, with the median as the line and the slowest 5% below it. This is what people wait for, so it replaces the planned fetch count and latency charts.
- **Released:** quiz answers (#140).

### Iteration 110: try the templates on a phone

- **Demo app:** the start page lists all 10 starter templates. A tapped template runs as the bundled flow, so nothing is published or counted. Checked two of them on the iPhone simulator. CI now builds the MCP package before the demo's typecheck.
- **Released:** loading time (#141).

### Iteration 111: Android system bars

- **Found by** the first run on a real Android phone: Back and Skip were under the status bar. React Native's `SafeAreaView` does nothing on Android, and newer versions draw apps behind the bars.
- **SDK:** a flow that fills the screen now keeps clear of the status and navigation bars. New optional `androidInsets` prop for exact numbers. iPhones are unchanged.

### Iteration 112: a warning for text people can't read

- **Found by** the Android test: the live flow had white text on white in light mode, and nothing said so before publishing.
- **Studio:** the Publish window lists text whose color is too close to what's behind it (contrast under 2), in light and dark mode. Picking one opens that element in that mode. It warns and doesn't block. Text on photos isn't checked.

### Iteration 113: who published a flow

- **API:** each published version now remembers who published it: a person, an API key, or an MCP client. `GET /v1/studio/placements` returns it as `publishers`, next to the flows and never inside them, because apps download those. An MCP client picks its own name, so it's only shown as MCP. No migration.
- **Studio:** the Publish window says who published the live version. Versions from before this say nothing.
- **Tests:** three account and workspace deletion tests failed now and then, because two workspaces made in the same millisecond have no fixed order. They no longer depend on it.
- **Released:** the templates list (#142), the text warning (#144) and the Android system bars (#143, on npm with the next release).

### Iteration 114: alignment guides and a grid

- **Asked for by the maintainer:** moving elements should be guided the way pro design tools do it.
- **Studio:** a moving element snaps to edges, middles and margins, and to equal distances between neighbours. Its own edges and middles show as dashed lines inside the phone, and turn solid where they line up. An 8px grid shows during the move (off with a button in the view bar). `⇧` moves in a straight line, `⌘` or `Ctrl` without snapping.
- **Exact edges:** the moving element is no longer drawn 3% larger, and distances run between what people see: letters, drawings and badges, without the empty space around them. The measured elements get an outline.
- **Fixed:** the centre guide was a pixel or two off, because the phone's border wasn't counted.
- **Released:** who published a flow (#146), and `@kopees/react-native` and `@kopees/mcp` 0.10.0 (#145).

### Iteration 115: folders for flows

- **Why:** a workspace can hold 10 or more flows for each app, and the Flows page listed them all together.
- **API:** a flow has an optional `folder`, stored with the draft list, so there's no migration. `PATCH /v1/studio/drafts/:id` and `POST /v1/studio/drafts` take it, copies keep it, and `PATCH /v1/studio/folders/:name` renames one. "brand a" joins an existing "Brand A".
- **Studio:** a row of folders on the Flows page, "Move to a folder" in a flow's menu, and "Rename folder".
- **MCP:** `list_flows` shows each flow's folder.
- **Released:** alignment guides (#147).

### Iteration 116: results by app version

- **API:** each day's counts now remember which version of the app people had, from the `X-Kopees-App-Version` header the SDK already sends with `appVersion`. At most 20 versions count per placement and day, because anyone with an app's publishable key can make some up; people on any further version count without one. The event queue and the archive carry the version too.
- **Migration `0016_daily_app_version`:** copies `funnel_daily` to add the column to its key. On Cloudflare the daily counts are in the workspace's Durable Object, which needs no change.
- **Studio:** an "App version" filter and breakdown on every chart, shown once apps send a version. Days from before this have no version.
- **Released:** folders for flows (#148).

### Iteration 117: a native iOS SDK

- **Asked for by the maintainer:** apps written in Swift and Kotlin should work before launch, iOS first.
- **`packages/ios`:** flows drawn with SwiftUI on iOS 16 and later, with no dependencies: all 20 kinds of elements, stickers and patterns, motion, number pickers, light and dark, larger text and VoiceOver labels.
- **One source:** `npm run native-data` writes the flow format, the drawings and thousands of test cases from the TypeScript packages, and CI fails when they are out of date ([ADR 0002](docs/adr/0002-native-sdks.md)).
- **`examples/ios-demo`:** a SwiftUI app with the ten templates, a placement from any server, and a log.
- **Checked:** all 99 template screens next to the React Native app in light mode, a sample in dark mode and with large text, and by hand in the simulator: quiz, swiping cards, ruler, typing, back, skip, the location question and the end of a flow. Installed on an iPhone 16.
- **Found that way:** photos stayed empty in rows that drift, and only the first screen of a flow was counted in analytics. Both are fixed. Neither shows up in `swift test`, which leaves out the SwiftUI part.
- **Left:** a pass with VoiceOver on a real iPhone.
- **Released:** results by app version (#150).

### Iteration 118: a native Android SDK

- **`packages/android`:** the same flows drawn with Jetpack Compose on Android 7 and later: all 20 kinds of elements, stickers and patterns, motion, number pickers, light and dark, larger text and TalkBack labels.
- **One source:** `npm run native-data` writes its flow format and drawings too, and its tests use the same cases as iOS.
- **Made for Android:** turning the phone keeps the person's place, and the system's back button goes to the screen before.
- **`examples/android-demo`:** a Compose app with the ten templates, a placement from any server, and a log.
- **Checked:** all 99 template screens next to the React Native app in light mode, a sample in dark mode and with large text, and by hand in an Android 14 emulator: quizzes, cards, rulers and sliders, typing, back, turning the phone, the notification question, "Remove animations", and a whole flow from a local server, with every screen counted once and the saved flow shown when the server is gone.
- **Different from React Native on purpose:** the clock and battery icons turn light or dark with each screen, sticker points aren't cut off, and the label of a button that can't be used yet is dimmed once instead of twice.
- **Left:** a real Android phone, TalkBack, and versions of Android other than 14.
- **Released:** nothing. The native iOS SDK is merged (#151).

### Iteration 119: Swift and Kotlin in Studio's setup pages

- **Connect app:** pick React Native, iOS or Android and get the steps and code for it, with your server, placement and key filled in. Until the native SDKs are published, the steps add them from a copy of this repository.
- **Workspace setup:** iOS and Android can be picked, and Connect app then opens on the first one picked.
- **Also:** the setup check, the media picker, the editor's code tab and the quick start no longer talk only about React Native.
- **Checked:** the Swift and Kotlin code from the page compiles with the SDKs, the Android library builds in a separate app that adds it this way, and both pages in the browser.

### Iteration 120: a Flutter SDK

- **Asked for by the maintainer:** Flutter apps should work before launch too.
- **`packages/flutter`:** the same flows drawn with Flutter's own widgets on iPhone and Android, with no other packages: all 20 kinds of elements, stickers and patterns, motion, number pickers, light and dark, larger text and screen reader labels.
- **One source:** `npm run native-data` writes its flow format and drawings too, and its tests use the same cases as iOS and Android ([ADR 0002](docs/adr/0002-native-sdks.md)).
- **`examples/flutter-demo`:** an app with the ten templates, a placement from any server, and a log.
- **Studio:** Connect app and workspace setup cover Flutter.
- **Checked:** 33 tests, which also draw every template screen on small and turned phones and with large text, and all 99 template screens next to the React Native app in the iPhone simulator, most of them before the last fixes to line heights and the top bar. Nine screens were compared again after those.
- **Found that way:** Flutter leaves out Apple's letter spacing and places lines that are lower than the letters differently, so headings were too wide or too low. Both are measured and corrected.
- **Different from React Native:** the heaviest monospaced letters are slightly thinner on iPhone.
- **Android emulator:** all 99 template screens next to the React Native app. That fixed the rounded font's weight and the height of lines; five screens were compared again after the last of it. By hand: typing, going back, the ruler, turning the phone, dark colors, large text, no animations, and a flow from a local API with every screen counted once and the saved flow shown when the API is gone.
- **Left:** trying it on a real phone, by hand on iPhone, VoiceOver and TalkBack, and publishing it on pub.dev.
- **Released:** the native Android SDK (#152) and Studio's Swift and Kotlin setup pages (#153).

### Iteration 121: the iOS SDK is published

- **[`kopees-org/kopees-ios`](https://github.com/kopees-org/kopees-ios) 0.1.0:** apps add it by its address in Xcode. It's a copy of `packages/ios`, because the Swift Package Manager needs `Package.swift` at the top of a repository.
- **`scripts/release-ios.sh`:** copies the committed package, runs its tests in the copy and tags the version. It stops if that version is already out, and only shows what would happen without `--push`.
- **Studio and the README:** the iOS steps give the address instead of a copy of this repository.
- **Checked:** the 19 tests in the copy, no secrets in it, and a separate Swift package that gets it from the public address and builds for iPhone.
- **Released:** the Flutter SDK (#154) and Studio with its setup steps.

### Iteration 122: the Android SDK is ready for Maven Central

- **`./gradlew centralBundle`:** makes the zip Maven Central takes: the library, its sources, its details and, with a key, signatures. It uses Gradle's own tools, so there is no new plugin.
- **"Release Android SDK":** a workflow started by hand that tests, signs and uploads. A maintainer still has to press Publish.
- **CI:** makes the same zip with a throwaway key and checks its signatures.
- **Checked:** a separate app gets `com.kopees:kopees-android` from the finished files and builds a shrunk release. Adding the folder to an app's build still works too.
- **Left:** the signing key and the Maven Central token, which only the maintainer can make, and the first release.

### Iteration 123: the Flutter SDK is published

- **[`kopees`](https://pub.dev/packages/kopees) 0.1.0 on pub.dev,** published by the maintainer.
- **Studio and the docs:** the Flutter steps say `flutter pub add kopees` instead of getting the package from GitHub.
- **Checked:** a new app that installs it from pub.dev compiles with the code from Studio's Connect app page.
- **Released:** the iOS SDK (#159), and Studio with its new steps.

### Iteration 124: the Android SDK is published

- **[`com.kopees:kopees-android`](https://central.sonatype.com/artifact/com.kopees/kopees-android) 0.1.0 on Maven Central:** built, signed and uploaded by the "Release Android SDK" workflow, published by the maintainer.
- **Studio and the docs:** the Android steps give one line for `app/build.gradle.kts` instead of a copy of this repository.
- **Checked:** a separate app that gets it from Maven Central builds a shrunk release with the code from Studio's Connect app page.
- **Released:** Studio with the pub.dev step for Flutter (#162).

### Iteration 125: the landing page and README cover every SDK

- **Landing page:** the Developers section has a picker for React Native, iOS, Android and Flutter, with how to install each one, the component and a link to its guide. The text no longer speaks only of React Native. Without JavaScript it shows React Native.
- **README:** the opening, the "Native" point and the setup step name all four and link to their guides.
- **Checked:** a test compares the install steps with Studio's Connect app page. The page was tried in a browser at 1440 and 390 px: no sideways scrolling, no errors, and the section keeps its height when you switch.
- **Going live without the legal pages:** the privacy policy, terms and data processing agreement still have facts to fill in, so the build leaves them and their links out until every one is filled in. The deploy checks the built site for them.
- **Left:** the MCP code tool still writes only React Native code.

### Iteration 126: the agent tools write setup code for every SDK

- **`generate_sdk_code`:** new formats `ios`, `android` and `flutter`. `setup` has the install step, the command that saves the offline flow, the component and the guide. An optional publishable key goes into the code; secret keys are refused. The old formats and `reactNativeCode` stay.
- **Fixed:** the React Native code always asked for two pictures that no app has, so it didn't build as pasted. It now lists only the pictures the flow uses.
- **Resources:** `kopees://code/ios`, `kopees://code/android` and `kopees://code/flutter`.
- **Checked:** the code for each platform compiles: iOS and Android against the published packages, React Native in the Expo demo, Flutter with `flutter analyze` in the demo.
- **Released:** the Android SDK on Maven Central, Studio with its one-line Android step (#163), and the landing page at kopees.com without the unfinished legal pages (#164).

### Iteration 127: the road to launch, with payments

- **Launch plan:** the maintainer added payments, a stronger editor, new template styles and AI media (Phases 7 to 10). Phase 11 holds the company's details, the legal pages and the last checks. The plan says what has to happen before launch and what depends on what.
- **Checked:** an element an SDK doesn't know makes it refuse the whole flow, so new elements should ship before launch.
- **To settle:** the legal drafts name a US company, and the maintainer now says it's an individual proprietorship with a Canadian Stripe account.
- **Released:** `generate_sdk_code` for every SDK, in the API and Studio (#165).

### Iteration 128: the landing page at app.kopees.com

- **Signed out:** the bare address shows the landing page. Its buttons open Studio's sign-in (`/?signin=1`).
- **Signed in:** the address opens Studio. Studio's Worker can't see the session, which belongs to the API, so Studio leaves a cookie without any secret in it. Links with something after the address (invites, sign-in errors, pages) always go to Studio, and so does everything if the landing page has a problem.
- **Self-hosting is unchanged:** the Worker and the cookie are only in the kopees.com build.
- **Checked:** both Workers together, in a browser with a stand-in for the sign-in: landing page, sign in, return, session ended, and invite links signed in and out.

### Iteration 129: who runs Kopees

- **Decided by the maintainer:** a sole proprietor in Toronto, Ontario. The privacy, terms and data processing drafts now say so instead of naming a company in the United States.
- **The drafts follow Canada:** Ontario law, the Privacy Commissioner of Canada, a named person responsible for privacy, and that data can be handled in the United States. What only a lawyer can confirm stays marked, so the pages stay offline.
- **AI media:** people add their own Higgsfield API key, which uses their API balance.

### Iteration 130: shapes, layers and an insert panel

- **Flow format:** a `spacer` block can have a `shape`: rectangle, circle, triangle, diamond, hexagon, star, line or arrow, with a color, gradient, outline, size and turn. `layout.layer` says which element lies in front. Both are optional. It's part of `spacer` because published SDKs refuse a flow with a block type they don't know; they skip an unknown field and leave 4px of space.
- **SDKs:** React Native, iOS, Android and Flutter draw them, from the same pieces as the 3D icons, so no new dependency.
- **Studio:** a shape tool that draws on the phone, handles to resize and turn, an insert panel with search, categories and picture cards to click or drag, and bring to front, forward, backward and to back. It replaces the "Add element" window.
- **MCP and the AI agent** can add shapes and set layers.
- **Found and fixed in the self-review:** the star was filled as a pentagon (a test now compares every fill with its outline); a shape on Android always sat at the left; insert cards had a button inside a button.
- **Limits:** layers work within the header, the page or the footer, so a shape can't cover all three. `layout.effect` (shadows, glass) still shows only in Studio, in no SDK.
- **Checked:** one screen with every shape on an iPhone simulator (native and React Native), an Android emulator and a Flutter test picture, next to Studio. In the browser: drawing, resizing, turning, layers, undo, dragging cards, both interface themes. Editor size: 229 kB of 250 kB.

### Iteration 132: upload your own pictures and animations

- **Studio:** the Image and Lottie tabs of the picker have an upload button (or drop a file on it) and show the workspace's files. A picture keeps its shape when it's placed. SVG becomes a picture, large photos get smaller, and the place saved in a photo is removed.
- **API:** `POST`, `GET` and `DELETE /v1/files`, and a public address for each file that apps can keep forever. 5 MB a picture, 1 MB an animation, 100 MB and 500 files a workspace. A file in a live flow can't be deleted.
- **Storage:** R2 on Cloudflare, in the workspace's region; a folder next to the database on Node. Deleted with the workspace.
- **Checked:** 17 API tests (in memory and in a folder), the Worker on Cloudflare's local runtime with a bucket, and Studio in a browser with its security headers: upload, pick, delete, undo, a broken file and the wrong kind of file.
- **Open:** Studio shows a card in place of a Lottie animation, as before.

### Iteration 133: paid plans, off by default

- **Plans:** Free, Pro ($19 a month) and Team ($49), for a workspace. Prices and limits are in one list. A server without a Stripe key has no plans and no limits, so self-hosting is unchanged ([ADR 0003](docs/adr/0003-billing.md)).
- **Paying:** an owner chooses a plan in Settings → Billing and pays on Stripe's page. Changing plan, cards, invoices and canceling are on Stripe's pages too. `npm run stripe:setup` creates the prices ([PAYMENTS.md](docs/PAYMENTS.md)).
- **Reliable:** Stripe's events only say that something changed. The plan is always read from Stripe, so events may come twice, late or not at all.
- **Limits so far:** AI replies a month, members with pending invites, and one free workspace each. Something with a running plan can't be deleted before the plan is canceled.
- **Pricing page:** `apps/site/pricing.html`, left out of the built site until `PRICING=1`.
- **Left:** a run against Stripe's real test mode.

### Iteration 134: the limits on what is live

- **One place for all of them:** Studio, the API and AI agents save through the same repository, so `billing/limits.ts` checks there. A change is refused only when it adds a flow, campaign or audience the plan has no room for.
- **Never in the way of a live app:** nothing is checked when an app loads a flow. After moving to a smaller plan, everything keeps running and can still be edited, stopped or published again.
- **People a month:** each person counts once, over all flows. Studio warns from 80%. Publishing pauses only in the second month in a row over the limit.
- **Studio:** Billing shows what is used, Overview warns about people, and Analytics marks the periods a bigger plan shows.
- **Checked:** tests for each limit through Studio's API and through an agent tool, a downgrade with four published flows, and serving a flow while publishing is paused.

### Iteration 135: six template styles that aren't playful

- **Templates:** `smart_home` (3D), `music` (glass), `hiking` (depth), `reading` (classical), `skincare` (aesthetic) and `news` (modern) join the first ten: 46 screens, each in light and dark. They need nothing new in the flow format, so the SDK versions already out can run them.
- **Pictures:** 20 files in `packages/mcp/art`, drawn by our own renderer in `scripts/template-art`, so anyone may use them in their app. Apps load them from the repository through jsDelivr, so a template's pictures show only once its files are on `main`. Don't rename or remove a file there: flows made from the templates use its address.
- **Depth:** a heading with a cut-out ridge drawn over its foot. It's a media element with a negative `offsetY`.
- **SDKs:** answer tiles no longer put a white edge around a PNG. On iOS, a picture wider than the phone no longer pushes the other elements aside. Versions already released keep both.
- **Landing page:** all sixteen templates in the picker.
- **Checked:** the native demo apps in the iOS and Android simulators, Flutter in the iOS simulator and React Native in the Android emulator, on a sample of screens. Not on real phones, and not Flutter on Android or React Native on iOS.

### Iteration 136: a landing page that says more, and moves

- **New on the page:** why onboarding should be easy to change, four steps with a phone that stays in place while its screens change, what Studio can do, kinds of questions, where people leave, the AI agent, a comparison with onboarding in the app's code, and answers to common questions. The Studio picture shows the new editor.
- **Motion:** [Motion](https://motion.dev) (formerly Framer Motion, MIT). It loads after the page and not at all for people who asked for less motion. The page is complete without it.
- **Only true things:** the numbers in the chart are marked as an example, and there are no made-up customers or quotes. Paid plans aren't mentioned, because they aren't sold yet.
- **Checked:** computer, tablet and phone widths, with and without reduced motion, with the site's security headers.

### Iteration 137: uploads for cards, stickers and profile pictures

- **Studio:** the photo of a card, the picture next to a review and every sticker can be an uploaded file. Backgrounds already could, because they use the media picker.
- **Plain http:** a sticker can only be an https picture, so Studio on a local or plain http server doesn't offer uploads for stickers. Photos and media do work there.
- **Live since 2026-12-27:** uploads from iteration 132, with three R2 buckets. No database change.

### Iteration 138: video and Lottie that don't slow the first screen (launch plan 10.4)

- **Format:** a picture can have a `video`, and a Lottie animation a `stillUrl`. Both are optional fields, not a new kind of media, because published SDKs refuse a whole flow with a kind they don't know. They skip the new fields and show the picture.
- **SDKs:** the picture loads first, and only then the video. It takes over with its first frame. Reduced motion never loads a video. iOS and Android play videos themselves from a file they keep, so a loop doesn't load it again. React Native and Flutter stay without native modules: the app passes a player.
- **Uploads:** MP4 with H.264, up to 5 MB. The place a phone filmed at and the sound track are emptied, and other formats are refused with a reason. Files can now be asked for in parts, which Apple's players need.
- **Studio:** a Video tab in the media picker. It makes the still picture from the first frame. Thumbnails and the canvas stay still.
- **Checked:** Studio with a connection of 60 kB a second: the still picture came first and the video took over 1.8 seconds later. With reduced motion, no video was loaded. The native Android and React Native demos in an emulator on a slow server gave the same result, also for a background, a missing video and a missing animation. iOS and Flutter are built and tested, but not yet seen playing on a phone.

### Iteration 139: iOS, Android and Flutter SDKs 0.2.0, ready to release

- **New in all three:** shapes and layers, videos, still pictures for Lottie animations, and answer tiles without a white edge around a PNG. On iOS, a picture wider than the phone no longer pushes the other elements aside. Each package has a changelog.
- **The order matters for Android:** Studio, the landing page and `generate_sdk_code` name an exact version, so they change to 0.2.0 in a pull request of their own, after Maven Central has it. The iOS and Flutter steps always get the newest version.
- **Video on an iPhone simulator:** seen playing in the native iOS app and in a Flutter app with `video_player`, in a picture and as a background. The still picture always came first. It stayed when the video or animation was missing, and with reduced motion on, when no video was loaded. Not tried on a real phone.
- **Fixed in the Flutter demo:** a start route such as `/nutrition/height/dark` opened a page for each of its parts, so a background video played four times at once. The SDK itself loads it once.
- **Checked:** the tests of all three SDKs, and a trial run of each package without uploading it.

### Iteration 140: paid plans tried with Stripe's test mode

- **Tried in a browser on Stripe's own pages:** a declined card, paying for Pro, moving to Team (the unused part of Pro is taken off), canceling, and going back to Free when the subscription ends. Studio showed the right plan each time.
- **Events:** the ones Stripe recorded, signed on the computer and sent to the webhook. Stripe hasn't sent any to a public server yet.
- **Fixed:** Stripe showed the price in the visitor's own currency, with a conversion fee in it. It's in US dollars now, except with Managed Payments, which always converts.
- **Tax:** Stripe accepts a payment page with Stripe Tax and with Managed Payments. No payment was made with either.

### Iteration 141: payments in the legal drafts

- **Terms:** plans, paying, taxes, renewal, canceling, changing plan, refunds, failed payments, going over a limit and price changes, each checked against what the code does.
- **Privacy policy:** what we store about a plan, what Stripe gets, and that payment records stay as long as tax law asks.
- **Only once plans are sold:** this text is left out of the built site without `PRICING=1`, like the pricing page. So the free version can launch before the open questions about payments are answered.
- **Still open, marked in the drafts:** the street address, the limit on liability, the transfer basis for the EU, and a lawyer's check. The pages stay offline until then.
- **Decided on 2026-12-29:** Kopees launches with the paid plans, and the first payment can be refunded in full within 14 days.
- **Also decided then:** Stripe is the seller and handles sales tax (Managed Payments), and the business stays under the maintainer's own name. The terms and the privacy policy say what Stripe does.

### Iteration 142: ready for real payments

- **Decided by the maintainer:** launch with Pro and Team on sale, and let Stripe handle sales tax with Managed Payments. The seller stays a sole proprietor under their own name.
- **Managed Payments, tried in test mode:** paying, 13% HST for a customer in Ontario, moving to Team, and a refund. Buyers see "Sold through Link", and can pay in their own currency or in US dollars.
- **Renewals, with Stripe's test clock:** a good one, and a card that starts failing. The plan stays while Stripe retries, then the workspace moves to Free.
- **Billing and the pricing page** say who sells the plan, in which currency, and that the first payment is refunded in full within 14 days.
- **Going live:** `docs/PAYMENTS.md` has the steps in an order where nothing is on sale until the last one. A refund alone doesn't end a plan, so it says to cancel too.
- **Not done:** no real payment, and Stripe hasn't confirmed that this account can use Managed Payments for real sales.

### Iteration 143: products made by hand in Stripe

- **Why:** Stripe's setup for Managed Payments asks for products before our setup command has run.
- **`npm run stripe:setup`** now uses a product with the plan's name, and its price if the amount, currency and period fit. It adds the tax category, lookup keys and yearly prices, and never makes a second pair.
- **Checked:** in Stripe's test mode with two products made without any of our details, twice in a row, and a Managed Payments page for one of their prices.

### Iteration 144: promo codes

- **Stripe's payment page** has a box for promo codes. The codes are made in Stripe, and `docs/PAYMENTS.md` says how.
- **Checked:** Pro bought in Stripe's test mode with a 100% code and Managed Payments. Stripe asked for a card, charged nothing, and the workspace moved to Pro.

### Iteration 145: legal pages ready to publish

- **A lawyer is fine with the drafts** (2026-12-29), and with three paragraphs added after that: how our providers in the United States are covered, the choices in the EU's standard clauses, and their annexes. So the suggestions are now the text: liability up to what was paid in the last 12 months, the laws of Ontario, 48 hours to report a data problem, and payment records for six years.
- **No street address:** the maintainer doesn't want it public. The pages name them as a sole proprietor in Ontario, Canada, with team@kopees.com as the contact.
- **Nothing is marked anymore,** so the build includes the pages and the links to them. They go live with the next deploy of the website, together with the pricing page. app.kopees.com passes them on too, once Studio is deployed.
- **Managed Payments is set up for real sales,** and Stripe says it's ready to use. Payments are still off.

### Iteration 146: fewer members per plan

- **Decided by the maintainer:** 1 member on Free, 3 on Pro and 15 on Team, instead of 2, 5 and 20. The API, the Billing page and the pricing page say the same.
- **Workspaces already over the limit** keep everyone. They can't invite more people until they choose a bigger plan or someone leaves.

### Iteration 147: what your app gets, live in the editor

- **Output, above the phone in Studio:** opens a panel with the result the app gets in `onComplete`, every answer with its key, type and values, and code that reads them in React Native, Swift, Kotlin or Flutter. It updates with every edit, and clicking an answer selects its question.
- **Real answers:** while the flow plays, the panel shows what is picked on the phone.
- **Copy for AI agent** puts the setup, the answers and the code in one text.
- **"May be missing"** is worked out from the flow: skip buttons, branches, optional questions and switches nobody touched. Screens nobody can reach are left out.
- **Self-review, fixed:** Studio's preview saved a switch without a key, and a permission switch, under other names than the SDKs do. Clearing a switch's key in Studio saved an empty key.
- **Not done:** the code for Swift, Kotlin and Dart was compared with the SDKs' own types, not compiled. The React Native types were compiled.

### Iteration 148: conversation history for the AI agent

- **Why:** Studio kept one chat per browser and sent it along with every flow, so the agent answered about texts from another flow. There was also no way back to an earlier chat.
- **Chats belong to a flow** and are saved in the workspace (`agent_chats`, migration 0018). The Agent tab has a History list with search, rename and delete. Only the open chat is sent with a message.
- **The old chat of a browser** isn't uploaded. It's in the list as "Your chat from before", and joins a flow's chats only when someone continues it.
- **Switching flows during a reply** no longer puts the finished flow on the canvas of the other one.
- **Privacy page:** it said chats stay in the browser. It now says what is saved, who sees it and for how long.
- **Before deploying:** apply migration 0018, and deploy the site together with the API and Studio.

### Iteration 149: brand assets

- **Why:** the maintainer wants a place in the editor for the app's logo, app icon, icons and images, so people and the AI agent can build screens with them.
- **In the editor,** Assets → Brand has a place for the logo, the logo on dark and the app icon, and takes any number of files at once. The file's name decides what each one is, and people can change it. A click adds a picture to the open screen in its own shape. It can also go behind the whole screen.
- **For the workspace:** every flow shares the list, up to 60 pictures, each with a name and a note. The pictures are ordinary uploads, so removing one from the list leaves the flows that use it alone.
- **For the agent:** `agent/brand.ts` has the list as text, marked as data and at most 5,000 characters, and a tool to look at one picture. Connecting them to the chat is a change of its own.
- **Found while testing:** "Farlight-logo.svg" counted as a logo for dark backgrounds, because "light" is in the name. Leaving a field by pressing Remove could bring the asset back, so changes now wait for each other. A Worker without D1 had no list, and now keeps it in the Durable Object.
- **Checked:** build, type check and unused-code check, all 944 tests, Studio in a browser in dark and light, and the API on Cloudflare's local runtime with and without D1.
- **Not checked:** a workspace with a region on real Cloudflare, Safari, and a real `.ico` file.

### Iteration 150: the agent's replies as formatted text

- **Why:** the Agent tab showed Markdown marks (`**`, `-`) as they are.
- **Replies** now have bold words, lists, links, code and tables, also in saved chats. While a reply arrives, half-written marks stay hidden.
- **Safe:** replies are parsed with `marked` (MIT) and drawn as React elements. HTML stays text, only web and email links open, and pictures become links, so a reply can't load anything.

### Iteration 151: fonts and text styles

- **Text section in Studio:** headings, subtexts, badges, buttons and the main button have a font, weight, size, italic, underline, strikethrough, capitals and letter spacing. The Theme tab sets one font for headings and buttons and one for all other text.
- **Font menu:** about 2,000 free Google fonts (OFL or Apache licenses, so apps may use them), each shown in its own letters, with search, kinds and keyboard control.
- **In every SDK:** the flow carries the addresses of its font files, and phones download each once. Until a font is there, people see the phone's own letters, so nothing waits. React Native apps pass `loadFont`, for example with `expo-font`.
- **MCP and the AI agent:** `find_fonts`, and fonts in the theme and element tools.
- **Self-review, fixed:** Android didn't slant fonts that have no italics, iOS cut off the edge of slanted letters, and React Native cut off the last letter of a button in a handwritten font. These only showed on a simulator.
- **Limits:** the files hold the letters of Western European languages only. Other letters show in the phone's font. Studio can't upload font files yet; own files work through the flow's `fonts`.

### Iteration 152: a missing file is never kept by a browser

- **Why:** right after a Studio deploy, a browser got Studio's page instead of the new style file, because some of Cloudflare's servers still had the old version. Files under `/assets` are cached for a year, so Studio stayed unstyled there until a forced reload. The landing page had the same problem with a cached 404.
- **Now** `worker/assets.ts` answers a missing built file with a 404 and `no-store`, for Studio, the landing page and a self-hosted Studio on Cloudflare. The Docker setup already did this right.
- **Browsers that kept a wrong page** get unstuck with the next deploy. Every built file has a new name once (a ten-character hash), and the page that names them is never cached.
- **Checked** with the three Cloudflare configs on the local runtime: existing files keep their headers and 304 answers, missing ones are a 404 with `no-store`, and no file name is the same as in the live build.
- **Not checked:** a real deploy. In the first seconds a page can still load without its styles, but the next load is right.

### Iteration 153: the AI agent uses the brand assets

- The list of a workspace's brand assets goes with every message, and the agent can look at a picture (`view_brand_asset`) before it places it. It uses the real logo instead of making one up.
- The privacy and data processing pages say that Anthropic receives the assets.

### Iteration 154: scenes people can touch

- **Why:** the maintainer asked the AI agent for a sun that sets when people tap the title, and it couldn't. No setting covered it.
- **Interactions:** things on a screen move after a tap, a long press, a swipe or an answer, with the main button, or when the screen opens. Then the flow can go to any screen. Backgrounds can have parts that move on their own, such as sky, sun and hills.
- **Everywhere:** React Native, iOS, Android, Flutter and Studio play them with the same times and curves, tested against the same cases. Studio's inspector edits them and plays them on request.
- **For the agent:** the `set_screen_interactions` tool, and advice on building scenes from parts. Twelve unusual requests are built in tests with nothing but the tools.
- **Found while testing:** a picture lying over the title caught the tap. What only shows something now lets taps through.
- **Safe:** older SDKs leave interactions out, so Studio warns when a screen can only be left through one. Typed text and sliders don't start anything.
- **Not yet:** sounds, shaking and tilting, calculated results, and rules with "more than" or "less than".

### Iteration 155: calculated results and number ranges

- **Results from answers:** a flow can work out numbers with a formula, such as a BMI, a quiz score from points per option, or yearly savings, and give each range its own words. Texts show them while people move a slider, rules branch on them, and the app gets them with the answers.
- **Number ranges in rules:** from a number up to, but not including, another. SDKs up to 0.2.0 pass over such a rule and go on to the next one.
- **Same everywhere:** the formula reader is written in TypeScript, Swift, Kotlin and Dart without dependencies, and shared test cases compare all of them, including broken formulas.
- **In Studio:** Prototype → Calculated Results, and "in range" in branching rules. Mistakes in a formula are explained there and before publishing. The Output panel lists the results.
- **For the agent:** the `set_flow_calculations` tool.
- **Checked:** all test suites, and a BMI flow in Studio's preview. **Not checked:** a real phone, and the agent with a real model.

### Iteration 156: sounds, shaking and tilting

- **Sounds:** an interaction can play one of 13 built-in sounds or an own file, once or for as long as the screen is open. The built-in ones are made by a script, so nobody else's license applies. They are served from this repo, so they only play once this is on `main`.
- **Shaking and tilting:** a shake can start an interaction, and stickers and background layers can follow the phone. All SDKs find shakes and tilts with the same numbers, tested against the same cases.
- **Per platform:** iOS and Android do it by themselves and ask people for no permission. The React Native and Flutter SDKs have no native code, so apps pass a player and a sensor. The READMEs show how.
- **Polite:** a silent phone stays silent, other apps' music goes on, the sensor is only read on screens that need it, and reduced motion switches tilting off.
- **In Studio:** sound fields, "The phone is shaken" with a button to try it, and tilt per layer and sticker. In the preview, the pointer tilts the phone.
- **Checked:** all test suites and Studio's preview. **Not checked:** how the sounds sound to a person, and shaking, tilting and sound on real phones.

### Iteration 157: iOS, Android and Flutter SDKs 0.3.0, ready to release

- **In it:** fonts and text styles, interactions, calculated results, sounds, shaking and tilting, and icons from five libraries. The changelogs say what an app has to pass for them.
- **Setup code** from the MCP tools and the AI agent says when a React Native or Flutter app has to connect a player or the sensor for its flow.
- **Not released yet.** The Android version in the install steps goes up after 0.3.0 is on Maven Central. React Native, core and MCP get 0.13.0 from the version-packages PR.

### Iteration 158: fonts by the names people know

- **Why:** the maintainer looked for a font family such as SF Pro or Times New Roman, and for a "Text Styling" label.
- **In Studio:** the section is called Text Styling and its first field Font Family. The menu names the phone's own fonts (SF Pro on iPhone, Roboto on Android, and four more) and lists Arial, Times New Roman, Georgia, Courier New, Calibri, Cambria and Comic Sans.
- **Licenses:** those seven can't be shipped with an app, so each stands for a free font with the same letter widths, such as Tinos for Times New Roman. The menu shows that name next to it.
- **MCP and the AI agent** take these names too.
- **Checked:** all tests, and searching and picking in the browser.

### Iteration 159: more phone models in the editor

- **Why:** the maintainer asked for more phones to preview on. There were five, and some sizes were wrong (the Galaxy S24 Ultra was 412 × 915; it's 384 × 832).
- **Models:** 15 iPhones, from the iPhone SE to the 18 Pro Max, and 11 Android phones from Google, Samsung and Xiaomi. New visits start on the iPhone 17 or the Pixel 11. Old links still work.
- **Real shapes:** island, notch, hole or drop, the phone's own corners, and the space it keeps free above and below. The preview used to give screens more room than phones do.
- **Menu:** headings, a small outline of each phone, and its size. Its code loads when it opens.
- **Sources:** iPhone sizes and corners come from Xcode's simulators, Pixel 9 and 10 sizes from the Android SDK. Corners, cameras and bars of Android phones are close, not exact. The Redmi Note 15 size is an estimate.
- **Left out:** the iPhone Duo, whose free space is uneven and couldn't be checked here.

### Iteration 160: Integrations, and calmer Settings

- **Integrations:** one place for Connect app, AI tools (was AI & MCP) and API keys, with what is connected right now. Older links still work.
- **AI tools:** three steps, with the key put into the setup code, and a list of what the tools did. The raw tool playground is gone: it was for developers of Kopees, not for its customers.
- **Settings:** rows in boxes. Usage is part of Billing where plans are sold. "Danger zone" became Data and privacy, and leaving or deleting the workspace moved to General.
- **MCP:** `set_studio_view` opens the new pages.

### Iteration 161: icon libraries

- **About 19,000 icons in 16 styles:** Phosphor, Material Symbols, Hugeicons' free set, Tabler and Lucide, next to the 26 built-in ones. Their licenses (MIT, ISC, Apache-2.0) allow use in customers' apps without a credit there. Remix, Solar and the paid Hugeicons styles are left out because of theirs.
- **How phones show them:** phones can't draw SVG without native code, so the API draws each icon as a PNG (`GET /v1/icons/…`) that the SDK gives the element's color. The address has the library's version, so an icon in a live flow never changes.
- **Older SDKs:** icon and button elements keep a built-in icon, `icon`, which older apps show. As a colored picture, for a sticker, a library icon works in every SDK version.
- **In Studio:** a menu with a search, libraries and styles, in Insert → Icons and in the inspector. The list only loads when the menu opens, and the Insert panel now loads on demand too, so the editor got smaller.
- **For the agent:** the `find_icons` tool.
- **Checked:** pictures from every library and style, the menu in the browser, and one flow with all libraries in the demo apps on an iPhone simulator (Swift, Flutter) and an Android emulator (Kotlin, React Native), with a broken address and an old icon. **Not checked:** a real phone, and the agent with a real model.

### Iteration 162: sign-in by email, and a new sign-in page

- **Why:** the maintainer asked for sign-in by email, a sign-in page that doesn't look empty, and emails sent through Cloudflare.
- **A code, not a password:** people get 6 digits by email and type them in. There is nothing to forget or leak, and the same verified address opens the same account as GitHub or Google.
- **Safe:** a code works once, for 10 minutes, in the browser that asked for it, and stops after 5 wrong tries. Sends are limited per inbox, per network and for the whole server. The answer never says whether an address has an account.
- **The page** follows the landing page: big type and phones on a colored stage, with another template on each visit. "Sign up" links open it as sign-up.
- **Self-hosting:** nothing changes without a mailer. `DEV_EMAIL_LOG=1` prints emails instead, to try it locally.
- **Checked:** tests against SQLite and memory, the whole sign-in in a browser on computer and phone sizes, and on Cloudflare's local runtime with D1. **Not checked:** a real email through Cloudflare, which needs the deploy.

### Iteration 163: a blog on kopees.com

- **Pages:** `/blog`, a page per post, a feed, a sitemap and `robots.txt`. Posts are Markdown files in `apps/site/blog`, built with `marked` (MIT). Each page has its address, description, picture and article data for search engines.
- **Drafts:** a post without a date shows up in development only. Without any dated post the built site has no blog and no links to it.
- **Pictures:** `npm run social --workspace=@kopees/site` draws one per post from the template screens.
- **Posts:** the store rules, dated 2026-12-30, and working offline, still a draft. Both are checked against the SDK code and the pages of Apple and Google.
- **Also:** the menu fits between 860 and 1140 pixels wide, where "Sign in" used to wrap or overlap.
- **Checked:** tests, the build with and without a dated post, and the pages at desktop and phone width.

### Iteration 164: your plan stands out in Billing

- **Asked for by the maintainer** after the first real purchase of Pro: "Your plan" was small and easy to miss.
- **Billing** now starts with the plan in a card with the blue selected ring, and the plan's column in the table has the same outline and a "Your plan" label.

### Iteration 165: a flow to try every feature on a phone

- **"Feature check"** in the iOS, Android and Flutter demo apps: video, icons and fonts, touch with sounds, tilting and shaking, a looping sound, and results. Every screen says what you should see. It lives in `scripts/feature-check.mjs` and `npm run native-data` writes it to the demos.
- **The Flutter demo** now plays video and sounds and reads the motion sensor, with `video_player`, `audioplayers` and `sensors_plus`. The SDK itself still has no plugins.
- **It found a bug:** in the native Android SDK 0.3.0, an interaction that turns or resizes a sticker swings it around the corner of the screen. Fixed for 0.3.1.
- **Checked:** every screen in the native Android and Flutter demos on an Android emulator, with touch, sounds, tilting and shaking. On an iPhone simulator only the touch screen. **Not checked:** real phones, TalkBack and VoiceOver.

### Iteration 166: an admin for the whole server

- **Why:** the maintainer asked for one place with the numbers and controls of the hosted platform, only for one account.
- **Who gets in:** the address in `ADMIN_EMAIL`, checked by the API on every request. Everyone else, and every API key, gets "Not found". Off by default, so self-hosted servers don't have it unless they want it (`docs/ADMIN.md`).
- **Pages:** overview, workspaces, people, revenue, AI agent, health and a log of what was done there. Only totals about the people who use customers' apps: no flows, chats or answers.
- **Controls:** a free plan until a date, checking a plan with Stripe, restoring a deleted workspace, revoking a key, signing someone out and pausing the AI agent. Each asks first and is logged.
- **Billing in Settings** says when a plan is given and until when.
- **Own chunk:** nobody else downloads the admin's code.
- **Checked:** tests, the pages with made-up data in a browser (dark, light, phone width), and access and every page's data on Cloudflare's local runtime with D1. **Not checked:** the real data on kopees.com, "Check with Stripe" against Stripe itself, and pausing with a real model.

### Iteration 167: payments in the admin, and marking them as refunded

- **Asked for by the maintainer:** a button on each transaction to mark it as refunded, with a note.
- **Revenue** in the admin now lists each payment of the last 12 months from Stripe. The mark and note are saved in Kopees (`0022_refunded_payments.sql`). A marked payment leaves what was received, and its plan leaves the monthly revenue until the next payment.
- **Only a mark:** it never moves money or changes a plan. That stays in Stripe.
- **Also fixed:** the text of a dialog opened from a table row ran off its side.
- **Checked:** tests, and marking and undoing with made-up payments in a browser. **Not checked:** the list against real Stripe payments.

### Iteration 168: the React Native demo catches up

- **The Expo demo** plays sounds with `expo-audio` and follows shaking and tilting with `expo-sensors`, as the README of the SDK shows. It asks for no microphone.
- **"Feature check"** is at the top of its list too, from the same file as in the native demos.
- **Android 0.3.1** is on Maven Central. A new project that installs it builds, and its sticker turns in place.
- **Bugs found on the maintainer's iPhone and in the emulator:** in the React Native SDK 0.13.0, things that move there and back didn't move at all, because React Native ends an animation as soon as the next one on the same value is planned. Each step now starts at its own time. In the demo, a looping sound played on after its screen, a video stayed paused after leaving the app, and sounds ignored silent mode once a video had played. The README's example is corrected as well.
- **Tilt and shake on the maintainer's Android phone** flickered and noticed no shake. Without `HIGH_SAMPLING_RATE_SENSORS`, `expo-sensors` gives 5 readings a second on Android 12 and newer. The demo has the permission now and the README names it. In the SDK, tilting no longer goes through React, and things glide between slow readings.
- **Checked:** every screen of Feature check in the Android emulator, with pictures of what moves. The maintainer checked it on an iPhone 16, also on silent, and tilting and shaking again on an Android phone.

### Iteration 169: the AI agent with the real model

- **Tried with real calls:** the maintainer's sunset request on Opus 5.5, and that, a boat that sails after an answer and a hidden screen on Sonnet 5.6. All passed their checks.
- **Found:** every new chat paid for the agent's fixed instructions again (about 27,000 tokens), because only the end of the chat was marked for the cache. They now have a mark of their own, so a chat that starts within five minutes of any other reads them for a tenth of the price or less.
- **Not checked:** the other evals with a real model.

### Iteration 170: a setup prompt for AI agents, and keys that stay after a refresh

- **Connect app** has a prompt for AI coding agents, one per platform, built from the same code as the steps on the page.
- **A publishable key** is filled in again after a refresh, in the browser that made it. Other browsers see which keys exist. Secret keys are never kept.
- **Checked:** tests, and in a browser against a local server. **Not checked:** each prompt with a real coding agent in a real app.

### Iteration 172: results per campaign, analytics for all of them

- **The maintainer's report:** flow starts, the screen funnel and quiz answers were on the Analytics page, but people look for them in a campaign.
- **A campaign's Results tab** has a chart over time with a line per flow, a table that compares the flows, their screen funnels next to each other, and quiz answers with a column per flow. An audience has the same funnels and answers for its own people under its verdict (`GET /v1/studio/tests/:id/counts`).
- **Analytics** adds up every campaign, draws a line for each, and compares them in a table that leads to their results. Old links to the funnel and quiz charts open Flow starts.
- **Quiz answers of an audience** weren't counted apart before, so they start at zero with this version.
- **Not yet:** a chart over time for one audience. Daily counts don't say which audience people were in.
- **Checked:** in the browser with 4,500 made-up people in three campaigns, in both interfaces and at phone width.

### Iteration 173: the launch post

- **Post:** why onboarding shouldn't wait for a store review, what Kopees does, what it doesn't do, and what it costs. Dated 2026-12-31.
- **Checked** against the code, the pricing page, the published SDKs, and the pages of Apple and Google on review times.
- **Left out of the draft:** retention figures, because the reports behind them couldn't be opened to check.
- **App Store guideline 2.5.19:** the store rules post had missed this rule from October 16, 2026, against hidden and dormant features. It's now in that post, the launch post and the landing page's answer about the stores, from Apple's own text.
- **After Iteration 172:** the launch post and the landing page say that the screen funnel is in a campaign's results, not on the Analytics page.

### Iteration 174: results by flow version

- **The maintainer's question:** what happens to the numbers when a published flow changes? Results mixed the people from before and after.
- **Counts know the flow's version** (migration 0023): the one the event says (`flowVersion`, new and optional), or the live one for SDKs that don't send it. Adding it to the counts' keys costs no extra write per person. A made-up version, or one more than 20 behind, counts as unknown.
- **Filters in Results:** one version of a flow, with the screens and quizzes it had, and dates that start on a publish day. An audience for everyone has a platform filter.
- **Older counts** get the version that was live that day. The day of a publish had two, so it stays out. Audience counts have no days, so their older ones are only under "All versions".
- **Published versions are kept** in the workspace's Durable Object, the newest 50 per flow. SQL already had them. Versions replaced before this show today's screens.
- **Not yet:** the SDKs don't send `flowVersion`, so a phone that still shows an older, saved flow counts under the live version. Iteration 180 adds it.
- **Checked:** in the browser with made-up people, also at phone width, and publishing twice on a local Worker with its Durable Object.

### Iteration 175: the last points of the speed checklist

- **Asked for by the maintainer:** a checklist of 31 speed points before launch. 11 were only partly done; this finishes what code can do.
- **API:** GitHub and Google get 8 seconds per call at sign-in, then people are sent back with a message. `GET /v1/studio/daily` has the numbers of every campaign in one answer, for the Overview and Analytics. `GET /v1/studio/drafts` takes `limit`, `offset` and `flows=0`, and is unchanged without them. 1 in 100 requests is traced in production.
- **Studio:** grey shapes while pages load. Archiving and restoring a flow shows at once and goes back if the server refuses. The Flows page shows the first 50 while it loads the rest. Every call has a time limit (30 seconds, 5 minutes for uploads). The phone, map and side panel no longer draw again for things around them.
- **Website:** WebP covers on the blog, pictures kept by browsers for a day, and the same anonymous speed report as Studio. The privacy page says so.
- **Template pictures** are WebP, together half the size. The old files stay, because existing flows use them.
- **Measured** in the editor on a processor slowed down 6 times and a slow connection: ready in 2.6 seconds, clicks and typing mostly under 50 ms, both before and after. Fewer redraws made only a small difference.
- **Found:** the editor's layout doesn't fit a phone's width. The other pages do.
- **Checked:** tests, also of the iOS and Flutter SDKs, and loading, paging, archiving, a refusal and the speed reports in a browser. **Not checked:** a real cheap Android phone, traces on Cloudflare, and the Android SDK's tests on this computer (CI runs them).

### Iteration 176: a check after the launch

- **Asked for by the maintainer:** a brief test of what's live, the open pull requests, the copy, and the files for contributors.
- **Fixed in the files:** the native SDKs and the website were missing from the security policy, the license table, the contributor guide and the issue and PR templates. The README has a picture of Studio and lists every demo. Stale numbers in the docs.
- **Fixed in Studio:** in a window about 1,024 pixels wide, the flow's name and version ran under the search button.
- **Fixed on the landing page:** it said the AI agent never publishes without asking. It can't publish at all.
- **Checked:** the public pages, also at phone width, every link in the docs, published versions against the changelogs, and editing and publishing a flow on a local server. **Not checked:** sign-in, payments and the AI agent on kopees.com, and real phones.

### Iteration 177: unusual answer keys

- **Core:** the table of quiz option words no longer shares anything with other objects, whatever a flow calls its answers. Texts with `{{ }}` are read in one pass, with the same results on 4 million random texts.
- **Publishing** (Studio, API, MCP) refuses an answer key that JavaScript uses itself, such as `constructor`, and says which screen has it. Saved flows with one still load.
- **Checked:** tests, and a local API.

### Iteration 178: emails that look like Kopees

- **Why:** the maintainer got the first real emails, and they had no branding.
- **Both emails**, the sign-in code and the invite, are now a dark card with the logo, a heading, and the code or a white button. They share one layout (`apps/api/src/emailLayout.ts`), so a new email gets the same look.
- **Works everywhere:** with pictures blocked the name shows instead of the logo. It also fits dark mode, apps that swap light and dark by themselves, small phones and plain text.
- **Private:** the logo comes from the server's own Studio, and its address is the same for everyone, so it can't tell who opened an email.
- **Checked:** tests, and pictures of each case in a browser. **Not checked:** real inboxes, which need the deploy. The sender's picture next to the emails is set outside the code.

### Iteration 179: canvas cards as wide as their phones

- **Asked for by the maintainer:** on the canvas, the card around each phone was wider than the phone.
- **Cause:** the card had no width of its own, so the header above the phone stretched it. The connection lines were drawn for the phone's width, so they started behind the card.
- **Studio:** the card is exactly as wide as the phone and its edge. The header lost the width number, which the phone menu shows. Its add and duplicate buttons show when a screen is pointed at, selected or has the focus, and always on touch screens. Long names are cut, with the whole name in a tooltip. Lines meet the dots, which were 4 px off in height too.
- **Checked:** tests, and in a browser three iPhones and three Android phones, zoom from 52% to 152%, Auto-Layout and the keyboard. **Not checked:** a real touch screen.

### Iteration 180: flow starts that were never counted

- **Reported by the maintainer,** with a Flutter app: leaving a flow after a page or two didn't raise Flow starts.
- **Cause:** all four SDKs kept events in memory until there were 5, or the flow ended. An app that was closed or restarted before that lost the start, so completion rates looked too high.
- **Fix:** a start is sent at once. React Native also sends what is waiting when the app goes to the background, as the other three did already.
- **Not a bug:** Flow starts counts people. The same `userId` counts once per flow, so testing again needs a new one.
- **Events say the flow's version** (`flowVersion`), for results by version.
- **Costs** one more small request per flow that is opened.
- **Checked:** new tests in all four SDKs, and Flutter and React Native in the iOS simulator: closing the app on the first screen no longer loses the start. **Not checked:** an Android phone or a real iPhone.

### Iteration 181: any media in the assets

- **Asked by the maintainer:** the assets only had places for a logo and pictures. People should be able to add anything, and the AI agent should be able to use it.
- **Assets:** one place for pictures, videos, Lottie animations, sounds, fonts and documents, with as many files at once as people like, also as a folder, a zip or a .lottie file. No slots to fill in. Pictures can still be marked as a logo or icon.
- **Converted in the browser:** MOV, WebM and large videos become H.264 MP4 of at most 5 MB, and WAV, OGG and so on become M4A. The code for it (152 kB) only loads when it's needed.
- **In the editor:** Lottie animations play, with a still picture made for phones. A sound can play when a screen opens, and an own font can be set for headings or all text, and is in the font menu.
- **Agent:** sees kinds, lengths and font names, opens stills of videos and animations, reads documents, searches lists that are too long for a message, and sets the team's fonts.
- **Limits that stay:** 5 MB a file (1 MB for Lottie, 200 KB for text), 500 files and 100 MB a workspace. Web pages, scripts and unknown files are refused, because an address on the API could spread them. Web fonts, design files and 3D models are refused with what to do instead, because phones can't show them.
- **Fixed on the way:** the still picture of a video could be black.
- **Checked:** tests, and in a browser with real files of each kind, including a 69 MB HEVC MOV that became 4.3 MB. The agent only with a stand-in model. The new column also on a local Cloudflare Worker with an older table. **Not checked:** Safari, Firefox and a phone.

### Iteration 182: the post about the backup flow

- **Asked for by the maintainer** after asking what people see when a flow can't load: a post that also covers security, performance and scalability.
- **The offline draft** became "What Happens When Your Remote Onboarding Can't Load?" (`remote-onboarding-fallback`), with how to set up and refresh the built-in flow.
- **Said plainly in the post:** pictures aren't part of the backup, people who stay offline aren't in the Fallback rate, a change can take a minute or more to reach everyone, and no load test was published.
- **Checked** against the four SDKs, the API and its Worker, and Cloudflare's documentation.

### Iteration 183: an Upgrade dialog at every plan limit

- **Asked for by the maintainer:** when the agent's monthly replies run out, or any other plan limit is reached, offer an upgrade right there instead of only naming Settings.
- **The dialog** says what ran out, shows only the plans that have more of it, and goes straight to Stripe's page. Someone who already pays changes the plan on Stripe's billing page. Members who can't buy see which owner to ask.
- **It opens** right after the agent's last reply and when sending another message (the message is kept), and when the server refuses a publish, campaign, traffic split, audience, invite or second free workspace. Also for a longer period in analytics, and once a month on Overview when the plan's people are used up.
- **Nothing opens** where no plan has more, such as on Team, or on servers without paid plans. The file limits are the same on every plan, so they don't offer one.
- **API:** refusals because of a plan say which limit (`planLimit`), and the agent's status says if a bigger plan has more replies (`canUpgrade`). Messages no longer suggest a bigger plan on the biggest one.
- **Checked:** tests, and in a browser with a stand-in for Stripe and for the AI model, also at phone size. **Not checked:** Safari, the light theme and a real payment.
