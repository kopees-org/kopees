---
name: deploy-cloudflare
description: Use when deploying or troubleshooting the production API (api.kopees.com) or Studio (app.kopees.com) on Cloudflare Workers, KV or Durable Objects, or when rotating the workspace key.
---

# Deploy to Cloudflare

Full details are in `docs/DEPLOY_CLOUDFLARE.md`. Read it first.

**Always confirm with the user before any `deploy` or `wrangler secret` command.** These change production.

Production config lives in `apps/api/wrangler.kopees.toml` and `apps/studio/wrangler.kopees.toml`. The plain `wrangler.toml` files are generic self-hosting templates with a placeholder KV id. For any manual `wrangler` command against production (`secret put`, `tail`, `kv`), pass `-c wrangler.kopees.toml`.

If `apps/api/migrations/` has files production doesn't have yet, apply them before deploying the API (also with the user's OK):
```bash
cd apps/api && npx wrangler d1 migrations apply kopees --remote -c wrangler.kopees.toml
```

```bash
npm run build && npm test          # must be green first
npm run deploy:api                 # Worker kopees-api + DO KopeesHub + KV FLOWS
npm run deploy:studio              # static-assets Worker kopees-studio (VITE_API_URL=https://api.kopees.com)
```

Smoke test after deploying:
```bash
curl -s https://api.kopees.com/health
curl -si "https://api.kopees.com/v1/flows/main_onboarding?userId=smoke" | head -20
```

Notes:
- `GET /v1/flows/*` is served from KV and is eventually consistent (about 60s).
- The workspace key lives in `~/.config/kopees/studio_api_key`. Never print it.
