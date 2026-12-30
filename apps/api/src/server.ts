import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context } from 'hono';
import {
  InMemoryAgentChatStore,
  InMemoryAgentMemoryStore,
  InMemoryAgentUsageStore,
  SqlAgentChatStore,
  SqlAgentMemoryStore,
  SqlAgentUsageStore,
  agentFromEnv,
} from './agent/index.js';
import { adminEmailFrom, createAdminApp, isAiPaused } from './admin/index.js';
import { createApiApp } from './app.js';
import { InMemoryBillingStore, SqlBillingStore, billingFromEnv } from './billing/index.js';
import { InMemoryAuthStore, type AuthOptions, type OAuthClient, type OAuthProvider } from './auth.js';
import { eraseDueWorkspaces } from './erase.js';
import { InMemoryBrandStore, SqlBrandStore } from './brand.js';
import { MemoryFileStore } from './files.js';
import { FolderFileStore } from './folderFiles.js';
import { IconPictures } from './icons.js';
import { InMemoryFlowRepository } from './store.js';
import { SqlAuthStore } from './db/sqlAuthStore.js';
import { openMigratedNodeSqlite } from './db/nodeSqlite.js';
import { SqlKeyStore } from './db/sqlKeyStore.js';
import { retentionDays } from './eventPipeline.js';
import { SqlFlowRepository } from './db/sqlRepository.js';
import { InMemoryKeyStore } from './keys.js';
import { logMailer } from './mailer.js';
import { WorkspaceRouter, inMemoryWorkspaceRepo } from './tenancy.js';

const port = Number(process.env.PORT ?? 8787);

// Self-hosting safety: with auth on, refuse to fall back to the public development key.
if (process.env.REQUIRE_AUTH === '1') {
  const key = process.env.STUDIO_API_KEY?.trim();
  if (!key || key === 'dev_studio_key' || key === 'change-me') {
    console.error(
      'REQUIRE_AUTH=1 but STUDIO_API_KEY is missing or uses a public placeholder.\n' +
        'Set a private key, e.g.  STUDIO_API_KEY=$(openssl rand -hex 32)\n' +
        'See docs/SELF_HOSTING.md.',
    );
    process.exit(1);
  }
}

// Storage: DATABASE_PATH=<file> keeps published flows, analytics and API keys in SQLite
// across restarts. Without it, everything lives in memory (fine for development).
const databasePath = process.env.DATABASE_PATH?.trim();
// Raw events are kept for 90 days in SQLite, unless EVENT_RETENTION_DAYS says otherwise.
const eventRetentionDays = retentionDays(process.env.EVENT_RETENTION_DAYS);
const db = databasePath ? await openMigratedNodeSqlite(databasePath) : undefined;

// Sign-in (optional): set a provider's client id and secret to turn it on. See docs/SELF_HOSTING.md.
function oauthClient(prefix: string): OAuthClient | undefined {
  const clientId = process.env[`${prefix}_CLIENT_ID`]?.trim();
  const clientSecret = process.env[`${prefix}_CLIENT_SECRET`]?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : undefined;
}
const providers: Partial<Record<OAuthProvider, OAuthClient>> = {
  github: oauthClient('GITHUB'),
  google: oauthClient('GOOGLE'),
};
// DEV_EMAIL_LOG=1 prints emails here instead of sending them, to try sign-in by email locally.
const mailer = process.env.DEV_EMAIL_LOG === '1' ? logMailer : undefined;
if (mailer && process.env.REQUIRE_AUTH === '1') {
  console.error('DEV_EMAIL_LOG=1 is for your own computer. Remove it, or unset REQUIRE_AUTH.');
  process.exit(1);
}
const authEnabled = Boolean(providers.github || providers.google || mailer);
// The admin of the whole server (docs/ADMIN.md), for one address. Needs sign-in and DATABASE_PATH.
const adminEmail = db && authEnabled ? adminEmailFrom(process.env.ADMIN_EMAIL) : null;
const authOptions = (store: AuthOptions['store']): AuthOptions | undefined =>
  authEnabled
    ? {
        store,
        providers,
        mailer,
        adminEmail,
        baseUrl: process.env.AUTH_BASE_URL?.trim() || undefined,
        studioUrl: process.env.STUDIO_URL?.trim() || undefined,
      }
    : undefined;

// Per-IP rate limits use the socket address. Behind a reverse proxy, set TRUST_PROXY=1 to use
// the first X-Forwarded-For address instead (only if the proxy overwrites that header).
const trustProxy = process.env.TRUST_PROXY === '1';
const clientIp = (c: Context): string => {
  if (trustProxy) {
    const forwarded = c.req.header('X-Forwarded-For')?.split(',')[0]?.trim();
    if (forwarded) return forwarded;
  }
  try {
    // @hono/node-server types against the root hono copy; at runtime it only reads c.env.incoming.
    return getConnInfo(c as unknown as Parameters<typeof getConnInfo>[0]).remote.address ?? 'unknown';
  } catch {
    return 'unknown';
  }
};

