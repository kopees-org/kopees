/**
 * Serves the built files that browsers keep for a year (`/assets/*`, and `/site/*` of apps/site).
 * While a new version rolls out, some of Cloudflare's servers don't have its files yet. The answer
 * for a missing file, Studio's page or a 404, would carry the same one-year header, and that
 * browser would stay without the file. So a missing file is a 404 that nobody keeps.
 */
export interface Fetcher {
  fetch(request: Request): Promise<Response>;
}

export async function builtFile(request: Request, assets: Fetcher): Promise<Response> {
  const response = await assets.fetch(request);
  // None of the built files is a page, so a page means that the file is missing.
  const isPage = response.headers.get('Content-Type')?.startsWith('text/html') ?? false;
  if (response.status === 304 || (response.ok && !isPage)) return response;
  return new Response('Not found', {
    status: response.ok ? 404 : response.status,
    headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
  });
}

export default {
  fetch(request: Request, env: { ASSETS: Fetcher }): Promise<Response> {
    const isBuiltFile = /^\/(?:assets|site)\//.test(new URL(request.url).pathname);
    return isBuiltFile ? builtFile(request, env.ASSETS) : env.ASSETS.fetch(request);
  },
};
