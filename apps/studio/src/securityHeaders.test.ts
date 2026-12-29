import { describe, expect, it } from 'vitest';
import { apiOriginOf, contentSecurityPolicy, headersFile } from './securityHeaders.js';

describe('Studio security headers', () => {
  it('allows the configured API origin and nothing inline for scripts', () => {
    const csp = contentSecurityPolicy('https://api.example.com/');
    expect(csp).toContain("script-src 'self';");
    expect(csp).toContain("connect-src 'self' https://api.example.com https:");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/unsafe-eval/);
    expect(csp).toContain("font-src 'self' data: https:"); // a flow's fonts come from anywhere, like its pictures
  });

  it('works without an API URL (same-origin deploys)', () => {
    expect(apiOriginOf(undefined)).toBe('');
    expect(apiOriginOf('not a url')).toBe('');
    expect(contentSecurityPolicy()).toContain("connect-src 'self' https:");
  });

  it('writes HSTS, nosniff and immutable asset caching', () => {
    const file = headersFile('https://api.example.com');
    expect(file.startsWith('/*\n')).toBe(true);
    expect(file).toContain('Strict-Transport-Security: max-age=31536000');
    expect(file).toContain('X-Content-Type-Options: nosniff');
    expect(file).toMatch(/\/assets\/\*\n {2}Cache-Control: public, max-age=31536000, immutable/);
  });
});
