# Kopees (open-source monorepo)

Server-Driven UI (SDUI) platform for mobile onboarding flows. Teams design flows in Studio, publish them over the air, and the React Native / Expo SDK renders them natively. No App Store release is needed.

## Map

| Path | What | Notes |
|---|---|---|
| `packages/core` | Zod `FlowSchema` (`schema.ts`), the deterministic flow engine (`engine.ts`), color modes, and `DEMO_FLOW` | Shared by every other package. The source of truth. |
| `packages/react-native` | `KopeesClient` (`client.ts`: ETag cache, timeout, fallback) and `<OnboardingFlow>` (`OnboardingFlow.tsx`, the native renderer) | Pure TS. No native modules. |
| `packages/ios` | Native iOS SDK in Swift: format, engine and client (`Sources/Kopees/Format`, `Client`) and the SwiftUI renderer (`UI`) | Not an npm package. `Generated/` and the test fixtures come from `npm run native-data`. See ADR 0002. |
| `packages/android` | Native Android SDK in Kotlin: format, engine, client and the Jetpack Compose renderer, in one package `com.kopees.sdk` | Not an npm package. `GeneratedData.kt` comes from `npm run native-data`; its tests use the iOS fixtures. See ADR 0002. |
| `packages/flutter` | Flutter SDK in Dart: format, engine, client (`lib/src/`) and the widgets (`lib/src/ui/`). No plugins | Not an npm package. `generated_data.dart` comes from `npm run native-data`; its tests use the iOS fixtures. See ADR 0002. |
| `packages/mcp` | MCP server: 48 tools (`engine.ts` `MCP_TOOL_DEFINITIONS`), catalog and templates (`catalog.ts`), stdio CLI and HTTP transport | |
| `apps/api` | Hono API (`src/app.ts`): `GET /v1/flows/:placement` (ETag/304, campaigns and traffic shares), `POST /v1/events`, `/mcp`, Studio SSE bridge, flow library (`flowLibrary.ts`), campaigns (`flowTests.ts`), sign-in and workspaces (`auth.ts`), Studio AI agent (`agent/`) | Runs on Node for dev and on a Cloudflare Worker + Durable Object + KV in prod (`worker/`) |
| `apps/studio` | Vite + React visual builder (`App.tsx`, `Inspector.tsx`, `PhonePreview.tsx`, `FlowCanvas.tsx`), plus Overview (`OverviewPage.tsx`), Flows (`FlowsPage.tsx`), Campaigns (`CampaignsPage.tsx`, `CampaignPage.tsx`), Analytics, Connect and Settings pages | |
| `apps/site` | The kopees.com landing page (Vite). Its playable phone uses Studio's `PhonePreview.tsx`; its pictures come from the MCP templates | Not needed for self-hosting |
| `examples/expo-demo` | Expo app that runs the SDK on real iOS and Android devices | **Not** an npm workspace. It has its own `node_modules`, and Metro maps the SDK to `packages/*/dist`. |
| `examples/ios-demo` | SwiftUI app that runs the native iOS SDK | Open the `.xcodeproj`. Don't commit a team or bundle id of your own. |
| `examples/android-demo` | Compose app that runs the native Android SDK | Built from `packages/android`: `./gradlew :demo:installRelease`. |
| `examples/flutter-demo` | Flutter app that runs the Flutter SDK | `flutter run`. Flutter writes your Apple team into the Xcode project: don't commit it. |

## Commands (run from the repo root)

```bash
npm install
npm run build        # core → mcp → react-native → api → studio → site (order matters: consumers import dist/)
npm test             # vitest: core, mcp, api, studio
npm run typecheck
npm run dev          # API + Studio together (what contributors run first)
npm run dev:api      # http://localhost:8787 (+ /mcp), listens on all interfaces
npm run dev:studio   # http://localhost:5173 (proxies /v1 and /mcp to :8787)
npm run dev:expo     # Expo dev server for examples/expo-demo (scan the QR code with Expo Go)
npm run native-data  # after a change to the schema, engine, templates or drawings: updates packages/ios, packages/android and packages/flutter (then `swift test`, `./gradlew testDebugUnitTest` and `flutter test` there)
npm run deploy       # Cloudflare: api.kopees.com + app.kopees.com. Ask before running.
```

**Standalone Android APK** (no `expo start`; JS is bundled; the demo defaults to the Hosted target, api.kopees.com). Needs JDK 17 and the Android SDK, with `JAVA_HOME` and `ANDROID_HOME` set. Run `npx expo prebuild --platform android --no-install` in `examples/expo-demo`, then revert the `android`/`ios` scripts that prebuild rewrites in its `package.json`. Then run `cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a`. The output is `android/app/build/outputs/apk/release/app-release.apk`, signed with the debug key: fine for sideloading, not for the Play Store. `android/` is gitignored.

After you edit `packages/core` or `packages/react-native`, rebuild them (`npm run build --workspace=@kopees/core`, then the RN one). The API, Studio, MCP and the Expo demo all read `dist/`.

