/**
 * How fast Studio and kopees.com are for the people who use them. Each visit sends one report
 * (apps/studio/src/speed.ts) from builds with VITE_SPEED_REPORTS=1.
 *
 * Reports need no key, because the sign-in screen sends them too. They're only logged, with
 * nothing that says who it was. Anyone can send one, so only known words and numbers get through.
 */
import type { Context, Env, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { RATE_RULES, rateLimit, type RateLimiter } from './rateLimit.js';

const PATH = '/v1/studio-speed';
const Milliseconds = z.number().int().min(0).max(600_000).optional();

/** Pages of kopees.com (apps/site). */
const WEBSITE_PAGES = ['website', 'pricing', 'blog', 'post'] as const;

const SpeedReport = z
  .object({
    /** The page the visit started on. `start` when the address named none. */
    page: z.enum(['start', 'overview', 'home', 'tests', 'studio', 'analytics', 'templates', 'integrations', 'connect', 'mcp', 'keys', 'settings', ...WEBSITE_PAGES]),
    device: z.enum(['phone', 'computer']),
    /** Waiting for the first byte. */
    ttfb: Milliseconds,
    /** Largest Contentful Paint: when the main content was visible. */
    lcp: Milliseconds,
    /** Interaction to Next Paint: the slowest usual reaction to a click or key. */
    inp: Milliseconds,
    /** Cumulative Layout Shift: how much the page jumped around. */
    cls: z.number().min(0).max(100).optional(),
  })
  .strict();

/** Adds the route. Call it before anything that asks for a key. */
export function registerStudioSpeed<E extends Env>(app: Hono<E>, limiter: RateLimiter, clientIp: (c: Context) => string): void {
  app.post(
    PATH,
    rateLimit(limiter, RATE_RULES.speed, clientIp),
    bodyLimit({ maxSize: 1024, onError: (c) => c.json({ error: 'Report is too large' }, 413) }),
    async (c) => {
      // Sent as plain text, so browsers need no extra request before it.
      const report = SpeedReport.safeParse(await c.req.text().then(JSON.parse).catch(() => null));
      if (!report.success) return c.json({ error: 'Not a speed report' }, 400);
      const website = (WEBSITE_PAGES as readonly string[]).includes(report.data.page);
      console.log({ message: website ? 'Website speed' : 'Studio speed', ...report.data });
      return c.body(null, 204);
    },
  );
}