const memoryKeys = new InMemoryKeyStore();
const keys = db ? new SqlKeyStore(db) : memoryKeys;
const accounts = db
  ? new SqlAuthStore(db)
  : new InMemoryAuthStore(
      (name, region) => memoryKeys.createWorkspace(name, 'signup', region),
      (id, open) => memoryKeys.setOpen(id, open),
    );
// Paid plans: only with STRIPE_SECRET_KEY. Self-hosted servers don't need them.
const billing = billingFromEnv(process.env, db ? new SqlBillingStore(db) : new InMemoryBillingStore());
const router = new WorkspaceRouter({
  defaultRepo: db ? await SqlFlowRepository.open(db, 'default', { seedDemo: true, actor: 'studio', eventRetentionDays }) : new InMemoryFlowRepository(),
  openRepo: async (id) => {
    const repo = db ? await SqlFlowRepository.open(db, id, { actor: 'studio', eventRetentionDays }) : await inMemoryWorkspaceRepo();
    return billing?.limited(id, repo) ?? repo;
  },
});
// Studio AI agent: on when ANTHROPIC_API_KEY is set (e.g. in .env.local). See docs/SELF_HOSTING.md.
const agent = agentFromEnv(
  process.env,
  db
    ? { usage: new SqlAgentUsageStore(db), memory: new SqlAgentMemoryStore(db), chats: new SqlAgentChatStore(db) }
    : { usage: new InMemoryAgentUsageStore(), memory: new InMemoryAgentMemoryStore(), chats: new InMemoryAgentChatStore() },
);
// Uploaded pictures and animations: in FILES_PATH, or a `files` folder next to the database.
const filesPath = process.env.FILES_PATH?.trim() || (databasePath && path.join(path.dirname(databasePath), 'files'));
const files = filesPath ? new FolderFileStore(filesPath) : new MemoryFileStore();
const signInWays = [...(Object.keys(providers) as OAuthProvider[]).filter((p) => providers[p]), ...(mailer ? ['email'] : [])];
const admin =
  db && adminEmail
    ? createAdminApp({
        email: adminEmail,
        db,
        auth: new SqlAuthStore(db),
        keys,
        billing,
        studioUrl: process.env.STUDIO_URL?.trim() || undefined,
        people: async (id, months) => {
          const { repo } = await router.get(id);
          return Promise.all(months.map((month) => repo.countPeople(month)));
        },
        setup: { signIn: signInWays, email: Boolean(mailer), aiModel: agent?.model.id ?? null, regions: [] },
        clientIp,
      })
    : undefined;
const app = createApiApp({
  admin,
  agentPaused: db ? () => isAiPaused(db) : undefined,
  billing,
  agent,
  files,
  icons: new IconPictures(() => readFile(fileURLToPath(import.meta.resolve('@resvg/resvg-wasm/index_bg.wasm')))),
  brand: db ? new SqlBrandStore(db) : new InMemoryBrandStore(),
  router,
  keys,
  clientIp,
  auth: authOptions(accounts),
});

// Deleted workspaces are erased after a week. Everything else they have is in the one database.
const erase = () =>
  eraseDueWorkspaces(accounts, async (id) => {
    router.forget(id);
    await files.removeAll(id);
  }).catch((err: unknown) => console.error('Erasing deleted workspaces failed', err));
const forgetCodes = () => accounts.deleteOldSignInCodes().catch((err: unknown) => console.error('Deleting old sign-in codes failed', err));
void erase();
setInterval(() => void Promise.all([erase(), forgetCodes()]), 60 * 60_000).unref();

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Kopees Edge API running at http://localhost:${info.port}`);
  console.log(`Kopees MCP HTTP Server ready at http://localhost:${info.port}/mcp`);
  console.log(databasePath ? `Storage: SQLite at ${databasePath}` : 'Storage: in memory (set DATABASE_PATH to persist)');
  console.log(filesPath ? `Uploads: in ${filesPath}` : 'Uploads: in memory (set DATABASE_PATH or FILES_PATH to persist)');
  const signIn = [...(Object.keys(providers) as OAuthProvider[]).filter((p) => providers[p]), ...(mailer ? ['email codes, printed here'] : [])];
  console.log(signIn.length ? `Sign-in: ${signIn.join(', ')}` : 'Sign-in: off (set GITHUB_/GOOGLE_CLIENT_ID and _SECRET to enable)');
  console.log(agent ? `AI agent: ${agent.model.id}, ${agent.dailyLimit} replies per workspace per day` : 'AI agent: off (set ANTHROPIC_API_KEY to enable)');
  if (admin) console.log(`Admin: on for ${adminEmail}, at ?page=admin in Studio`);
  if (billing) console.log(`Paid plans: on, Stripe ${billing.testMode ? 'test' : 'LIVE'} mode`);
});