## Invariants (do not break)

1. **Parity.** Every schema property or block exists in `core` (with a safe Zod `.default(...)` so older JSON still parses). It is rendered in `react-native/OnboardingFlow.tsx`, mirrored in Studio's `PhonePreview.tsx` and the native SDKs (`packages/ios`, `packages/android`, `packages/flutter`), editable in `Inspector.tsx`, and creatable through MCP `catalog.ts`. The `sdui-block-change` skill has the checklist.
2. **Address blocks by `block.id`.** Never use `screen.blocks[0]`.
3. **The SDK never blocks or crashes the host app.** Network: 700ms timeout by default. On failure it uses the validated cache, then the bundled `fallback` flow. Storage and analytics failures are swallowed. Every payload goes through `FlowSchema.safeParse`.
4. **The SDK stays pure TS.** No native dependencies in `packages/react-native`. Host apps inject haptics, permissions, Lottie and storage through props.
5. **Backward compatibility.** Bump `CURRENT_SCHEMA_VERSION` only for breaking schema changes. The API refuses to serve flows newer than the SDK's version, so the SDK falls back.
6. Publishing OTA (`/v1/studio/placements/:p/publish`, MCP `publish_flow_ota`), changing traffic shares, and starting, changing or ending campaigns all change what live apps show. Confirm with the user first.

## Conventions

- ESM everywhere. Relative imports use the `.js` suffix, even in `.ts` files.
- Strict TS (`noUncheckedIndexedAccess`), so handle `undefined` from index access.
- Studio UI follows `docs/STUDIO_SKILLS.md`: semantic buttons, `aria-label`s, no `transition: all`, and undo snapshots for every edit.
- Visual language: `DESIGN.md` (dark canvas, white pill CTAs, one blue accent).
- Log meaningful iterations in `progress.md` and tick `docs/DELIVERABLES_AND_ACCEPTANCE.md` (see the `verify-and-log` skill).

## Open source (read before any change)

Kopees is open source in the Supabase model: free self-hostable code, with kopees.com as the paid managed cloud. Write every change for a stranger contributor to read, run and extend.

- **Licenses:** `packages/*` and `examples/*` are Apache-2.0. `apps/*` are AGPL-3.0. Don't move code between them without asking, and don't add dependencies whose license conflicts (GPL in `packages/*`, or anything non-OSI).
- **No secrets, nothing kopees.com-only in code.** Production values live in env, Wrangler secrets or `wrangler.kopees.toml` (maintainer deploy config) or deploy scripts. A fresh clone must run with zero config (`npm install && npm run dev`).
- **Public API = promise.** The flow schema, SDK props, `GET /v1/flows`, `POST /v1/events` and MCP tool names follow semver and the invariants above. Breaking changes need a Proposal issue.
- **Every PR:** tests, a changeset (`npx changeset`) if a published `@kopees/*` package changes, docs if setup or behavior changes, and DCO sign-off (`git commit -s`).
- **Project contacts:** team@kopees.com (general), security@kopees.com (`SECURITY.md`) and conduct@kopees.com (`CODE_OF_CONDUCT.md`). They are live through Cloudflare Email Routing on kopees.com, receive-only, and forward to the maintainer's inbox. Never write the personal inbox into the repo.
- **Maintainer commit identity:** `Team Kopees <team@kopees.com>`, set in the repo-local git config. Never use a personal name, username or email.
- Contributor docs: `CONTRIBUTING.md`, `docs/ARCHITECTURE.md`, `docs/SELF_HOSTING.md`, `ROADMAP.md`, `GOVERNANCE.md`, `SECURITY.md`.

## Auth and environments

- Public routes: `/health`, `GET /v1/flows/*`, `GET /v1/files/<workspace>/<file>` (uploads), `GET /v1/icons/*` (icons as pictures), `POST /v1/events`, `POST /v1/studio-speed` (only logged). Everything else needs the workspace key (`X-API-Key` or `Authorization: Bearer`). Locally the key is `dev_studio_key`. In prod it is the `STUDIO_API_KEY` secret, also kept in `~/.config/kopees/studio_api_key`. Never print or commit it.
- Prod: https://api.kopees.com (API + `/mcp`) and https://app.kopees.com (Studio). See `docs/DEPLOY_CLOUDFLARE.md`.

## Docs

`docs/LAUNCH_PLAN.md` (the working plan: phases, steps, status, open items; read it to know what's next), `CONTRIBUTING.md`, `docs/QUICK_START.md`, `docs/BLOCKS.md` (a test compares it with the schema), `docs/ARCHITECTURE.md`, `docs/SELF_HOSTING.md`, `docs/ADMIN.md` (the server's admin), `ROADMAP.md`, `docs/GOALS_AND_OBJECTIVES.md`, `docs/DELIVERABLES_AND_ACCEPTANCE.md`, `docs/STUDIO_SKILLS.md`, `docs/DEPLOY_CLOUDFLARE.md`, `progress.md`, `examples/expo-demo/README.md` and `TESTING.md`.
