import { serve } from '@hono/node-server';
import { createApiApp } from './app.js';
import { openMigratedNodeSqlite } from './db/nodeSqlite.js';
import { SqlKeyStore } from './db/sqlKeyStore.js';
import { SqlFlowRepository } from './db/sqlRepository.js';
import { InMemoryKeyStore } from './keys.js';
import { inMemoryWorkspaceRepo } from './tenancy.js';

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
const db = databasePath ? await openMigratedNodeSqlite(databasePath) : undefined;

const app = db
  ? createApiApp({
      repo: await SqlFlowRepository.open(db, 'default', { seedDemo: true, actor: 'studio' }),
      openWorkspaceRepo: (id) => SqlFlowRepository.open(db, id, { actor: 'studio' }),
      keys: new SqlKeyStore(db),
    })
  : createApiApp({ openWorkspaceRepo: inMemoryWorkspaceRepo, keys: new InMemoryKeyStore() });

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Kopees Edge API running at http://localhost:${info.port}`);
  console.log(`Kopees MCP HTTP Server ready at http://localhost:${info.port}/mcp`);
  console.log(databasePath ? `Storage: SQLite at ${databasePath}` : 'Storage: in memory (set DATABASE_PATH to persist)');
});
