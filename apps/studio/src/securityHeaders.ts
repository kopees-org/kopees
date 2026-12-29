/**
 * Security headers for the built Studio, written to `dist/_headers` at build time.
 * Cloudflare static assets (and Netlify-style hosts) read that file; other hosts can copy
 * the same values into their web server config (see docs/SELF_HOSTING.md).
 *
 * Kept pure, with no Node imports, so it can be unit-tested and used from vite.config.ts.
 */

/** The origin Studio calls, from VITE_API_URL. Empty when Studio and the API share an origin. */
export function apiOriginOf(apiUrl: string | undefined): string {
  const trimmed = apiUrl?.trim();
  if (!trimmed) return '';
  try {
    return new URL(trimmed).origin;
  } catch {
    return '';
  }
}

export function contentSecurityPolicy(apiUrl?: string): string {
  const apiOrigin = apiOriginOf(apiUrl);
  const directives: Array<[string, string[]]> = [
    ['default-src', ["'self'"]],
    // No inline or eval'd script: the Vite build emits only external module scripts.
    ['script-src', ["'self'"]],
    // React sets inline style attributes.
    ['style-src', ["'self'", "'unsafe-inline'"]],
    // Studio's own fonts are self-hosted. A flow's fonts can be anywhere over HTTPS, like its pictures.
    ['font-src', ["'self'", 'data:', 'https:']],
    // Flows reference images and media hosted anywhere over HTTPS.
    ['img-src', ["'self'", 'data:', 'blob:', 'https:']],
    ['media-src', ["'self'", 'data:', 'blob:', 'https:']],
    // The API (REST, SSE, /mcp). Previews also fetch remote assets the user points at.
    ['connect-src', ["'self'", ...(apiOrigin ? [apiOrigin] : []), 'https:']],
    ['frame-ancestors', ["'none'"]],
    ['form-action', ["'self'"]],
    ['base-uri', ["'self'"]],
    ['object-src', ["'none'"]],
  ];
  return directives.map(([name, values]) => `${name} ${values.join(' ')}`).join('; ');
}

/** The `_headers` file body. */
export function headersFile(apiUrl?: string): string {
  return [
    '/*',
    `  Content-Security-Policy: ${contentSecurityPolicy(apiUrl)}`,
    '  Strict-Transport-Security: max-age=31536000; includeSubDomains',
    '  X-Content-Type-Options: nosniff',
    '  X-Frame-Options: DENY',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    '  Cross-Origin-Opener-Policy: same-origin',
    '',
    // Vite content-hashes everything under /assets, so it can be cached forever.
    '/assets/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
  ].join('\n');
}
