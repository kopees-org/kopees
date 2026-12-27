/**
 * Pictures, videos and animations a workspace uploads for its flows.
 *
 * A file's name is made from its content, so it never changes at an address and can be cached
 * forever, and uploading the same file twice stores it once. Phones load files without a key,
 * like flows: anyone who has the address can open it.
 *
 * SVG isn't accepted: it can hold scripts, and phones can't draw it. Studio turns it into a
 * picture before uploading.
 */
import type { Context } from 'hono';

export const FILE_LIMITS = {
  /** Videos too: a flow has to open quickly. */
  pictureBytes: 5 * 1024 * 1024,
  /** Animations are read as JSON, on the phone too. */
  lottieBytes: 1024 * 1024,
  /** For one workspace. */
  files: 500,
  totalBytes: 100 * 1024 * 1024,
} as const;

const TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  mp4: 'video/mp4',
  json: 'application/json',
} as const;
type Extension = keyof typeof TYPES;

/** Both end up in storage paths, so nothing else gets through. */
const WORKSPACE_ID = /^[A-Za-z0-9_-]{1,100}$/;
const FILE_NAME = /^[0-9a-f]{32}\.(png|jpg|webp|gif|mp4|json)$/;
const MAX_LABEL = 100;

export interface StoredFile {
  /** `<hash>.<extension>`: the last part of its address. */
  file: string;
  /** What the person called it. */
  name: string;
  bytes: number;
  uploadedAt: string;
}

/** Where files are kept. Callers check the workspace id and file name first. */
export interface FileStore {
  put(workspaceId: string, file: string, body: Uint8Array<ArrayBuffer>, name: string): Promise<void>;
  read(workspaceId: string, file: string): Promise<ReadableStream | Uint8Array<ArrayBuffer> | null>;
  /** Every file of a workspace, in any order. */
  list(workspaceId: string): Promise<StoredFile[]>;
  remove(workspaceId: string, file: string): Promise<void>;
  removeAll(workspaceId: string): Promise<void>;
}

export class FileError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 409 | 413,
  ) {
    super(message);
    this.name = 'FileError';
  }
}

export const isFileName = (file: string): boolean => FILE_NAME.test(file);

/** The path of a file on the API. Studio puts the API's public address before it. */
export const filePath = (workspaceId: string, file: string): string => `/v1/files/${workspaceId}/${file}`;

function pictureType(b: Uint8Array): Extension | null {
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0x89 && text(1, 8) === 'PNG\r\n\x1a\n') return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'webp';
  if (text(0, 6) === 'GIF87a' || text(0, 6) === 'GIF89a') return 'gif';
  return null;
}

/** The brands of MP4 files. The same container also holds HEIC pictures and QuickTime movies. */
const MP4_BRAND = /^(isom|iso\d|mp4\d|avc1|M4V |MSNV|dash)$/;

/**
 * An MP4 video every phone can play, without its notes and its sound track, or null for any other
 * file. Notes can hold the place a phone filmed at. A sound track would stop the music someone is
 * listening to. Both are emptied rather than cut out, so everything else stays where the file says
 * it is. The recorded sound itself is still in the file, but no player finds it.
 */
