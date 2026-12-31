# Architecture

Kopees is a **server-driven UI (SDUI)** platform for mobile onboarding. You never ship onboarding screens as app code. Instead:
1. You describe the screens as **JSON** (a "flow").
2. The app downloads that JSON at runtime.
3. The SDK renders it with native components.

Changing onboarding becomes a publish, not an App Store release.

```mermaid
flowchart LR
  subgraph Authoring
    S[Studio<br/>apps/studio] -- edits --> W[(Live workspace)]
    A[AI agents] -- MCP tools --> M[/mcp endpoint<br/>packages/mcp/]
    M --> W
  end
  subgraph Server["API (apps/api)"]
    W -- publish --> P[(Published placements)]
    P --> F["GET /v1/flows/:placement<br/>ETag · A/B bucketing"]
    E["POST /v1/events"] --> AN[(Analytics)]
  end
  subgraph App["Your mobile app"]
    SDK["@kopees/react-native"] -- fetch, ≤700 ms --> F
    SDK -- funnel events --> E
    SDK -. offline .-> C[(Cached flow)] -. none .-> FB[Bundled fallback]
  end
  CORE["@kopees/core<br/>FlowSchema + engine"] -. shared by all .- S & M & F & SDK
```

## The pieces

| Piece | Path | Responsibility |
|---|---|---|
| **Core** | `packages/core` | `FlowSchema` (Zod) defines what a flow is: screens, blocks, theme, transitions, variants. It also holds the deterministic engine (navigation, conditions, `{{variable}}` interpolation, graph validation) and `DEMO_FLOW`. Every other piece imports it. |
| **SDK** | `packages/react-native` | `KopeesClient` fetches and caches flows. `<OnboardingFlow>` renders them with React Native primitives and runs the engine on the device. |
| **Native SDKs** | `packages/ios`, `packages/android`, `packages/flutter` | The same in Swift, Kotlin and Dart, for apps without React Native. The flow format, the drawings and their test cases are generated from `packages/core` ([ADR 0002](adr/0002-native-sdks.md)). |
| **MCP** | `packages/mcp` | 48 typed tools, plus resources and prompts, so AI agents can edit the same workspace Studio edits. Runs over stdio or HTTP. |
| **API** | `apps/api` | Hono app. Public: flow delivery and event intake. Private (workspace key): workspace editing, the flow library, publishing, traffic, campaigns, analytics, `/mcp`, `/v1/agent/*` (built-in Studio AI agent), and the Server-Sent Events stream that keeps Studio live. |
| **Studio** | `apps/studio` | Vite + React visual editor with a live phone preview that mirrors the SDK renderer. |

## Studio AI agent data flow

When `ANTHROPIC_API_KEY` is configured, Studio exposes an **Agent** tab backed by `apps/api/src/agent/`:

```mermaid
flowchart LR
  U["Studio Agent tab"] -- "1. PUT /v1/workspace (latest draft)" --> LIVE[("LiveWorkspaceService")]
  U -- "2. POST /v1/agent/chat (SSE)" --> LOOP["runAgentTurn"]
  LOOP -- "messages.stream (cached tools + prompt)" --> CLAUDE["Anthropic API"]
  LOOP -- "executeMcpTool (no publish, traffic, campaigns, undo or paywall)" --> LIVE
  LOOP -- "memory_20250818" --> MEM[("D1 / SQLite agent_memory")]
  U -- "GET/PUT/PATCH/DELETE /v1/agent/chats" --> CHATS[("D1 / SQLite agent_chats")]
  LOOP -- "quota and tokens" --> USAGE[("D1 / SQLite agent_usage")]
  LOOP -- "SSE: text, tool_call, tool_result, flow, done" --> U
```

