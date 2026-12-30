/**
 * Workspace invites: the rules and the email. Storage lives in the AuthStore, and the
 * routes are registered with the other `/v1/auth/*` routes (auth.ts).
 *
 * An invite link carries a random token that works once, for 7 days, and only for someone
 * signed in with the verified email address it was made for.
 */
import type { MailMessage } from './mailer.js';

/** Owners aren't invited: ownership comes from creating the workspace. */
export const INVITE_ROLES = ['admin', 'member'] as const;
export type InviteRole = (typeof INVITE_ROLES)[number];

export const INVITE_TTL_MS = 7 * 24 * 60 * 60_000;
/**
 * Invites one workspace can create in 24 hours. Anyone can sign up on a hosted server, so
 * this keeps invite emails from being used to send spam.
 */
export const INVITE_DAILY_LIMIT = 50;
export const INVITE_DAY_MS = 24 * 60 * 60_000;

/** A pending invite, as the Share popover lists it. Never includes the token. */
export interface InviteRecord {
  id: string;
  email: string;
  role: InviteRole;
  createdAt: string;
  expiresAt: string;
}

export interface NewInvite {
  /** Lowercased. */
  email: string;
  role: InviteRole;
  tokenHash: string;
}

export type InviteAccessError = 'not_found' | 'forbidden';
export type CreateInviteResult = InviteRecord | InviteAccessError | 'already_member' | 'limit';

export interface AcceptedInvite {
  workspaceId: string;
  workspaceName: string;
}
export type AcceptInviteResult = AcceptedInvite | 'invalid' | 'expired' | 'wrong_email';

export const EMAIL_PATTERN = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:".]+$/;

/** Validates a create-invite body; returns an error message when it's invalid. */
export function parseInvite(body: unknown): { email: string; role: InviteRole } | string {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'Send a JSON object';
  const { email, role = 'member' } = body as Record<string, unknown>;
  const address = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!address || address.length > 254 || !EMAIL_PATTERN.test(address)) return 'Enter a valid email address';
  if (!(INVITE_ROLES as readonly unknown[]).includes(role)) return `role must be one of: ${INVITE_ROLES.join(', ')}`;
  return { email: address, role: role as InviteRole };
}

/** The Studio address that accepts an invite after sign-in. */
export function inviteLink(studioUrl: string, token: string): string {
  return `${studioUrl.replace(/\/+$/, '')}/?invite=${encodeURIComponent(token)}`;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Names are typed by users and end up in an email we send, so control characters go, and
 * anything a mail client could turn into a link is left out.
 */
function safeName(value: string | null, fallback: string): string {
  const clean = (value ?? '').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').trim().slice(0, 80);
  return !clean || /:\/\/|www\.|[^\s.]\.[^\s.]{2,}|@/i.test(clean) ? fallback : clean;
}

export function inviteEmail(input: {
  to: string;
  inviterName: string | null;
  workspaceName: string;
  role: InviteRole;
  link: string;
}): MailMessage {
  const inviter = safeName(input.inviterName, 'A teammate');
  const workspace = safeName(input.workspaceName, 'their workspace');
  const intro = `${inviter} invited you to join ${workspace} on Kopees as ${input.role === 'admin' ? 'an admin' : 'a member'}.`;
  const how = `Sign in with ${input.to} to accept. The link works once and expires in 7 days.`;
  const ignore = "If you weren't expecting this, you can ignore this email.";
  return {
    to: input.to,
    subject: `${inviter} invited you to ${workspace} on Kopees`,
    text: `${intro}\n\nAccept the invite: ${input.link}\n\n${how}\n\n${ignore}\n`,
    html:
      '<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#111;max-width:480px">' +
      `<p>${escapeHtml(intro)}</p>` +
      `<p><a href="${escapeHtml(input.link)}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#111;color:#fff;text-decoration:none">Accept invite</a></p>` +
      `<p style="color:#555">${escapeHtml(how)}</p><p style="color:#555">${escapeHtml(ignore)}</p></div>`,
  };
}
