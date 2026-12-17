import { serve } from '@hono/node-server';
import { createApiApp } from './app.js';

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

const app = createApiApp();

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Kopees Edge API running at http://localhost:${info.port}`);
  console.log(`Kopees MCP HTTP Server ready at http://localhost:${info.port}/mcp`);
});
