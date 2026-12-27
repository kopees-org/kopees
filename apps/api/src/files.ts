/**
 * Pictures and animations a workspace uploads for its flows.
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
  json: 'application/json',
} as const;
type Extension = keyof typeof TYPES;

/** Both end up in storage paths, so nothing else gets through. */
const WORKSPACE_ID = /^[A-Za-z0-9_-]{1,100}$/;
const FILE_NAME = /^[0-9a-f]{32}\.(png|jpg|webp|gif|json)$/;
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
  if (!extension) {
    if (upload.byteLength > FILE_LIMITS.lottieBytes) {
      throw new FileError(`Use a PNG, JPEG, WebP or GIF picture, or a Lottie animation up to ${megabytes(FILE_LIMITS.lottieBytes)}`, 413);
    }
    const lottie = cleanLottie(upload);
    if (!lottie) throw new FileError('Use a PNG, JPEG, WebP or GIF picture, or a Lottie animation (.json)', 400);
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
  Object.assign(headers, { ETag: etag, 'Cache-Control': 'public, max-age=31536000, immutable' });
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
