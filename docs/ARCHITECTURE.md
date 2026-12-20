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
| **MCP** | `packages/mcp` | 35 typed tools, plus resources and prompts, so AI agents can edit the same workspace Studio edits. Runs over stdio or HTTP. |
| **API** | `apps/api` | Hono app. Public: flow delivery and event intake. Private (workspace key): workspace editing, publishing, analytics, `/mcp`, and the Server-Sent Events stream that keeps Studio live. |
| **Studio** | `apps/studio` | Vite + React visual editor with a live phone preview that mirrors the SDK renderer. |

## The flow schema is the contract

`packages/core/src/schema.ts` is the single source of truth. Studio, the API, MCP and **every app already in users' hands** all depend on it. Two rules follow:

1. **Additive changes are safe.** A new field must have a `.default(...)` or be `.optional()`, so JSON saved before the change still parses. Tests in `packages/core` assert this.
2. **Breaking changes bump `CURRENT_SCHEMA_VERSION`.** The SDK sends its version (`?schemaVersion=N`). If a flow is newer than the SDK understands, the API answers `426`, and the SDK quietly shows its cached or bundled flow instead of failing. Old apps never see JSON they can't render.

## How a flow gets to a phone

1. **Edit.** Studio or an agent changes the live workspace. Every edit is validated against `FlowSchema` and recorded for undo.
2. **Publish.** `POST /v1/studio/placements/:placement/publish` stores a new version under a *placement*, a named slot like `main_onboarding`. A placement can hold several weighted *variants* for A/B tests.
3. **Fetch.** The SDK calls `GET /v1/flows/:placement?userId=…&schemaVersion=…`.
   - The API picks a variant by hashing the `userId`, so a user always gets the same variant.
   - It replies with an `ETag`. On the next launch the SDK sends `If-None-Match`, and an unchanged flow costs a tiny `304`.
4. **Render.** The SDK validates the payload with `FlowSchema.safeParse`, caches it, and renders it.
   - If the network takes longer than the timeout (700 ms by default) or fails, it uses the last valid cached flow.
   - If there's no cache, it uses the `fallback` flow bundled in the app.
   - Onboarding never blocks or crashes the host app.
5. **Measure.** The SDK posts funnel events (`screen_view`, answers, completion) to `POST /v1/events`. Studio shows the drop-off per screen.

## Runtimes

The same Hono app (`createApiApp` in `apps/api/src/app.ts`) runs in two places:

- **Node (local development and simple self-hosting):** `apps/api/src/server.ts`. By default, state lives in memory (`InMemoryFlowRepository`), seeded with `DEMO_FLOW`. With `DATABASE_PATH`, it uses SQLite (`SqlFlowRepository` over Node's built-in `node:sqlite`).
- **Cloudflare Workers (production at kopees.com, and self-hosting on your own Cloudflare account):** `apps/api/worker/index.ts`.
  - One Durable Object (`KopeesHub`) runs the app and saves its state to Durable Object storage.
  - Published placements are copied to **KV**, so the busiest route, `GET /v1/flows/:placement`, is answered at the edge without waking the Durable Object.

## Storage changes

The **SQL schema** lives in `apps/api/migrations/*.sql`, plain SQLite that runs on both Cloudflare D1 and `node:sqlite`. Migrations apply in file-name order and are recorded in `d1_migrations` (by `wrangler d1 migrations apply` on D1, and by `applyMigrations()` in `apps/api/src/db/sql.ts` on Node). To change the schema, add a new numbered file; never edit one that has shipped. `SqlFlowRepository` (`apps/api/src/db/sqlRepository.ts`) is scoped to one workspace, and every query filters by `workspace_id`. Both repositories must pass the shared suite in `apps/api/src/store.contract.test.ts`.


If you change the *shape* of stored data (`FlowRepositoryState`, the workspace state, or the KV value), existing production data is still in the old shape. Your PR must read both the old and the new shape (or migrate on load), and needs the `needs-migration` label. See [CONTRIBUTING.md](../CONTRIBUTING.md#storage-changes).

## Auth

- Public routes: `/health`, `GET /v1/flows/*` and `POST /v1/events`. Apps call these.
- Everything else needs the workspace key, sent as `X-API-Key` or `Authorization: Bearer`.
  - Locally it is `dev_studio_key`, and auth is off unless `REQUIRE_AUTH=1`.
  - In production it is the `STUDIO_API_KEY` secret.

Today there is one key per deployment, which suits self-hosting. Multi-team accounts are a hosted-service concern and must stay pluggable.