- **Shared tool executor:** the agent converts `MCP_TOOL_DEFINITIONS` to sorted, cache-stable Claude tools (`tools.ts`), excluding `publish_flow_ota`, the flow library, traffic and campaign tools, `undo_last_change`, `redo_last_change`, and legacy `paywall_handoff` creation. Tool outputs are compacted (`compact.ts`) and `validate_flow` includes `validateFlowGraph` issues (`publishReady`).
- **In-band canvas sync & per-screen review:** after each mutating tool call (and on `done`), `/v1/agent/chat` streams the updated `flow` directly to Studio so the canvas never goes stale even if the separate workspace `EventSource` reconnects. Studio pauses outbound `PUT /v1/workspace` sync while a turn is running, collapses the turn into one undo step, and diffs changed screens so the user can accept, decline, or request follow-up edits per screen.
- **Attachments & workspace memory:** users can attach images, PDFs or text files (validated in `attachments.ts`, sent before the prompt text). Persistent workspace notes live in `agent_memory` (D1 or SQLite) behind Claude's `memory_20250818` tool and can be inspected or cleared via `GET`/`DELETE /v1/agent/memory`.
- **Saved conversations:** Studio saves each chat to `agent_chats` (`chats.ts`), grouped by flow (draft) and shared by the workspace, and lists them under History in the Agent tab. Only the open chat is sent with a message, so what was said about one flow never reaches another. The 200 newest chats of a flow are kept. Attached files are not saved, only their names. Workspaces with a data region keep chats in their Durable Object, like the notes.
- **Limits & isolation:** turns run inside each workspace's Durable Object (one concurrent turn per workspace; `409` if busy), with per-turn tool/model/time limits and a per-workspace daily quota in `agent_usage` (`429` at limit; turns that fail before reaching the model are refunded).

## The flow schema is the contract

`packages/core/src/schema.ts` is the single source of truth. Studio, the API, MCP and **every app already in users' hands** all depend on it. Two rules follow:

1. **Additive changes are safe.** A new field must have a `.default(...)` or be `.optional()`, so JSON saved before the change still parses. Tests in `packages/core` assert this.
2. **Breaking changes bump `CURRENT_SCHEMA_VERSION`.** The SDK sends its version (`?schemaVersion=N`). If a flow is newer than the SDK understands, the API answers `426`, and the SDK quietly shows its cached or bundled flow instead of failing. Old apps never see JSON they can't render.

## How a flow gets to a phone

1. **Edit.** A workspace holds many flows, each with its own draft and undo history (`apps/api/src/flowLibrary.ts`). Studio or an agent changes one draft. Every edit is validated against `FlowSchema` and recorded for undo.
2. **Publish.** `POST /v1/studio/placements/:placement/publish` stores a new version under a *placement*, a named slot like `main_onboarding`. A placement can hold many flows, each in its own *variant* slot with a share of users. The library keeps two flows from sharing a slot. Publishing keeps each variant's share of users. `PUT /v1/studio/placements/:placement/traffic` sets the shares, with an optional separate split for iOS and Android.
3. **Fetch.** The SDK calls `GET /v1/flows/:placement?userId=…&schemaVersion=…`.
   - The API picks a flow (`chooseVariant` in core). The first running *campaign* for the caller's platform decides, or the placement's own split when there is none.
   - Within a split it hashes the `userId`, so the same user gets the same flow.
   - In Studio, a *campaign* is a placement with a name, and what the API and the SDK call campaigns are its *audiences* (`apps/api/src/campaigns.ts`). "Everyone else" is the placement's own split.
   - One flow can be used on several placements. The extra ones are linked to the flow's own variant (`flow_links`), and every publish updates all of them (`publishEverywhere`).
   - When a split changes, people keep the flow they have: the SDK's `ETag` says which flow and campaign that was, so nothing about people is stored. They move only when that flow gets no users, an earlier campaign takes them, or their campaign ends.
   - It replies with an `ETag`. On the next launch the SDK sends `If-None-Match`, and an unchanged flow costs a tiny `304`.
4. **Render.** The SDK validates the payload with `FlowSchema.safeParse`, caches it, and renders it.
   - If the network takes longer than the timeout (700 ms by default) or fails, it uses the last valid cached flow.
   - If there's no cache, it uses the `fallback` flow bundled in the app.
   - Onboarding never blocks or crashes the host app.
5. **Measure.** The SDK posts funnel events (`screen_viewed`, answers, completion) to `POST /v1/events`, with the `campaignId` that chose the flow.
   - On Cloudflare, an optional queue takes the events first. A consumer counts them in the workspace's Durable Object and archives the raw ones to R2 (`apps/api/src/eventPipeline.ts`, [ADR 0001](adr/0001-analytics-store.md)).
   - The API counts people per flow, step, platform, campaign and UTC day (`apps/api/src/funnel.ts`). Counts per day also know the app version, for up to 20 versions per placement and day. Counts per day and per campaign also know the version of the flow: the one in the event (`flowVersion`), or the live one when the SDK doesn't send it. Every published version is kept (the newest 50 per flow on Cloudflare), so Studio can show the screens an older version had. These counts stay after old raw events are dropped. Publishes and changes to splits and audiences are noted per day too, and the charts mark them.
   - Studio's Analytics and Campaigns pages read the counts.
