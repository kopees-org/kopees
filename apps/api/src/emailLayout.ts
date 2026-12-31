/**
 * The look of every email Kopees sends: a dark card with the logo, then small print below it.
 *
 * Email apps differ a lot, so this stays with tables and inline styles, and works when:
 * - pictures are blocked: the logo's text shows instead, in the same place;
 * - the app is in dark mode: the card is dark already and the rest follows. Some apps swap light
 *   and dark by themselves, so the logo picture has its own dark background;
 * - only plain text is shown: each email also has a `text` version.
 *
 * No Node or Worker imports: both runtimes bundle this file.
 */

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export interface EmailLayout {
  /** Studio's address. It serves the logo, so self-hosted servers load nothing from kopees.com. */
  studioUrl: string;
  /** The line inboxes show after the subject. */
  preview: string;
  title: string;
  /** What the email is for, as HTML: a code or a button. Escape anything a person typed. */
  body: string;
  /** Lines under the card, as plain text. */
  notes: string[];
}

export function emailHtml({ studioUrl, preview, title, body, notes }: EmailLayout): string {
  const logo = escapeHtml(`${studioUrl.replace(/\/+$/, '')}/email-logo.png`);
  const small = notes
    .map((note) => `<p class="note" style="margin:0 0 12px;font-size:14px;line-height:21px;color:#5c5c5c">${escapeHtml(note)}</p>`)
    .join('');
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">' +
    `<title>${escapeHtml(title)}</title>` +
    '<style>:root{color-scheme:light dark}' +
    '@media (prefers-color-scheme:dark){.page{background:#1f1f1f!important}.note{color:#a6a6a6!important}}' +
    '@media (max-width:480px){.card{padding:24px 16px 32px!important}.notes{padding:20px 24px 0!important}.code{font-size:40px!important;letter-spacing:6px!important}}</style></head>' +
    '<body class="page" style="margin:0;padding:0;background:#fff">' +
    `<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(preview)}</div>` +
    '<table class="page" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff"><tr><td align="center" style="padding:24px 12px">' +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;font-family:${FONT};text-align:left">` +
    '<tr><td class="card" bgcolor="#090909" style="background:#090909;border-radius:24px;padding:32px 32px 40px;color:#fff">' +
    `<img src="${logo}" width="138" height="44" alt="Kopees" style="display:block;border:0;border-radius:12px;color:#fff;font-size:22px;line-height:44px;font-weight:600">` +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:28px 8px 0">' +
    `<h1 style="margin:0;font-size:28px;line-height:34px;font-weight:600;letter-spacing:-0.6px;color:#fff">${escapeHtml(title)}</h1>` +
    `${body}</td></tr></table></td></tr>` +
    `<tr><td class="notes" style="padding:24px 40px 0">${small}</td></tr>` +
    '</table></td></tr></table></body></html>'
  );
}
