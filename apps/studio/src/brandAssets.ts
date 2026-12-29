/** The app's logo, icons and pictures, shared by every flow of the workspace. The API keeps them (apps/api/src/brand.ts). */
import type { Block, Screen } from '@kopees/core';
import { apiFetch } from './apiConfig';
import { applyPlacementToBlock, makeId } from './elementCatalog';
import { answerOf, fileUrl, fitPicture, unreachable, uploadFile } from './uploads';

export type BrandRole = 'logo' | 'logo_dark' | 'app_icon' | 'icon' | 'image';

export interface BrandAsset {
  file: string;
  /** Its address on the API, without the server's name. */
  path: string;
  role: BrandRole;
  name: string;
  /** When to use it, for the team and the AI agent. */
  note: string;
  width: number | null;
  height: number | null;
}
export type BrandDetails = Pick<BrandAsset, 'role' | 'name' | 'note'>;

/** As BRAND_LIMITS in the API. */
export const NAME_CHARS = 60;
export const NOTE_CHARS = 200;

export const BRAND_ROLES: Array<{ role: BrandRole; label: string }> = [
  { role: 'logo', label: 'Logo' },
  { role: 'logo_dark', label: 'Logo on dark' },
  { role: 'app_icon', label: 'App icon' },
  { role: 'icon', label: 'Icon' },
  { role: 'image', label: 'Image' },
];

/** What a dropped file most likely is, from its name. People can change it. */
export function guessRole(fileName: string): BrandRole {
  const words = fileName.toLowerCase().replace(/[^a-z]+/g, ' ');
  if (/favicon|app ?icon|launcher/.test(words) || /\.ico$/i.test(fileName)) return 'app_icon';
  if (/logo|wordmark|brandmark/.test(words)) return /\b(white|light|reversed|inverse|inverted|on dark)\b/.test(words) ? 'logo_dark' : 'logo';
  return /icon|glyph|symbol/.test(words) ? 'icon' : 'image';
}

/** "farlight-logo_v2.svg" as "farlight logo v2". */
const nameFrom = (fileName: string): string => fileName.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim().slice(0, NAME_CHARS).trim() || 'Picture';

/** The workspace's brand assets, or null when this server has no place for them. */
export async function listBrandAssets(): Promise<BrandAsset[] | null> {
  const res = await apiFetch('/v1/brand').catch(unreachable);
  // 404: an API from before brand assets.
  if (res.status === 501 || res.status === 404) return null;
  return ((await answerOf(res)) as { assets: BrandAsset[] }).assets;
}

export async function saveBrandAsset(file: string, { role, name, note }: BrandDetails): Promise<BrandAsset> {
  const res = await apiFetch(`/v1/brand/${file}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role, name, note }),
  }).catch(unreachable);
  return ((await answerOf(res)) as { asset: BrandAsset }).asset;
}

export async function removeBrandAsset(file: string): Promise<void> {
  const res = await apiFetch(`/v1/brand/${file}`, { method: 'DELETE' }).catch(unreachable);
  if (!res.ok) await answerOf(res);
}

/** Uploads a picture as a brand asset. One that's already there keeps its name and note. */
export async function addBrandAsset(file: File, role: BrandRole | undefined, existing: BrandAsset[]): Promise<BrandAsset> {
  const stored = await uploadFile(file);
  const known = existing.find((a) => a.file === stored.file);
  return saveBrandAsset(stored.file, { name: known?.name ?? nameFrom(file.name), note: known?.note ?? '', role: role ?? known?.role ?? guessRole(file.name) });
}

/** How wide each kind is when it's added to a screen. */
const WIDTHS: Record<BrandRole, number> = { logo: 160, logo_dark: 160, app_icon: 96, icon: 64, image: 300 };

const pictureOf = (asset: BrandAsset, size: { width: number; height: number }, fit: 'cover' | 'contain') => ({
  kind: 'image_url' as const,
  url: fileUrl(asset.path),
  alt: asset.name,
  cacheWithNextImage: false,
  ...size,
  fit,
});

/** The element a click adds to the screen. */
export function brandBlock(asset: BrandAsset): Block {
  const size = fitPicture({ width: asset.width ?? 0, height: asset.height ?? 0 }, WIDTHS[asset.role]);
  return applyPlacementToBlock(
    { id: makeId('media'), type: 'media', media: pictureOf(asset, size, asset.role === 'image' ? 'cover' : 'contain'), align: 'center' } as Block,
    'body_flow',
  );
}

/** The asset behind the whole screen, with the shade and blur the screen already has. */
export function brandBackground(asset: BrandAsset, current: Screen['backgroundMedia']): NonNullable<Screen['backgroundMedia']> {
  return { ...(current ?? { overlayOpacity: 30, blurPx: 0 }), media: pictureOf(asset, { width: 393, height: 852 }, 'cover') };
}