6. **Check in.** Every flow fetch and event batch from the SDK leaves a *heartbeat* (`apps/api/src/sdkHealth.ts`): the SDK version, the OS, the app version and the HTTP status it got, with no user or device ids.
   - Heartbeats fold into one row per placement, SDK, platform and app version (`sdk_installs`).
   - Writes are throttled to one every 10 seconds per row, except when something visible changes.
   - Changes go to Studio over the workspace SSE stream as `sdk_heartbeat` events. That powers the live **Connect app** page.
   - SDK 0.4+ identifies itself with `X-Kopees-SDK`. Older SDKs are recognised by their request shape.

## Runtimes

The same Hono app (`createApiApp` in `apps/api/src/app.ts`) runs in two places:

- **Node (local development and simple self-hosting):** `apps/api/src/server.ts`. By default, state lives in memory (`InMemoryFlowRepository`), seeded with `DEMO_FLOW`. With `DATABASE_PATH`, it uses SQLite (`SqlFlowRepository` over Node's built-in `node:sqlite`).
- **Cloudflare Workers (production at kopees.com, and self-hosting on your own Cloudflare account):** `apps/api/worker/index.ts`.
  - Each workspace has its own Durable Object (`KopeesHub`). It runs the app for that workspace only, and saves its state to its own storage.
  - The edge Worker resolves the caller's key to a workspace through D1 (verified keys are cached per isolate for 30 s), then forwards the request to that workspace's object.
    - The edge sets `X-Kopees-Workspace-Id` itself, overwriting anything the client sent.
    - The object binds to its workspace on first use. It re-checks the key, and answers 404 to a key from any other workspace.
  - Without a D1 binding (`DB`), every request goes to `default`, as on a single-workspace server.
  - Published placements are copied to **KV**, keyed per workspace, so the busiest route, `GET /v1/flows/:placement`, is answered at the edge without waking the object. Keys are `ws:<id>:placement:<name>`, while `default` keeps its original `placement:<name>` keys.
  - Heartbeats from that edge path reach the workspace's object over RPC (`KopeesHub.recordSdkHeartbeat`), after the response is sent. Each isolate forwards an unchanged heartbeat at most every 30 seconds.

## Data regions

On Cloudflare, a workspace can be tied to a region (`apps/api/src/regions.ts`). The region is part of its id, such as `ws_eu_…`, so the Worker, the queue consumer and the hourly job all find the right Durable Object, KV namespace, queue and bucket without a lookup (`storesFor` and `hubFor` in `worker/index.ts`). A missing binding is an error, never a fallback to the shared stores. Any new store that holds workspace data must go through `storesFor`. Uploads are the one that's optional: without a region's bucket, `filesFor` turns them off there.

**Uploads** (`apps/api/src/files.ts`): pictures, videos, Lottie animations, sounds, fonts and documents in R2, in a folder on Node, or in memory. A file's name is made from its content, so its address can be cached forever. Phones load it without a key at `GET /v1/files/<workspace>/<file>`. Documents (PDF and text) are the exception: only the Studio agent reads them, so they have no public address. The API knows a file by its content, takes the scripts out of animations, and refuses what it doesn't know. Studio makes files ready before uploading (`apps/studio/src/uploads.ts`): it shrinks pictures, removes the place and camera saved in photos, turns SVG into a picture, and converts videos to small H.264 and sounds to AAC in the browser (`convertMedia.ts`, with mediabunny). `unpack.ts` opens folders, zip and .lottie files.

**Icons** (`apps/api/src/icons.ts`): phones can't draw SVG without native code, so the API draws the icons of five open-source libraries as PNGs at `GET /v1/icons/<library>@<version>/<style>/<name>/shape.png`. It reads the SVG from jsDelivr and only draws names in the list of `@kopees/core/icons`, which `scripts/icon-list.mjs` makes. An address never changes what it shows, so it's cached forever.

**Brand assets** (`apps/api/src/brand.ts`): which of those files the team works with, each with a name and a note. A picture can be the logo, the app icon and so on. Videos and animations also keep a still picture, and fonts their family and weight, in the `details` column. They belong to the workspace, so every flow shares them. `GET /v1/brand` lists them, `PUT` and `DELETE /v1/brand/<file>` change them, and the `brand_assets` table holds them (in the workspace's Durable Object when it has a region or there is no D1). Studio shows them in the editor under Assets (`apps/studio/src/brandAssets.ts`, `apps/studio/src/shell/BrandSection.tsx`). `apps/api/src/agent/brand.ts` has what the Studio agent needs: the list for each message, and tools to open a file, search all of them, and use one of the team's fonts.

## Storage changes

The **SQL schema** lives in `apps/api/migrations/*.sql`, plain SQLite that runs on both Cloudflare D1 and `node:sqlite`. Migrations apply in file-name order and are recorded in `d1_migrations` (by `wrangler d1 migrations apply` on D1, and by `applyMigrations()` in `apps/api/src/db/sql.ts` on Node). To change the schema, add a new numbered file; never edit one that has shipped. `SqlFlowRepository` (`apps/api/src/db/sqlRepository.ts`) is scoped to one workspace, and every query filters by `workspace_id`. Both repositories must pass the shared suite in `apps/api/src/store.contract.test.ts`.


If you change the *shape* of stored data (`FlowRepositoryState`, the workspace state, or the KV value), existing production data is still in the old shape. Your PR must read both the old and the new shape (or migrate on load), and needs the `needs-migration` label. See [CONTRIBUTING.md](../CONTRIBUTING.md#storage-changes).

## Auth and workspaces

Data belongs to a **workspace**. A self-hosted server is one workspace, `default`. The caller's key decides which workspace a request reads and writes (`apps/api/src/tenancy.ts`):

| Key | Workspace | Allowed |
|---|---|---|
| none | `default` | Public routes. Private routes too in local dev (auth off unless `REQUIRE_AUTH=1`). |
| `STUDIO_API_KEY` (locally `dev_studio_key`) | `default` | Everything |
| `kp_sec_…` secret key | the key's workspace | Everything |
| `kp_pub_…` publishable key | the key's workspace | Public routes only (`403` elsewhere) |
| session cookie (signed in with GitHub/Google) | one of the user's workspaces (`X-Kopees-Workspace`, or their first) | Everything a secret key can, in that workspace. Writes need Studio's `Origin` (CSRF guard). |
| unknown or revoked `kp_…` key | none | `401` |

- Public routes are `/health`, `GET /v1/flows/*` and `POST /v1/events`; apps call these. Keys go in `X-API-Key` or `Authorization: Bearer`.
- Keys are stored as SHA-256 hashes (`apps/api/src/keys.ts`, `db/sqlKeyStore.ts`). The first 16 characters are a public lookup id. Verified keys are cached for 30 seconds per process.
- `WorkspaceRouter` lazily creates each workspace's services: its repository, live draft and SDK health monitor. Every SQL query filters by `workspace_id`, and `apps/api/src/tenancy.test.ts` proves one workspace can't read another's flows, analytics or keys.
- Key creation and revocation are written to `audit_log`.
- Sign-in (`apps/api/src/auth.ts`, `db/sqlAuthStore.ts`) uses the OAuth authorization-code flow: GitHub, and Google with PKCE. The `state` is held in a 10-minute HttpOnly cookie. With a mailer, people can also sign in with a 6-digit code by email (`emailSignIn.ts`): it's tied to a cookie in the browser that asked for it, and tries and sends are counted in the database. Only verified emails are accepted, and one email is one user however they sign in. The first sign-in creates the user's workspace with them as owner.
  - Sessions are random 256-bit tokens in an HttpOnly, `SameSite=Lax` cookie (`__Host-` on HTTPS). Only the SHA-256 hash is stored, and sessions last 30 days.
  - CORS allows cookies only from `STUDIO_URL`.
  - On Cloudflare, the edge resolves the session to a workspace through D1, and that workspace's object re-checks it.
- Keyless requests keep going to `default`, so existing apps and the zero-config dev setup work unchanged.
- **Deleting one app user** (`apps/api/src/deletePerson.ts`): their events and their place on the list of who was counted go at once. Archive files hold many people, so the workspace's Durable Object rewrites them in the background with alarms, 100 at a time. Batches that arrived before the request are dropped when they're counted. A second pass 8 days later catches what was still on its way, since a failed batch is retried for a week, and then the id is forgotten too.
- **Deleting a workspace** (`apps/api/src/erase.ts`): its rows move from `memberships` to `closed_memberships`, so every access check fails by itself, and its keys stop verifying. Restoring moves them back. When `erase_at` has passed, the hourly job deletes its KV entries, uploads, archived events and Durable Object storage, and its D1 rows last, so a run that stops halfway is repeated. The object keeps only an `erased_at` marker, so an event that arrives late is dropped instead of starting it again.
- On Cloudflare, workspaces and keys live in D1, and each workspace has its own Durable Object (see Runtimes). Without a D1 binding, `/v1/keys` answers `501` there.
