/**
 * The few Stripe calls Kopees makes, with plain `fetch` and Web Crypto, so it runs on Node and
 * in the Cloudflare Worker without a dependency.
 */
import { timingSafeEqual } from '../keys.js';

/** Pinned, so a new default version in the Stripe account changes nothing here. */
const STRIPE_VERSION = '2026-12-16.endive';
const TIMEOUT_MS = 15_000;

type Param = string | number | boolean | undefined | Param[] | { [key: string]: Param };
export type StripeParams = Record<string, Param>;

export interface StripeList<T> {
  data: T[];
  has_more: boolean;
}

export interface StripePrice {
  id: string;
  metadata: Record<string, string>;
  recurring: { interval: string } | null;
}

export interface StripeSubscription {
  id: string;
  status: string;
  created: number;
  cancel_at: number | null;
  cancel_at_period_end: boolean;
  items: { data: Array<{ current_period_end: number; price: StripePrice }> };
}

export interface StripeInvoice {
  id: string;
  customer: string | null;
  created: number;
  currency: string;
  /** In the currency's smallest unit, such as cents. */
  amount_paid: number;
  total_excluding_tax: number | null;
  billing_reason: string | null;
  status_transitions: { paid_at: number | null };
  parent: { subscription_details: { subscription: string } | null } | null;
  lines: { data: Array<{ period: { end: number } }> };
}

export class StripeError extends Error {
  constructor(
    readonly status: number,
    /** Stripe's error code or type. Its message can hold personal data, so it isn't kept. */
    readonly code: string,
  ) {
    super(`Stripe answered ${status} (${code})`);
    this.name = 'StripeError';
  }
}

/** Stripe's form encoding: `{ a: [{ b: 1 }] }` is `a[0][b]=1`. */
export function encodeForm(params: StripeParams): URLSearchParams {
  const form = new URLSearchParams();
  const add = (key: string, value: Param): void => {
    if (value === undefined) return;
    if (Array.isArray(value)) value.forEach((v, i) => add(`${key}[${i}]`, v));
    else if (typeof value === 'object') for (const [k, v] of Object.entries(value)) add(`${key}[${k}]`, v);
    else form.append(key, String(value));
  };
  for (const [key, value] of Object.entries(params)) add(key, value);
  return form;
}

export type StripeFetch = (url: string, init: RequestInit) => Promise<Response>;

export class StripeClient {
  constructor(
    private readonly secretKey: string,
    private readonly fetchFn: StripeFetch = (url, init) => fetch(url, init),
  ) {}

  /** Test mode: only test cards work and no money moves. */
  get testMode(): boolean {
    return /^(sk|rk)_test_/.test(this.secretKey);
  }

  get<T>(path: string, params: StripeParams = {}): Promise<T> {
    return this.send<T>('GET', `${path}?${encodeForm(params)}`);
  }

  /** With an `idempotencyKey`, repeating the same call returns the first answer. */
  post<T>(path: string, params: StripeParams = {}, idempotencyKey?: string): Promise<T> {
    return this.send<T>('POST', path, encodeForm(params), idempotencyKey);
  }

  private async send<T>(method: string, path: string, body?: URLSearchParams, idempotencyKey?: string): Promise<T> {
    const res = await this.fetchFn(`https://api.stripe.com/v1/${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.secretKey}`,
        'Stripe-Version': STRIPE_VERSION,
        ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      ...(body ? { body: body.toString() } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = (await res.json().catch(() => null)) as (T & { error?: { code?: string; type?: string } }) | null;
    if (!res.ok || !data) throw new StripeError(res.status, data?.error?.code ?? data?.error?.type ?? 'no_details');
    return data;
  }
}

/** Older events are refused, so a recorded one can't be sent again later. */
const SIGNATURE_TOLERANCE_S = 300;

async function hmacHex(secret: string, text: string): Promise<string> {
  const bytes = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', bytes.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, bytes.encode(text));
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The `Stripe-Signature` header for a body. Used by tests. */
export async function signPayload(body: string, secret: string, nowMs = Date.now()): Promise<string> {
  const t = Math.floor(nowMs / 1000);
  return `t=${t},v1=${await hmacHex(secret, `${t}.${body}`)}`;
}

/** Whether Stripe sent this exact body, recently. There can be several `v1` while a secret is replaced. */
export async function isSignedByStripe(body: string, header: string | undefined, secret: string, nowMs = Date.now()): Promise<boolean> {
  const entries = (header ?? '').split(',').map((part) => part.trim().split('=', 2) as [string, string | undefined]);
  const t = entries.find(([name]) => name === 't')?.[1];
  if (!t || !/^\d+$/.test(t)) return false;
  const expected = await hmacHex(secret, `${t}.${body}`);
  const matches = entries.some(([name, value]) => name === 'v1' && value !== undefined && timingSafeEqual(value, expected));
  return matches && Math.abs(nowMs / 1000 - Number(t)) <= SIGNATURE_TOLERANCE_S;
}
