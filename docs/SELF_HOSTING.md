# Self-hosting Kopees

You can run Kopees yourself, without kopees.com. You need two parts:
- the **API**, which your app and Studio talk to, and
- **Studio**, a static web app.

Pick a setup:

| Option | Best for | Data persistence |
|---|---|---|
| [A. Node](#a-node) | Trying it out, internal tools | ✅ SQLite with `DATABASE_PATH` (otherwise in memory) |
| [B. Docker](#b-docker) | Running on your own server or VM | ✅ SQLite on a Docker volume |
| [C. Your own Cloudflare account](#c-your-own-cloudflare-account) | Production. Same stack as kopees.com. | ✅ Durable Object storage + KV at the edge |


## Before you start: the workspace key

Private API routes (editing, publishing, `/mcp`) are protected by one **workspace key**. Generate a long random one:

```bash
openssl rand -hex 32
```

Keep it secret. Anyone with it can change what your apps show. You'll enter it in Studio once, and Studio stores it in that browser.

Your mobile apps **don't** need the key: `GET /v1/flows/*` and `POST /v1/events` are public. Once the API is running you can also create separate, revocable keys, see [API keys](#api-keys).

## A. Node

Requires Node.js 22+.

```bash
git clone https://github.com/kopees-org/kopees.git && cd kopees
npm install

# API: build, then run with auth on
VITE_API_URL=https://api.example.com npm run build
PORT=8787 REQUIRE_AUTH=1 STUDIO_API_KEY=<your-key> DATABASE_PATH=./data/kopees.db node apps/api/dist/server.js
```

Studio is now static files in `apps/studio/dist`. Serve them with any static host (nginx, Caddy, S3, Netlify, and so on) using single-page-app fallback to `index.html`. `VITE_API_URL` is baked in at build time and must be the URL your **browser** uses to reach the API.

`DATABASE_PATH` keeps published flows and analytics in a SQLite file. The schema is created and upgraded automatically on start (from `apps/api/migrations`). Pictures and animations uploaded in Studio go to a `files` folder next to it, or to `FILES_PATH`. Back up both. Without `DATABASE_PATH`, data lives in memory and is lost on restart. Drafts always live in memory on Node, so publish a flow before you restart to keep its changes.

Run the Node process under a process manager (systemd, pm2) and put HTTPS in front of it (Caddy or nginx).

## B. Docker

Requires Docker with Compose.

```bash
git clone https://github.com/kopees-org/kopees.git && cd kopees
cp .env.example .env          # set STUDIO_API_KEY
docker compose up --build
```

- API: http://localhost:8787
- Studio: http://localhost:8080. Enter your key when asked.

On a server, set `VITE_API_URL` to your public API URL before building, for example `VITE_API_URL=https://api.example.com docker compose up --build`. You can also build the images separately:

```bash
docker build --target api    -t kopees-api .
docker build --target studio -t kopees-studio --build-arg VITE_API_URL=https://api.example.com .
```

## C. Your own Cloudflare account

This is how kopees.com runs:
- **The API** is a Worker plus one Durable Object per workspace, which holds that workspace's live draft, published flows and analytics, saved durably.
- **KV** serves published flows at the edge.
- **Studio** is a static-assets Worker. A few lines of code run for `/assets/*`, so that a missing file is never cached.

The Workers free plan is enough to start.

```bash
git clone https://github.com/kopees-org/kopees.git && cd kopees
npm install
npx wrangler login

# 1. Create the KV namespace, then paste the printed id into apps/api/wrangler.toml
cd apps/api && npx wrangler kv namespace create FLOWS

# 2. Set your workspace key as a secret
npx wrangler secret put STUDIO_API_KEY
cd ../..

# 3. Build and deploy the API. It prints a URL like https://kopees-api.<you>.workers.dev
npm run build && (cd apps/api && npx wrangler deploy)

# 4. Build Studio against that URL, then deploy it
VITE_API_URL=https://kopees-api.<you>.workers.dev npm run build --workspace=@kopees/studio
(cd apps/studio && npx wrangler deploy)
```

**API keys and several workspaces (optional):** create a D1 database and uncomment the `[[d1_databases]]` block in `apps/api/wrangler.toml`:

```bash
cd apps/api
npx wrangler d1 create kopees                      # paste the printed id into wrangler.toml
npx wrangler d1 migrations apply kopees --remote   # creates the tables
npx wrangler deploy
```

Without D1 the API serves one workspace and needs no database. With it, `/v1/keys` works, and each workspace gets its own Durable Object.

**Analytics queue and archive (optional):** by default each workspace's Durable Object counts events directly. For busy apps, create two queues and an R2 bucket, uncomment their blocks in `apps/api/wrangler.toml` and deploy again. Requests are then answered faster under load, failed batches are retried and later counted by an hourly job, and every raw event is kept in R2 as `events/<workspace>/<day>/*.ndjson`. Events an object already stored are moved there too.

```bash
cd apps/api
npx wrangler queues create kopees-events
npx wrangler queues create kopees-events-failed
npx wrangler r2 bucket create kopees-events
```

**Uploads (optional):** to let people upload pictures and animations in Studio, create an R2 bucket with `npx wrangler r2 bucket create kopees-files`, uncomment its block in `apps/api/wrangler.toml` and deploy again. Without it, Studio only takes the address of a picture hosted somewhere else.

**Custom domains:** uncomment `routes` in `apps/api/wrangler.toml` and `apps/studio/wrangler.toml`. Use a domain that's on your Cloudflare account.

> `wrangler.kopees.toml` files are the kopees.com production configs. Self-hosters can ignore them.

## Point your app at your API

```tsx
<OnboardingFlow apiUrl="https://api.example.com" placement="main_onboarding" userId={user.id} fallback={MY_FLOW} onComplete={...} />
```

For AI agents, use `https://api.example.com/mcp` with the header `Authorization: Bearer <your-key>`, or run:

```bash
npx -y @kopees/mcp --api-url https://api.example.com --api-key <your-key>
```

## API keys

`STUDIO_API_KEY` is the master key of your server's single workspace, `default`. You can also create separate keys and revoke them one by one:

| Kind | Looks like | Can do | Where it goes |
|---|---|---|---|
| **Secret** | `kp_sec_…` | Everything: Studio, MCP, publishing, managing keys | Servers, CI, your laptop. Never in an app. |
| **Publishable** | `kp_pub_…` | Read published flows and send analytics only | Inside your mobile app (`publishableKey` prop) |

Create a publishable key in Studio under **Connect app**, or with any secret key:

```bash
curl -X POST https://api.example.com/v1/keys \
  -H "X-API-Key: $STUDIO_API_KEY" -H 'Content-Type: application/json' \
  -d '{"kind": "publishable", "name": "iOS app"}'
# The full key is in the response once. Only its SHA-256 hash is stored.

curl https://api.example.com/v1/keys -H "X-API-Key: $STUDIO_API_KEY"                    # list
curl -X DELETE https://api.example.com/v1/keys/<id> -H "X-API-Key: $STUDIO_API_KEY"     # revoke
```

- On a single-workspace server, apps work **without** a key. A key just lets you see which app a request came from, and lock out a leaked one.
- An unknown or revoked `kp_…` key gets `401`, and a publishable key used on a private route gets `403`. The SDK falls back to its cached or bundled flow, as always.
- Revoking takes effect at once on the instance that handled it, and within 30 seconds everywhere else (verified keys are cached briefly).
- Keys are stored with your data: in SQLite with `DATABASE_PATH`, and in memory otherwise (lost on restart). On your own Cloudflare account they live in D1 ([setup](#c-your-own-cloudflare-account)); without a D1 binding, `/v1/keys` answers `501`.

## Sign-in with GitHub, Google or email (optional)

The workspace key is all a single-team server needs. To let people sign in with their own accounts, register an OAuth app with GitHub, Google or both, and give the API its client id and secret. Each person who signs in gets their own workspace.

| Provider | Where | Callback URL |
|---|---|---|
| GitHub | Settings → Developer settings → OAuth Apps → New | `<API origin>/v1/auth/github/callback` |
| Google | Google Cloud console → APIs & Services → Credentials → OAuth client ID (Web application) | `<API origin>/v1/auth/google/callback` |

```bash
GITHUB_CLIENT_ID=…  GITHUB_CLIENT_SECRET=…
GOOGLE_CLIENT_ID=…  GOOGLE_CLIENT_SECRET=…
AUTH_BASE_URL=https://api.example.com   # the API origin browsers use (redirect URIs)
STUDIO_URL=https://studio.example.com   # where people land after signing in; allowed to send cookies
```

- **Locally**, put these in `.env.local` at the repo root (it's gitignored, and `npm run dev` loads it). Use `http://localhost:5173` as the origin in the callback URLs: Studio's dev server proxies `/v1` to the API.
- **On Cloudflare**, sign-in needs the D1 database (see [C](#c-your-own-cloudflare-account)). Put the client ids, `AUTH_BASE_URL` and `STUDIO_URL` under `[vars]` in `wrangler.toml`, and the secrets in with `npx wrangler secret put GITHUB_CLIENT_SECRET`.
- **By email:** people type their address, get a 6-digit code and enter it. There are no passwords. It turns on by itself when the server can send email, with or without GitHub and Google.
  - On Cloudflare that takes [Email Service](https://developers.cloudflare.com/email-service/) and D1. Onboard a sending domain, then add the `EMAIL` binding and `EMAIL_FROM` (see the comments in `wrangler.toml`). Sending to any address needs the Workers Paid plan. Apply migration `0020_sign_in_codes.sql` first.
  - The logo in the emails comes from your Studio (`/email-logo.png` at `STUDIO_URL`), so Studio must be reachable from the internet. Where it isn't, people see the name instead. To use your own, replace `apps/studio/public/email-logo.png` (414 × 132 pixels) and build Studio.
  - The Node server can't send email yet, so it offers GitHub, Google and the workspace key. To try email sign-in on your own computer, set `DEV_EMAIL_LOG=1` in `.env.local`: the code is printed in the API's output.
  - A code works once, for 10 minutes, in the browser that asked for it, and stops after 5 wrong tries. One inbox gets at most 5 codes an hour and 20 a day, and the server sends at most 2,000 a day. The answer never says whether an address has an account.
  - The same verified address opens the same account, however someone signs in.
- Sessions are HttpOnly cookies that last 30 days, and only a hash of each token is stored. Only verified email addresses are accepted.
- With sign-in on, Studio opens on a sign-in screen. The account menu (top right) switches workspaces, manages API keys and signs out. **Use a workspace key instead** on the sign-in screen keeps the old key-based login, and is remembered in that browser.
- Studio and the API must share a site (for example `studio.example.com` and `api.example.com`), because the session cookie is `SameSite=Lax`.
- On first sign-in, the owner of a new workspace gets a short setup: workspace name, app name and platforms, what they'll build first, and where to start (templates, editor or connecting an app). It can be skipped. It's saved with `PATCH /v1/auth/workspaces/:id` (owners and admins), and applying migration `0003_workspace_setup` is required before upgrading.
- **More workspaces:** signed-in people can create one for each app or brand from the account menu or **Settings → General** (`POST /v1/auth/workspaces`, session only). Nothing in it is live until someone publishes. One person can own up to 20. With only a workspace key there is one workspace.
- **Deleting one app user's data:** when someone asks your company to, an owner enters their `userId` in **Settings → Data and privacy** (`DELETE /v1/studio/people` with `{"userId": "…"}`; without sign-in, the server's own key can do it, but keys made in Studio can't). The totals stay. With the event archive on Cloudflare, copies there are gone within 9 days, and the answer says when. Delete the person in your app first, or it goes on sending events.
- **Deleting:** an owner deletes a workspace in **Settings → General** by typing its name. It closes within a minute or two, and an owner can restore it for 7 days in **Settings → Your account**. After that an hourly job erases everything it had. Anyone can delete their account there too, which also erases the workspaces only they are in. Your database backups still contain what was deleted before them. On Cloudflare the job needs the `[triggers]` block in `wrangler.toml`; the Node server runs it by itself.
- Studio's **Share** button lists the people in the workspace (`GET /v1/auth/workspaces/:id/members`, any member, session only). Without sign-in it explains that everyone with the workspace key shares one workspace.
- **Invites:** owners and admins can invite people by email from **Share**, as an admin or a member. An invite works once, for 7 days, and only for someone who signs in with that verified address. A workspace can create 50 a day. Only a hash of each token is stored.
  - Without a mailer (the default, and always on Node), Studio shows an invite link for you to send.
  - On Cloudflare, invites go out by email once sign-in by email is set up (above). If a send fails, Studio falls back to the link.
  - On D1, apply migration `0006_invites.sql` before upgrading. Node applies it on start.

## Several flows, splits and campaigns

These work on every setup, with no configuration:

- **Flows:** Studio's **Flows** page lists every flow in the workspace, each with its own draft. Folders keep them sorted, for example one per app.
- **Campaigns** decide who sees which flow. A campaign is one placement with a name. Add flows to it and share its people between them by percentage, with separate splits for iOS and Android if you want them. Audiences give people on one platform their own flows, checked in order, and compare them fairly.
- **Analytics** shows starts, completions and the drop-off per screen by day. Raw events are kept for 90 days with SQLite, and up to 50,000 of them in memory or per workspace on Cloudflare (or all of them, with the archive in [C](#c-your-own-cloudflare-account)). The counts are kept after that. `EVENT_RETENTION_DAYS` changes how long. An owner can delete all of a workspace's raw events under **Settings → Danger zone**; the totals stay.

## Studio AI agent (optional)

Studio includes a built-in AI assistant (the **Agent** tab in the right panel) that edits the live draft using the same tools as `/mcp`. Without an Anthropic key, the agent is off (`GET /v1/agent/status` returns `{ enabled: false }`), Studio hides the Agent tab, and a fresh clone still runs with zero config.

To turn it on, set `ANTHROPIC_API_KEY`:

- **Locally:** add `ANTHROPIC_API_KEY=sk-ant-…` to `.env.local` (gitignored; `npm run dev` loads it).
- **Node / Docker:** pass `ANTHROPIC_API_KEY` in the API container or process environment.
- **Cloudflare:** `cd apps/api && npx wrangler secret put ANTHROPIC_API_KEY` (and apply migrations `0004_agent_usage.sql`, `0005_agent_memory.sql` and `0018_agent_chats.sql` if using D1).

Optional tuning:
- `AGENT_DAILY_LIMIT`: replies per workspace per UTC day (default `50`). A reply that never reaches the model is returned to the quota.
- `AGENT_MODEL` / `AGENT_EFFORT`: Claude model ID and effort level (`low` | `medium` | `high` | `xhigh` | `max`; defaults `claude-opus-5-5`, `medium`).

Safety defaults: the agent cannot publish live, split users or change campaigns (those tools are excluded), cannot create legacy `paywall_handoff` blocks, collapses each reply into one Studio Undo step, and lets you accept, decline, or request follow-up edits per screen. Workspace memory notes live under `/memories` in SQLite (`DATABASE_PATH`) or D1 and can be viewed or cleared in Studio's **Memory** panel.

## Paid plans

There are none on your server, and no limits from one. Only a server that sells plans itself needs [PAYMENTS.md](PAYMENTS.md).

## Check that your app is connected

Open **Connect app** in Studio, then launch your app. Each app version shows up within a second of loading its flow, with a checklist:

- **SDK reached Kopees**: the app is talking to this server.
- **Flow delivered**: the placement is published, and the SDK is new enough to render it. A `404` means the placement name is wrong or not published; a `426` means the SDK needs an update.
- **Analytics arriving**: events reach `POST /v1/events`. The SDK sends them after 5 interactions, or when the flow completes.
- **SDK version**: SDKs before 0.4 still show up, flagged so you know to update.

The check stores no personal data: only the SDK version, the OS and your app's version, grouped across devices.

From the app itself, pass `debug` to log every request, or call `verifyKopeesSetup` once:

```tsx
<OnboardingFlow apiUrl="https://api.example.com" placement="main_onboarding" debug={__DEV__} … />
```

```ts
import { verifyKopeesSetup } from '@kopees/react-native';
verifyKopeesSetup({ apiUrl: 'https://api.example.com', placement: 'main_onboarding' });
// [Kopees] ✓ Kopees is set up: "main_onboarding" v3 (variant control) from https://api.example.com in 84 ms.
```

In development builds the SDK also warns in the console when it falls back, and says why (wrong placement, rejected key, unreachable `apiUrl`).

## Security defaults

You get these without configuring anything:

- **Rate limits** (per minute, `429` with `Retry-After` when exceeded):
  - sign-in: 30 per IP, and 5 emailed codes (40 an hour);
  - `POST /v1/events`: 300 batches per IP;
  - creating or revoking API keys: 20 per key or user;
  - publishing: 30 per key or user;
  - other writes (`/v1/workspace`, `/mcp`): 600 per key or user.

  Flow delivery (`GET /v1/flows/*`) is never limited. Counters live in memory: per process on Node, and per workspace Durable Object on Cloudflare. Behind a reverse proxy, set `TRUST_PROXY=1`.
- **Body limits:** 2 MB per request, and 256 KB per analytics batch.
- **Studio headers:** the build writes `apps/studio/dist/_headers` with a strict Content-Security-Policy (no inline script), HSTS, `frame-ancestors 'none'`, `nosniff`, and immutable caching for hashed assets. Cloudflare and Netlify apply it automatically. On nginx or Caddy, copy those headers into your server config. The CSP allows the origin in `VITE_API_URL`, so build Studio with the API URL your browser uses.

## Configuration reference

| Variable | Used by | Default | Notes |
|---|---|---|---|
| `STUDIO_API_KEY` | API | `dev_studio_key` | **Always set it in production.** On Cloudflare, it's a Worker secret. |
| `REQUIRE_AUTH` | API (Node) | off | Set to `1` whenever the API is reachable from the internet. The Cloudflare Worker always requires the key. |
| `PORT` | API (Node) | `8787` | |
| `DATABASE_PATH` | API (Node) | empty = in memory | SQLite file for published flows, analytics, API keys and SDK status, e.g. `./data/kopees.db`. Docker Compose sets `/data/kopees.db` on a volume. |
| `FILES_PATH` | API (Node) | a `files` folder next to the database | Where uploaded pictures and animations are kept. In memory without `DATABASE_PATH`. |
| `TRUST_PROXY` | API (Node) | off | Set to `1` behind a reverse proxy that sets `X-Forwarded-For`, so rate limits see client IPs. Leave it off otherwise: clients could fake the header. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | API | empty = sign-in off | See [Sign-in](#sign-in-with-github-google-or-email-optional). |
| `EMAIL_FROM` | API (Cloudflare) | empty = no emails | The sender of sign-in codes and invites. Needs the `EMAIL` binding. |
| `DEV_EMAIL_LOG` | API (Node) | off | `1` prints emails instead of sending them, to try sign-in by email on your own computer. Refused with `REQUIRE_AUTH=1`. |
| `ADMIN_EMAIL` | API | off | The one address that can open the admin of the whole server in Studio. Needs sign-in, and `DATABASE_PATH` on Node. See [ADMIN.md](ADMIN.md). |
| `AUTH_BASE_URL`, `STUDIO_URL` | API | the request's origin | Public API origin and Studio origin, for sign-in redirects and cookie CORS. |
| `ANTHROPIC_API_KEY` | API | empty = agent off | Turns on the Studio AI agent, which edits the draft through the MCP tools and never publishes. Keep it in `.env.local` or a secret store; on Cloudflare, `wrangler secret put ANTHROPIC_API_KEY`. |
| `REGIONS` | API (Cloudflare) | empty = no choice | Regions a new workspace can store its data in: any of `eu,us,apac`. Needs extra bindings: see [Data regions](DEPLOY_CLOUDFLARE.md#data-regions). On Node, data stays on your server |
| `EVENT_RETENTION_DAYS` | API | 90 in SQLite; no limit in the R2 archive | Days to keep raw analytics events. On Cloudflare put it under `[vars]`; it applies to the archive and needs the hourly `[triggers]`. The totals in Analytics always stay |
| `AGENT_DAILY_LIMIT` | API | `50` | Agent replies per workspace per UTC day. Counts and the agent's memory notes are kept in SQLite with `DATABASE_PATH` (or D1 on Cloudflare), otherwise in memory. |
| `AGENT_MODEL`, `AGENT_EFFORT` | API | `claude-opus-5-5`, `medium` | The Claude model and effort level the agent uses. |
| `VITE_API_URL` | Studio (build) | empty = same origin | The API URL as seen from the browser. |
| `KOPEES_API_URL`, `KOPEES_API_KEY` | MCP CLI | `localhost:8787`, dev key | |

See [`.env.example`](../.env.example).

## Upgrading

Pull the latest release, rebuild and redeploy. On Cloudflare with D1, apply new migrations first (`npx wrangler d1 migrations apply kopees --remote` in `apps/api`); Node applies them on start. Kopees keeps flows backward compatible: new SDK versions read old flows, and old SDKs fall back safely if a flow needs a newer schema. Read the `CHANGELOG.md` files for anything marked as a breaking change.

## Getting help

Ask in [GitHub Discussions](https://github.com/kopees-org/kopees/discussions). If self-hosting docs are unclear or wrong, please open an issue or PR. It helps everyone.
