/**
 * Outgoing email behind one small interface, so the API never depends on a provider.
 *
 * On Cloudflare it is the `send_email` binding (Cloudflare Email Service). Without a mailer
 * everything still works: Studio shows invite links to copy, and people sign in another way.
 *
 * No Node or Worker imports: both runtimes bundle this file.
 */
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface Mailer {
  /** Resolves when the provider accepted the message; rejects otherwise. */
  send(message: MailMessage): Promise<void>;
}

/** The part of Cloudflare's `SendEmail` binding used here. */
export interface EmailBinding {
  send(message: MailMessage & { from: { email: string; name: string } }): Promise<unknown>;
}

/** Sends through a Cloudflare `send_email` binding. `from` must be on an onboarded sending domain. */
export class CloudflareMailer implements Mailer {
  constructor(
    private readonly binding: EmailBinding,
    private readonly from: string,
  ) {}

  async send(message: MailMessage): Promise<void> {
    await this.binding.send({ ...message, from: { email: this.from, name: 'Kopees' } });
  }
}

/**
 * Prints emails instead of sending them, to try sign-in and invites on your own computer. Anyone
 * who can read the output can sign in as anyone, so the server refuses it when it's public.
 */
export const logMailer: Mailer = {
  send: async ({ to, subject, text }) => console.log(`\n[kopees] Email to ${to}\n${subject}\n\n${text}`),
};

/** A mailer when both the binding and the sender address are configured, else undefined. */
export function mailerFromEnv(env: { EMAIL?: EmailBinding; EMAIL_FROM?: string }): Mailer | undefined {
  const from = env.EMAIL_FROM?.trim();
  return env.EMAIL && from ? new CloudflareMailer(env.EMAIL, from) : undefined;
}
