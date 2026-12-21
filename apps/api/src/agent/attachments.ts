import type Anthropic from '@anthropic-ai/sdk';

/** A file sent with a chat message: base64 data, as Studio reads it. */
export interface AgentAttachment {
  name: string;
  mediaType: string;
  /** Base64, without a `data:` prefix. */
  data: string;
}

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const TEXT_TYPES = new Set(['text/plain', 'text/markdown', 'text/csv', 'application/json']);

export const ATTACHMENT_LIMITS = {
  files: 4,
  /** Decoded bytes. The API takes images up to 5 MB; Studio scales large ones down first. */
  imageBytes: 5 * 1024 * 1024,
  pdfBytes: 10 * 1024 * 1024,
  textBytes: 200 * 1024,
  /** Request body limit for POST /v1/agent/chat (base64 is about 4/3 of the bytes). */
  requestBytes: 24 * 1024 * 1024,
};

/** Accepted types, for the Studio file picker and error messages. */
export const ACCEPTED_ATTACHMENT_TYPES = [...IMAGE_TYPES, 'application/pdf', ...TEXT_TYPES];

const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

function decodedBytes(base64: string): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

function decodeText(base64: string): string {
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** Checks what a client sent. Returns the attachments or a message for a 400. */
export function parseAttachments(raw: unknown): { ok: true; attachments: AgentAttachment[] } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, attachments: [] };
  if (!Array.isArray(raw)) return { ok: false, error: '"attachments" must be an array' };
  if (raw.length > ATTACHMENT_LIMITS.files) return { ok: false, error: `Attach at most ${ATTACHMENT_LIMITS.files} files` };
  const attachments: AgentAttachment[] = [];
  for (const item of raw as Array<Partial<AgentAttachment>>) {
    const name = typeof item?.name === 'string' ? item.name.slice(0, 120) : 'file';
    const mediaType = typeof item?.mediaType === 'string' ? item.mediaType.toLowerCase() : '';
    const data = typeof item?.data === 'string' ? item.data.replace(/\s/g, '') : '';
    if (!data || !BASE64_RE.test(data)) return { ok: false, error: `"${name}" isn't valid base64` };
    const bytes = decodedBytes(data);
    if (IMAGE_TYPES.has(mediaType)) {
      if (bytes > ATTACHMENT_LIMITS.imageBytes) return { ok: false, error: `"${name}" is larger than 5 MB` };
    } else if (mediaType === 'application/pdf') {
      if (bytes > ATTACHMENT_LIMITS.pdfBytes) return { ok: false, error: `"${name}" is larger than 10 MB` };
    } else if (TEXT_TYPES.has(mediaType)) {
      if (bytes > ATTACHMENT_LIMITS.textBytes) return { ok: false, error: `"${name}" is larger than 200 KB` };
    } else {
      return { ok: false, error: `"${name}" has an unsupported type (${mediaType || 'unknown'}). Use images, PDFs or text files.` };
    }
    attachments.push({ name, mediaType, data });
  }
  return { ok: true, attachments };
}

/** Content blocks for the user message, placed before the text. */
export function attachmentBlocks(attachments: AgentAttachment[]): Anthropic.Beta.BetaContentBlockParam[] {
  return attachments.map((a): Anthropic.Beta.BetaContentBlockParam => {
    if (IMAGE_TYPES.has(a.mediaType)) {
      return {
        type: 'image',
        source: { type: 'base64', media_type: a.mediaType as 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif', data: a.data },
      };
    }
    if (a.mediaType === 'application/pdf') {
      return { type: 'document', title: a.name, source: { type: 'base64', media_type: 'application/pdf', data: a.data } };
    }
    return { type: 'document', title: a.name, source: { type: 'text', media_type: 'text/plain', data: decodeText(a.data) } };
  });
}