function cleanVideo(upload: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> | null {
  const text = (at: number) => String.fromCharCode(...upload.subarray(at, at + 4));
  if (text(4) !== 'ftyp' || !MP4_BRAND.test(text(8))) return null;
  const bytes = upload.slice();
  const view = new DataView(bytes.buffer);
  const blank = (at: number, end: number) => {
    bytes.set([0x66, 0x72, 0x65, 0x65], at + 4); // "free"
    bytes.fill(0, at + 8, end);
  };
  let playable = false;

  /** The parts between two places, each as [where it starts, its name, where its content starts, where it ends]. */
  function* parts(from: number, to: number): Generator<[number, string, number, number]> {
    for (let at = from; at + 8 <= to; ) {
      let size = view.getUint32(at);
      let head = 8;
      if (size === 1 && at + 16 <= to) {
        size = Number(view.getBigUint64(at + 8));
        head = 16;
      } else if (size === 0) size = to - at;
      if (size < head || at + size > to) throw new FileError('This video is damaged. Save it as MP4 again.', 400);
      yield [at, text(at + 4), at + head, at + size];
      at += size;
    }
  }
  /** What a track holds: `vide`, `soun` or something else. */
  const trackKind = (from: number, to: number): string => {
    for (const [, name, start, end] of parts(from, to)) {
      if (name === 'hdlr') return text(start + 8);
      if (name === 'mdia') return trackKind(start, end);
    }
    return '';
  };
  /** The format of a track's pictures, such as `avc1` for H.264. */
  const trackFormat = (from: number, to: number): string => {
    for (const [, name, start, end] of parts(from, to)) {
      if (name === 'stsd') return text(start + 12);
      if (['mdia', 'minf', 'stbl'].includes(name)) {
        const found = trackFormat(start, end);
        if (found) return found;
      }
    }
    return '';
  };

  for (const [at, name, start, end] of parts(0, bytes.length)) {
    if (name === 'udta' || name === 'meta' || name === 'uuid') blank(at, end);
    if (name !== 'moov') continue;
    for (const [inner, part, from, to] of parts(start, end)) {
      if (part === 'udta' || part === 'meta' || part === 'uuid') blank(inner, to);
      if (part !== 'trak') continue;
      if (trackKind(from, to) !== 'vide') {
        blank(inner, to);
        continue;
      }
      if (!/^avc[13]$/.test(trackFormat(from, to))) throw new FileError('Some phones can’t play this video. Save it as MP4 with H.264.', 400);
      playable = true;
      for (const [deep, note, , until] of parts(from, to)) if (note === 'udta' || note === 'meta') blank(deep, until);
    }
  }
  if (!playable) throw new FileError('There is no video in this file', 400);
  return bytes;
}

/**
 * A Lottie animation without its expressions, or null for any other JSON. Expressions are
 * JavaScript that web players run; the phone players skip them.
 */
function cleanLottie(bytes: Uint8Array): Uint8Array<ArrayBuffer> | null {
  let animation: unknown;
  try {
    // An animated property is { a, k } and its expression is the text in `x`.
    animation = JSON.parse(new TextDecoder().decode(bytes), (key, value: unknown) =>
      key === 'x' && typeof value === 'string' ? undefined : value,
    );
  } catch {
    return null;
  }
  const a = animation as Record<string, unknown> | null;
  const isLottie = typeof a === 'object' && a !== null && Array.isArray(a.layers) && [a.w, a.h, a.fr, a.op].every((n) => typeof n === 'number');
  return isLottie ? new TextEncoder().encode(JSON.stringify(a)) : null;
}

const megabytes = (bytes: number) => `${bytes / 1024 / 1024} MB`;

/** Checks and stores an upload. What it is comes from its content, never from its name. */
export async function saveFile(store: FileStore, workspaceId: string, upload: Uint8Array<ArrayBuffer>, name: string): Promise<StoredFile> {
  if (!WORKSPACE_ID.test(workspaceId)) throw new FileError('This workspace can’t store files', 400);
  if (upload.byteLength > FILE_LIMITS.pictureBytes) throw new FileError(`Files can be up to ${megabytes(FILE_LIMITS.pictureBytes)}`, 413);

  let body = upload;
  let extension = pictureType(upload);
  const video = extension ? null : cleanVideo(upload);
  if (video) {
    body = video;
    extension = 'mp4';
  }
  if (!extension) {
    if (upload.byteLength > FILE_LIMITS.lottieBytes) {
      throw new FileError(`Use a PNG, JPEG, WebP or GIF picture, an MP4 video, or a Lottie animation up to ${megabytes(FILE_LIMITS.lottieBytes)}`, 413);
    }
    const lottie = cleanLottie(upload);
    if (!lottie) throw new FileError('Use a PNG, JPEG, WebP or GIF picture, an MP4 video, or a Lottie animation (.json)', 400);
    body = lottie;
    extension = 'json';
  }

  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', body)).slice(0, 16);
  const file = `${Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('')}.${extension}`;
  const existing = await store.list(workspaceId);
  const same = existing.find((f) => f.file === file);
  if (same) return same;
  if (existing.length >= FILE_LIMITS.files) throw new FileError(`A workspace can have up to ${FILE_LIMITS.files} files. Delete one you don’t use.`, 409);
  if (existing.reduce((sum, f) => sum + f.bytes, 0) + body.byteLength > FILE_LIMITS.totalBytes) {
    throw new FileError(`A workspace can store up to ${megabytes(FILE_LIMITS.totalBytes)}. Delete files you don’t use.`, 409);
  }
  // eslint-disable-next-line no-control-regex
  const label = name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_LABEL) || file;
  await store.put(workspaceId, file, body, label);
  return { file, name: label, bytes: body.byteLength, uploadedAt: new Date().toISOString() };
}

