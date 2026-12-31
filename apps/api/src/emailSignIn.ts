/**
 * Sign-in with a code sent by email: the rules and the email. Storage lives in the AuthStore,
 * and the routes are registered with the other `/v1/auth/*` routes (auth.ts).
 *
 * - The answer is the same whether or not an address has an account: the first code someone
 *   uses creates it.
 * - A code works once, for 10 minutes, and only in the browser that asked for it. After 5 wrong
 *   tries it stops working.
 * - Entering the code proves the address, so it opens the account that already has it, like the
 *   verified addresses from GitHub and Google.
 */
import { emailHtml } from './emailLayout.js';
import { EMAIL_PATTERN } from './invites.js';
import type { MailMessage } from './mailer.js';

export const CODE_TTL_MS = 10 * 60_000;
export const CODE_ATTEMPTS = 5;
/**
 * Codes sent to one inbox. This keeps people from flooding someone's inbox, and with 5 tries per
 * code it leaves someone who guesses all day a chance of 1 in 10,000.
 */
export const CODES_PER_HOUR = 5;
export const CODES_PER_DAY = 20;
/** Codes the whole server sends in a day, so a flood of made-up addresses can't run up a bill. */
export const CODES_PER_DAY_TOTAL = 2_000;
export const CODE_HOUR_MS = 60 * 60_000;
/** How long codes are kept, for the limits above. */
export const CODE_KEEP_MS = 24 * CODE_HOUR_MS;

export interface NewSignInCode {
  /** Hash of the token in the browser's cookie. */
  idHash: string;
  /** Hash of that token and the code. */
  codeHash: string;
  /** Lowercased. */
  email: string;
}

/** `limit`: this inbox had too many codes. `server_limit`: the server sent too many. */
export type SaveCodeResult = 'ok' | 'limit' | 'server_limit';

/** `wrong`: try again. `expired`: unknown, used, too old or too many tries. */
export type UseCodeResult = { email: string } | 'wrong' | 'expired';

/** The address from a request body, lowercased, or null when it isn't one. */
export function parseEmail(body: unknown): string | null {
  const email = (body as { email?: unknown } | null)?.email;
  const address = typeof email === 'string' ? email.trim().toLowerCase() : '';
  return address && address.length <= 254 && EMAIL_PATTERN.test(address) ? address : null;
}

/** The six digits from a request body, however they were typed or pasted, or null. */
export function parseCode(body: unknown): string | null {
  const code = (body as { code?: unknown } | null)?.code;
  const digits = typeof code === 'string' ? code.replace(/[\s-]/g, '') : '';
  return /^\d{6}$/.test(digits) ? digits : null;
}

/** `ada+test@example.com` and `ada@example.com` are one inbox. Gmail also ignores dots. */
export function inboxOf(email: string): string {
  const at = email.lastIndexOf('@');
  const domain = email.slice(at + 1);
  const name = email.slice(0, at).split('+')[0]!;
  return domain === 'gmail.com' || domain === 'googlemail.com' ? `${name.replaceAll('.', '')}@gmail.com` : `${name}@${domain}`;
}

/** Six random digits, each code equally likely. */
export function randomCode(): string {
  const limit = 4_294_000_000; // the largest multiple of 1,000,000 that fits
  const value = new Uint32Array(1);
  do crypto.getRandomValues(value);
  while (value[0]! >= limit);
  return String(value[0]! % 1_000_000).padStart(6, '0');
}

export function codeEmail(to: string, code: string, studioUrl: string): MailMessage {
  const how = `Enter it on the page where you asked for it. It works for ${CODE_TTL_MS / 60_000} minutes.`;
  const ignore = "If you didn't ask for a code, you can ignore this email. Don't share the code with anyone: we'll never ask you for it.";
  return {
    to,
    subject: `${code} is your Kopees code`,
    text: `Your Kopees code is ${code}\n\n${how}\n\n${ignore}\n`,
    html: emailHtml({
      studioUrl,
      preview: how,
      title: 'Your sign-in code',
      body:
        `<p class="code" style="margin:20px 0 16px;font-size:52px;line-height:60px;font-weight:600;letter-spacing:8px;white-space:nowrap;color:#fff">${code}</p>` +
        `<p style="margin:0;font-size:16px;line-height:24px;color:#c4c4c4">${how}</p>`,
      notes: [ignore],
    }),
  };
}
