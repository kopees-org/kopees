/**
 * Brand assets: the uploaded files a team works with, such as its logo, pictures, videos,
 * animations, sounds, fonts and brand guide. All its flows share them, and the Studio agent uses
 * them to build screens (agent/brand.ts).
 */
import { z } from 'zod';
import type { SqlDatabase } from './db/sql.js';
import { FILE_LIMITS, fileKind, isFileName } from './files.js';
import type { FontInfo } from './fontFile.js';

/** What a picture is for. */
const PICTURE_ROLES = ['logo', 'logo_dark', 'app_icon', 'icon', 'image'] as const;
/** The order the agent reads them in. For anything but a picture, the role is the kind of file. */
export const BRAND_ROLES = ['logo', 'logo_dark', 'app_icon', 'font', 'document', 'icon', 'video', 'animation', 'sound', 'image'] as const;
export type BrandRole = (typeof BRAND_ROLES)[number];

/** As many as a workspace can have files. */
export const BRAND_LIMITS = { assets: FILE_LIMITS.files, nameChars: 60, noteChars: 200 } as const;

export interface AssetDetails {
  /** The file of a still picture of a video or an animation. */
  still?: string;
  /** How long a video, an animation or a sound is. */
  seconds?: number;
  font?: FontInfo;
}

export interface BrandAsset {
  /** The uploaded file, `<hash>.<extension>`. It's in the list once, so this is its id too. */
  file: string;
  role: BrandRole;
  name: string;
  /** When to use it, in the team's words. */
  note: string;
  /** In pixels, of the file or its still picture. Null when it doesn't say, or has no size. */
  width: number | null;
  height: number | null;
  addedAt: string;
  details: AssetDetails;
}

/** One line, without control characters. */
const line = (max: number) =>
  z
    .string()
    // eslint-disable-next-line no-control-regex
    .transform((s) => s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim())
    .pipe(z.string().max(max));

const isPicture = (file: string): boolean => isFileName(file) && fileKind(file) === 'image';

export const BrandAssetBody = z.object({
  role: z.enum(BRAND_ROLES),
  name: line(BRAND_LIMITS.nameChars).pipe(z.string().min(1)),
  note: line(BRAND_LIMITS.noteChars).default(''),
  still: z.string().refine(isPicture).optional(),
  seconds: z.number().min(0).max(86_400).optional(),
});

/** The role a file can have: pictures the one asked for, everything else its kind. */
export function roleOf(file: string, asked: BrandRole): BrandRole {
  const kind = fileKind(file);
  if (kind !== 'image') return kind;
  return (PICTURE_ROLES as readonly string[]).includes(asked) ? asked : 'image';
}

export interface BrandStore {
  /** In the order of BRAND_ROLES, then the oldest first. */
  list(workspaceId: string): Promise<BrandAsset[]>;
  /** Adds an asset, or changes the one with the same file. */
  put(workspaceId: string, asset: BrandAsset): Promise<void>;
  remove(workspaceId: string, file: string): Promise<void>;
}

const inOrder = (assets: BrandAsset[]) =>
  assets.sort((a, b) => BRAND_ROLES.indexOf(a.role) - BRAND_ROLES.indexOf(b.role) || a.addedAt.localeCompare(b.addedAt) || a.file.localeCompare(b.file));

/** For development and tests: gone after a restart, like the files of MemoryFileStore. */
export class InMemoryBrandStore implements BrandStore {
  private readonly workspaces = new Map<string, Map<string, BrandAsset>>();

  async list(workspaceId: string) {
    return inOrder([...(this.workspaces.get(workspaceId)?.values() ?? [])]);
  }
  async put(workspaceId: string, asset: BrandAsset) {
    const assets = this.workspaces.get(workspaceId) ?? new Map<string, BrandAsset>();
    this.workspaces.set(workspaceId, assets.set(asset.file, asset));
  }
  async remove(workspaceId: string, file: string) {
    this.workspaces.get(workspaceId)?.delete(file);
  }
}

/** In the `brand_assets` table (migrations/0019 and 0024). */
export class SqlBrandStore implements BrandStore {
  constructor(private readonly db: SqlDatabase) {}

  async list(workspaceId: string) {
    const { results } = await this.db
      .prepare('SELECT file, role, name, note, width, height, added_at AS addedAt, details FROM brand_assets WHERE workspace_id = ?')
      .bind(workspaceId)
      .all<Omit<BrandAsset, 'details'> & { details: string }>();
    return inOrder(results.map((row) => ({ ...row, details: JSON.parse(row.details) as AssetDetails })));
  }
  async put(workspaceId: string, a: BrandAsset) {
    await this.db
      .prepare(
        `INSERT INTO brand_assets (workspace_id, file, role, name, note, width, height, added_at, details) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (workspace_id, file) DO UPDATE SET role = excluded.role, name = excluded.name, note = excluded.note,
           width = excluded.width, height = excluded.height, details = excluded.details`,
      )
      .bind(workspaceId, a.file, a.role, a.name, a.note, a.width, a.height, a.addedAt, JSON.stringify(a.details))
      .run();
  }
  async remove(workspaceId: string, file: string) {
    await this.db.prepare('DELETE FROM brand_assets WHERE workspace_id = ? AND file = ?').bind(workspaceId, file).run();
  }
}

/** The size written in a PNG, GIF, WebP or JPEG picture, or null. */
export function pictureSize(b: Uint8Array): { width: number; height: number } | null {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  const size = (width: number, height: number) => (width > 0 && height > 0 ? { width, height } : null);
  try {
    if (b[0] === 0x89 && text(12, 16) === 'IHDR') return size(view.getUint32(16), view.getUint32(20));
    if (text(0, 3) === 'GIF') return size(view.getUint16(6, true), view.getUint16(8, true));
    if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') {
      const kind = text(12, 16);
      if (kind === 'VP8X') return size((view.getUint32(24, true) & 0xffffff) + 1, (view.getUint32(26, true) >>> 8) + 1);
      if (kind === 'VP8 ') return size(view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
      if (kind !== 'VP8L') return null;
      const bits = view.getUint32(21, true);
      return size((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
    if (b[0] !== 0xff || b[1] !== 0xd8) return null;
    for (let at = 2; b[at] === 0xff; at += 2 + view.getUint16(at + 2)) {
      const marker = b[at + 1]!;
      // Every "start of frame" marker. C4, C8 and CC are something else.
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return size(view.getUint16(at + 7), view.getUint16(at + 5));
    }
  } catch {
    // The file ends too early.
  }
  return null;
}

/** All of a stored file, whichever way its store hands it out. */
export async function bytesOf(body: ReadableStream | Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  return body instanceof Uint8Array ? body : new Uint8Array(await new Response(body).arrayBuffer());
}
