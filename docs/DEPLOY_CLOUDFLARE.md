# Deploying Kopees to Cloudflare (kopees.com)

> **Maintainers only.** This is how the hosted kopees.com is deployed, using `wrangler.kopees.toml`. To run Kopees on your own infrastructure, see [SELF_HOSTING.md](SELF_HOSTING.md).

| Piece | URL | Runs on |
|---|---|---|
| Studio (visual builder) | https://app.kopees.com | Static-assets Worker `kopees-studio` ([apps/studio/wrangler.kopees.toml](../apps/studio/wrangler.kopees.toml)). People who aren't signed in see the landing page at the bare address ([worker/landing.ts](../apps/studio/worker/landing.ts)) |
| Landing page | https://kopees.com | Static-assets Worker `kopees-site` ([apps/site/wrangler.kopees.toml](../apps/site/wrangler.kopees.toml)). Studio's Worker reads it, so deploy it first |
| Edge API + MCP | https://api.kopees.com (MCP at `/mcp`) | Worker `kopees-api` + Durable Object `KopeesHub` + KV `FLOWS` |
| Marketing (later) | https://kopees.com | reserved |

## How the API runs on Workers

- The Hono API runs inside **one Durable Object per workspace** (`KopeesHub`; the `default` workspace's object is named `default`). Each owns its workspace's live draft, SSE subscribers, published placements and analytics. MCP edits therefore stream to every open Studio exactly as on the Node dev server. The edge Worker picks the object from the caller's key, through D1, once the `DB` binding exists. Until then everything is `default`.
- State is saved in the Durable Object's SQLite storage and restored when it wakes. That covers the draft flow, revision, Studio view state, activity log, the last 20 undo steps, published placements, campaigns, who reached each step in the last 90 days, the lasting counts behind Analytics and campaign results, and up to 50,000 raw analytics events from before the archive was turned on. Each flow has its own draft.
- Publishing writes the placement to **KV**. `GET /v1/flows/:placement`, the request every app install makes, is answered from KV at the edge without touching the Durable Object. KV is eventually consistent, so a new publish can take up to about 60 seconds to reach every region. That is in line with the flow's own `Cache-Control: max-age=30`.
- **Auth:** everything except `/health`, `GET /v1/flows/:placement` and `POST /v1/events` requires the workspace key (`STUDIO_API_KEY`). Send it as `X-API-Key`, as `Authorization: Bearer`, or as `?key=` (the SSE stream only). If the secret is missing, the Worker returns 500 rather than falling back to a dev key.

## One-time setup

From the repo root (`npx wrangler login` first if you have not already):

```bash
# 1. KV namespace for edge flow delivery (already done: id is in apps/api/wrangler.kopees.toml).
cd apps/api && npx wrangler kv namespace create FLOWS && cd ../..

# 2. Workspace key. The current key is stored in ~/.config/kopees/studio_api_key (mode 600).
#    To rotate it: generate a new one, upload it, then re-enter it in Studio and your MCP clients.
(umask 077; openssl rand -base64 32 | tr -d '\n' > ~/.config/kopees/studio_api_key)
cd apps/api && npx wrangler secret put STUDIO_API_KEY -c wrangler.kopees.toml < ~/.config/kopees/studio_api_key && cd ../..

# 3. Deploy the API. Creates api.kopees.com (DNS record + certificate) automatically.
npm run deploy:api

# 4. Deploy the Studio (built with VITE_API_URL=https://api.kopees.com). Creates app.kopees.com.
npm run deploy:studio
```

### Accounts database (D1)

Production keeps users, sessions, workspaces and API keys in the D1 database `kopees` (binding `DB` in `apps/api/wrangler.kopees.toml`). The `default` workspace (named "Kopees Demo") holds everything that existed before accounts, so existing apps and `STUDIO_API_KEY` keep working.

```bash
cd apps/api
# Once: npx wrangler d1 create kopees   (then put the id in wrangler.kopees.toml)
# After adding a file to migrations/, apply it BEFORE deploying code that needs it:
npx wrangler d1 migrations apply kopees --remote -c wrangler.kopees.toml

# Sign-in: client IDs are [vars] in wrangler.kopees.toml; secrets are Worker secrets.
# A provider turns on when both its ID and secret are set.
npx wrangler secret put GOOGLE_CLIENT_SECRET -c wrangler.kopees.toml
npx wrangler secret put GITHUB_CLIENT_SECRET -c wrangler.kopees.toml

# Studio AI agent: off until this secret is set. Migrations 0004_agent_usage.sql and
# 0005_agent_memory.sql must be applied first, and 0018_agent_chats.sql for saved conversations. Daily limit: AGENT_DAILY_LIMIT in [vars] (default 50).
npx wrangler secret put ANTHROPIC_API_KEY -c wrangler.kopees.toml
```

**The server's admin** ([ADMIN.md](ADMIN.md)) is on for the address in `ADMIN_EMAIL` under `[vars]`. Apply `0021_admin.sql` before deploying the API: reading a plan needs it, also without an admin. The admin also needs `0022_refunded_payments.sql`.

**Sign-in codes and invites by email** go through Cloudflare Email Service, from team@kopees.com. Migrations `0006_invites.sql` and `0020_sign_in_codes.sql` must be applied before the API that uses them is deployed. Set up once:

1. Put the account on Workers Paid. The Free plan only sends to verified addresses.
2. In the dashboard, open **Compute → Email Service → Email Sending** and onboard kopees.com.
3. Deploy the API, with the `EMAIL` binding and `EMAIL_FROM` in `wrangler.kopees.toml`.

After a deploy that turns it on, sign in with an address that isn't verified in the Cloudflare account. If no code arrives, look for `sign-in email failed` in the Worker's logs, and comment out the binding and `EMAIL_FROM` to go back. Bounces and the daily sending limit are in the dashboard under **Email Sending**.

**The analytics queue and archive** have been on since 2026-12-23. They were set up once with these commands (R2 needs a payment card on the account; the Queues free plan covers about 3,300 requests with events a day):

```bash
cd apps/api
npx wrangler queues create kopees-events
npx wrangler queues create kopees-events-failed
npx wrangler r2 bucket create kopees-events
```

To turn them off, first wait until the queue is empty, then comment out the queue and bucket blocks in `wrangler.kopees.toml` and deploy the API. Each workspace's object then counts events directly. Raw events are saved as `events/<workspace>/<day>/*.ndjson`. Files named `older-…` hold events from before the archive; each workspace's object moves them there by itself.

Batches that failed every retry wait in `failed-events/`, and an hourly job counts them again. After a week it moves a batch that still fails to `uncounted-events/`. Look there if the logs say "Counting a failed batch again failed": those events are in no report.

Raw events are kept for 365 days (`EVENT_RETENTION_DAYS` under `[vars]`), or until an owner deletes them. The hourly job deletes older days for every workspace, which can't be undone, so take care when lowering it.

The Studio is a static-assets Worker rather than a Pages project: Cloudflare has merged Pages into Workers, and wrangler no longer creates new Pages projects from a monorepo.

Browsers keep the built files (`/assets/*` in Studio, `/site/*` on the landing page) for a year, because a changed file gets a new name. The landing page's pictures keep their names, so browsers keep those for a day. Requests for them run [worker/assets.ts](../apps/studio/worker/assets.ts) first. It answers a missing file with a 404 that nobody keeps, which matters in the minute after a deploy, when some of Cloudflare's servers still have the old version.

## Data regions

With `REGIONS` set, the owner of a new workspace chooses where its data is stored. It needs D1 and sign-in. Decisions and reasons are in [issue 115](https://github.com/kopees-org/kopees/issues/115).

| Choice | What Cloudflare promises |
|---|---|
| European Union (`eu`), United States (`us`) | Data is stored there and nowhere else |
| Asia-Pacific (`apac`) | A preference for the workspace's object. The other stores are the shared ones |
| Automatic | Nothing. Usually close to the person who created the workspace |

kopees.com has had all three since 2026-12-23.

**To turn it on**, for `eu` (repeat with `us`):

```bash
cd apps/api
npx wrangler kv namespace create FLOWS_EU --jurisdiction eu
npx wrangler queues create kopees-events-eu --jurisdiction eu
npx wrangler queues create kopees-events-eu-failed --jurisdiction eu
npx wrangler r2 bucket create kopees-events-eu --jurisdiction eu
npx wrangler r2 bucket create kopees-files-eu --jurisdiction eu   # uploads
```

1. Uncomment the region's bindings in the Wrangler config, add the KV id, and deploy.
2. Only then set `REGIONS = "eu,us,apac"` under `[vars]` and deploy again. A region with a missing binding isn't offered, and the logs say so.

**Never remove a region's bindings or go back to a Worker from before regions** once a workspace uses one. Its requests fail rather than put data in the wrong place. The region is part of the workspace id (`ws_eu_…`) and can't be changed.

Without `FILES_EU`, uploads are off for workspaces in that region. They never go to the shared bucket.

**What isn't in the region:** names and emails of people who sign in, workspace names, invites, key hashes and usage counts (all in the shared D1 database), copies of live flows and uploaded files cached worldwide, Cloudflare's logs, and what the AI agent sends to its model provider. Requests are handled by the nearest data center, wherever that is.

`wrangler dev` can't run `eu` or `us` workspaces: Cloudflare's local runtime has no jurisdictions.

## Later deploys

If `apps/api/migrations/` has new files, apply them first (see [Accounts database](#accounts-database-d1)). Production has everything up to `0016_daily_app_version.sql`. If a D1 backup is ever restored, delete again what was deleted after it.

```bash
npm run deploy          # API, then Studio
npm run deploy:api      # API only
npm run deploy:studio   # Studio only
```

## Check it

```bash
curl https://api.kopees.com/health
curl "https://api.kopees.com/v1/flows/main_onboarding?userId=test"
curl -i https://api.kopees.com/v1/workspace                                   # 401 without key
curl -H "X-API-Key: $KOPEES_API_KEY" https://api.kopees.com/v1/workspace      # 200
curl -H "X-API-Key: $KOPEES_API_KEY" https://api.kopees.com/v1/agent/status   # enabled: true when ANTHROPIC_API_KEY is set
```

Then open https://app.kopees.com. The Studio asks for the workspace key once and keeps it in the browser's localStorage. If a key is rejected, it asks again.

## Measure speed on your computer

```bash
npm run build
npm run lighthouse   # how fast Studio loads, against a budget
npm run load-test    # how many flow requests and events a local API handles
```

Both start their own servers and also run on every pull request. The load test refuses any address that isn't on your machine.

## Measure latency

Every API response carries a `Server-Timing` header that shows where the request spent its time inside Cloudflare:

| Entry | Means |
|---|---|
| `auth` | Resolving the key or session to a workspace (keys: memory for 30 s, then KV, then D1) |
| `kv` | Reading the published flow from the edge cache |
| `do` | The workspace's Durable Object (editing, events, KV misses) |
| `edge` | Total time inside the Worker; `desc` is the Cloudflare data centre |

```bash
node scripts/latency.mjs                                  # from your machine
KOPEES_PUBLISHABLE_KEY=kp_pub_… node scripts/latency.mjs  # add the app-with-key check
```

The **Latency** workflow (GitHub Actions → Latency → Run workflow) runs the same script from GitHub's runners, so you get a second region.

Baseline, 2026-12-20, before regional work (p50, with the server-side stage in brackets):

| Check | Dhaka (DAC) | US (IAD, GitHub runners) |
|---|---|---|
| `/health` | 75 ms (do 55) | 256 ms (do 237) |
| `GET /v1/flows/main_onboarding` (no key) | 25 ms (kv 3) | 13 ms |
| `/v1/workspace` (workspace key) | 79 ms (do 57) | n/a |

At that point `/health` and every non-flow route went through a Durable Object, and the database is in APAC. The regional steps in `docs/DELIVERABLES_AND_ACCEPTANCE.md` (Deliverable 10) target these numbers. Since R.2, `/health` is answered at the edge; `/health?deep=1` still checks the Durable Object.

### API keys at the edge

Apps check their key against a copy in KV (`apikey:<prefix>` → workspace, kind and the key's SHA-256 hash; never the key itself), so they don't wait on the D1 primary. The first request for a key reads D1 and fills KV; every 5 minutes per key, D1 is asked again in the background to update "last used" and drop keys revoked elsewhere. Revoking a key deletes its KV entry. Other locations may still accept it for up to about 90 seconds (their local KV copy, then the 30 s in-memory cache).

### D1 read replicas

The edge Worker reads sessions and API keys through the D1 Sessions API (`withSession('first-unconstrained')`), so each read goes to the nearest read replica. Writes and the Durable Objects always use the primary. A replica can lag a write by a moment, so when a replica has no session, membership or key, the Worker asks the primary once more before it turns the caller away. A brand-new sign-in, workspace or key therefore works on the very first request. Things that were just deleted can last a bit longer: a session ended at sign-out, or a key revoked a moment ago, may still be accepted for as long as the replica lags (usually under a second).

Until read replication is turned on for the database, every one of these queries goes to the primary, exactly as before. Turning it on is a database setting, not a code change:

```bash
# Dashboard: Storage & Databases → D1 → kopees → Settings → Read replication → Enable.
# Or the API (a token with D1 Edit):
curl -X PUT "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/d1/database/$D1_DATABASE_ID" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" \
  --data '{"read_replication": {"mode": "auto"}}'
# To turn it off again: {"read_replication": {"mode": "disabled"}}
```

kopees.com has had read replication on since 2026-12-20 (`npx wrangler d1 info kopees -c wrangler.kopees.toml` shows `read_replication.mode`). The latency script's checks don't read D1 (health is answered at the edge, flows come from KV, and keys are cached in KV), so they don't show this change. It speeds up Studio session checks and first-time key checks far from the primary in APAC.

Self-hosting on Node uses one SQLite file and has no replicas, so nothing changes there.

## Connecting AI agents to production

```bash
claude mcp add --transport http kopees https://api.kopees.com/mcp \
  --header "Authorization: Bearer $KOPEES_API_KEY"
```

When built for production, Studio's **MCP** tab shows the same setup for every client, with the auth header included. The stdio CLI reads `KOPEES_API_URL` and `KOPEES_API_KEY` (the old `ONBOARDKIT_*` names still work).

## Mobile SDK

Point the React Native SDK at the API:

```tsx
<OnboardingFlow apiUrl="https://api.kopees.com" placement="main_onboarding" ... />
```

## Test the Worker locally

```bash
cp apps/api/.dev.vars.example apps/api/.dev.vars
npm run dev:worker      # http://localhost:8787 inside workerd, with local DO + KV
```

`npm run dev:api` still runs the plain Node server (in-memory, no key required) for everyday Studio work.

## Known limits

- **Sign-in needs OAuth secrets.** Until a provider's secret is set, Studio stays in key mode and everyone with `STUDIO_API_KEY` edits the `default` workspace.
- **Analytics live in each workspace's Durable Object.** That is fine at launch scale. A larger store is planned as Phase 5b in [LAUNCH_PLAN.md](LAUNCH_PLAN.md).
- **The key is stored in the browser's localStorage,** so anyone with access to that browser profile can read it. Rotate it with `wrangler secret put STUDIO_API_KEY`.

## How fast Studio and the website are for real users

`npm run deploy:studio` builds Studio with `VITE_SPEED_REPORTS=1`. Each visit then sends one report to `POST /v1/studio-speed`: time to first byte, largest paint, slowest reaction and layout shift, with the page and `phone` or `computer`. It has no ids, no cookie and no workspace. Other builds send nothing. `npm run deploy:site` does the same for the landing page, pricing and the blog of kopees.com.

The API only writes it to its log. In the Cloudflare dashboard, open the `kopees-api` Worker's observability page, filter on the message `Studio speed` or `Website speed`, and look at the 75th percentile of `lcp` (good below 2,500), `inp` (below 200) and `cls` (below 0.1). Logs are kept for a few days, so note the numbers down to compare them over time.

## Where a slow request spends its time

1 in 100 requests to the API is traced (`[observability.traces]` in [wrangler.kopees.toml](../apps/api/wrangler.kopees.toml)): how long each call to the database, KV, the Durable Object and other servers took. In the Cloudflare dashboard, open the `kopees-api` Worker's observability page, then Traces. Addresses are kept without what follows the `?`, so no user ids. Each step counts towards the log events of the Cloudflare plan, so look at the usage page before raising the share.
