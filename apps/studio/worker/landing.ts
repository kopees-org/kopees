/**
 * Shows the landing page to people who open Studio's address without being signed in.
 * Only for hosts that have a landing page (wrangler.kopees.toml): a self-hosted Studio
 * is static files and doesn't run this.
 */
interface Fetcher {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  /** Studio's own files. */
  ASSETS: Fetcher;
  /** The Worker that serves apps/site. */
  SITE: Fetcher;
}

/** Studio sets it while someone is signed in (src/landing.ts). It holds no secret and opens nothing. */
const USES_STUDIO = /(?:^|;\s*)kopees_studio=1(?:;|$)/;

/**
 * Only the bare address can be the landing page. Anything after it, such as an invite, a sign-in
 * error or a page to open, is meant for Studio.
 */
export function showsLanding(request: Request): boolean {
  const { pathname, search } = new URL(request.url);
  return pathname === '/' && search === '' && !USES_STUDIO.test(request.headers.get('Cookie') ?? '');
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // Every other path that reaches this Worker is a file of the landing page (run_worker_first).
    if (new URL(request.url).pathname !== '/') return env.SITE.fetch(request);
    if (!showsLanding(request)) return env.ASSETS.fetch(request);
    try {
      const landing = await env.SITE.fetch(request);
      if (landing.ok || landing.status === 304) {
        const response = new Response(landing.body, landing);
        // The same address is Studio once you sign in.
        response.headers.set('Vary', 'Cookie');
        return response;
      }
    } catch {
      // Fall through: Studio has its own sign-in page.
    }
    return env.ASSETS.fetch(request);
  },
};
