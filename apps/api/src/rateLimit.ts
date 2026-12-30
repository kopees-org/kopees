/**
 * Request rate limits: protect sign-in, key management, publishing and analytics ingestion
 * from abuse and runaway clients.
 *
 * Fixed one-minute windows counted in memory. On Cloudflare each workspace's Durable Object
 * is a single instance, so its counts are exact for that workspace; on Node they are exact
 * for the process.
 */
import type { Context, MiddlewareHandler } from 'hono';

export interface RateRule {
  /** Shown in logs and the 429 body. */
  name: string;
  /** Requests allowed per window. */
  limit: number;
  windowSeconds: number;
}

export interface RateLimiter {
  /** Counts one request for `key`. Returns seconds to wait when over the limit, else 0. */
  hit(key: string, rule: RateRule, now?: number): number;
}

/** Tracked keys before the oldest windows are dropped (bounds memory under a flood of IPs). */
const MAX_KEYS = 20_000;

export class MemoryRateLimiter implements RateLimiter {
  private windows = new Map<string, { start: number; count: number }>();

  hit(key: string, rule: RateRule, now = Date.now()): number {
    const id = `${rule.name}|${key}`;
    const windowMs = rule.windowSeconds * 1000;
    let entry = this.windows.get(id);
    if (!entry || now - entry.start >= windowMs) {
      if (!entry && this.windows.size >= MAX_KEYS) this.evict(now);
      entry = { start: now, count: 0 };
      this.windows.set(id, entry);
    }
    entry.count += 1;
    if (entry.count <= rule.limit) return 0;
    return Math.max(1, Math.ceil((entry.start + windowMs - now) / 1000));
  }

  private evict(now: number): void {
    for (const [id, entry] of this.windows) {
      if (now - entry.start >= 60_000) this.windows.delete(id);
    }
    if (this.windows.size >= MAX_KEYS) this.windows.clear();
  }
}

/** Default limits, per minute. Generous for real use, tight enough to stop abuse. */
export const RATE_RULES = {
  /** Sign-in start and callback, per IP. */
  auth: { name: 'auth', limit: 30, windowSeconds: 60 },
  /** Asking for sign-in codes (each sends an email), per IP. Limits per inbox apply too (emailSignIn.ts). */
  codes: { name: 'codes', limit: 5, windowSeconds: 60 },
  codesHourly: { name: 'codes-hourly', limit: 40, windowSeconds: 3600 },
  /** Creating workspace invites (each can send an email), per IP. A daily cap per workspace applies too. */
  invites: { name: 'invites', limit: 10, windowSeconds: 60 },
  /** Analytics batches (up to 100 events each), per IP. Shared NATs still fit comfortably. */
  events: { name: 'events', limit: 300, windowSeconds: 60 },
  /** Studio's speed reports, per IP: one per visit. */
  speed: { name: 'speed', limit: 30, windowSeconds: 60 },
  /** Creating and revoking API keys, per caller. */
  keys: { name: 'keys', limit: 20, windowSeconds: 60 },
  /** Publishing to live apps, per caller. */
  publish: { name: 'publish', limit: 30, windowSeconds: 60 },
  /** Icons that no cache had, per IP. The icon menu itself loads drawings from the libraries. */
  icons: { name: 'icons', limit: 600, windowSeconds: 60 },
  /** Uploading pictures and animations, per caller. */
  files: { name: 'files', limit: 60, windowSeconds: 60 },
  /** Studio AI agent messages, per caller (the daily quota is separate: see agent/). */
  agent: { name: 'agent', limit: 10, windowSeconds: 60 },
  /** Opening Stripe's pages, per caller. */
  billing: { name: 'billing', limit: 10, windowSeconds: 60 },
  /** The server's admin, per IP. Also slows down anyone who tries addresses there. */
  admin: { name: 'admin', limit: 120, windowSeconds: 60 },
  /** Draft edits, MCP calls and other writes, per caller (AI agents can be chatty). */
  writes: { name: 'writes', limit: 600, windowSeconds: 60 },
} satisfies Record<string, RateRule>;

/**
 * The client's IP. Cloudflare sets CF-Connecting-IP and clients can't forge it there.
 * Elsewhere pass a resolver (the Node server uses the socket address, or X-Forwarded-For
 * when TRUST_PROXY=1).
 */
export function defaultClientIp(c: Context): string {
  return c.req.header('CF-Connecting-IP') ?? 'unknown';
}

/** One IPv6 customer has a whole /64 of addresses, so they count as one. */
export function networkOf(ip: string): string {
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const [head = '', tail] = ip.split('::');
  const first = head.split(':').filter(Boolean);
  const last = tail?.split(':').filter(Boolean) ?? [];
  const groups = tail === undefined ? first : [...first, ...Array<string>(Math.max(0, 8 - first.length - last.length)).fill('0'), ...last];
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':');
}

/** Middleware applying `rule` with the key from `keyOf`. Answers 429 with Retry-After. */
export function rateLimit(limiter: RateLimiter, rule: RateRule, keyOf: (c: Context) => string): MiddlewareHandler {
  return async (c, next) => {
    if (c.req.method === 'OPTIONS') return next();
    const retryAfter = limiter.hit(keyOf(c), rule);
    if (retryAfter > 0) {
      c.header('Retry-After', String(retryAfter));
      return c.json({ error: `Too many requests (${rule.name}). Try again in ${retryAfter}s.` }, 429);
    }
    return next();
  };
}