/**
 * The part of a file that was asked for. Safari and other Apple players only play a video from a
 * server that can do this. Files are small, so the whole one is read first.
 */
export async function partOf(whole: Response, range: string | undefined): Promise<Response> {
  const asked = /^bytes=(\d*)-(\d*)$/.exec(range ?? '');
  if (whole.status !== 200 || !asked || (!asked[1] && !asked[2])) return whole;
  const bytes = new Uint8Array(await whole.arrayBuffer());
  const last = bytes.length - 1;
  const from = asked[1] ? Number(asked[1]) : Math.max(0, bytes.length - Number(asked[2]));
  const to = asked[1] && asked[2] ? Math.min(last, Number(asked[2])) : last;
  const headers = new Headers(whole.headers);
  headers.delete('Content-Length');
  if (from > to) {
    headers.set('Content-Range', `bytes */${bytes.length}`);
    headers.set('Cache-Control', 'no-store');
    return new Response(null, { status: 416, headers });
  }
  headers.set('Content-Range', `bytes ${from}-${to}/${bytes.length}`);
  return new Response(bytes.slice(from, to + 1), { status: 206, headers });
}

/** `GET /v1/files/:workspace/:file`: public, like flows. */
export async function respondWithFile(c: Context, store: FileStore | undefined): Promise<Response> {
  const { workspace = '', file = '' } = c.req.param() as Record<string, string | undefined>;
  const found = store && WORKSPACE_ID.test(workspace) && isFileName(file);
  const etag = `"${file}"`;
  const unchanged = found && c.req.header('If-None-Match') === etag;
  const body = found && !unchanged ? await store.read(workspace, file) : null;
  const headers: Record<string, string> = {
    'Access-Control-Allow-Origin': '*',
    // Studio shows them on its own address.
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  };
  if (!body && !unchanged) return Response.json({ error: 'File not found' }, { status: 404, headers });
  Object.assign(headers, { ETag: etag, 'Cache-Control': 'public, max-age=31536000, immutable', 'Accept-Ranges': 'bytes' });
  if (unchanged) return new Response(null, { status: 304, headers });
  return new Response(body, { headers: { ...headers, 'Content-Type': TYPES[file.split('.')[1] as Extension] } });
}

/** For development and tests: files are gone after a restart. */
export class MemoryFileStore implements FileStore {
  private readonly workspaces = new Map<string, Map<string, StoredFile & { body: Uint8Array<ArrayBuffer> }>>();

  async put(workspaceId: string, file: string, body: Uint8Array<ArrayBuffer>, name: string): Promise<void> {
    const files = this.workspaces.get(workspaceId) ?? new Map();
    files.set(file, { file, name, bytes: body.byteLength, uploadedAt: new Date().toISOString(), body });
    this.workspaces.set(workspaceId, files);
  }

  async read(workspaceId: string, file: string): Promise<Uint8Array<ArrayBuffer> | null> {
    return this.workspaces.get(workspaceId)?.get(file)?.body ?? null;
  }

  async list(workspaceId: string): Promise<StoredFile[]> {
    return [...(this.workspaces.get(workspaceId)?.values() ?? [])].map(({ body: _body, ...file }) => file);
  }

  async remove(workspaceId: string, file: string): Promise<void> {
    this.workspaces.get(workspaceId)?.delete(file);
  }

  async removeAll(workspaceId: string): Promise<void> {
    this.workspaces.delete(workspaceId);
  }
}
