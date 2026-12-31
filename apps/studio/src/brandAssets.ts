/** The team's own files, shared by every flow of the workspace: pictures, videos, animations, sounds, fonts and documents. The API keeps them (apps/api/src/brand.ts). */
import { useEffect, useSyncExternalStore } from 'react';
import { InteractionSchema, type Block, type Screen } from '@kopees/core';
import { apiFetch } from './apiConfig';
import { applyPlacementToBlock, makeId } from './elementCatalog';
import { setOwnFonts } from './flowFonts';
import type { LottieData } from './lottie';
import { answerOf, fileUrl, firstFrame, fitPicture, kindOf, previewUrl, unreachable, uploadFile, type FileKind } from './uploads';

const PICTURE_ROLES = ['logo', 'logo_dark', 'app_icon', 'icon', 'image'] as const;
export type BrandRole = (typeof PICTURE_ROLES)[number] | 'video' | 'animation' | 'sound' | 'font' | 'document';

export interface BrandAsset {
  file: string;
  /** Its address on the API, without the server's name. */
  path: string;
  /** What a picture is for. For everything else, what it is. */
  role: BrandRole;
  name: string;
  /** When to use it, for the team and the AI agent. */
  note: string;
  width: number | null;
  height: number | null;
  /** Not there on an API from before videos, sounds and fonts. */
  details?: {
    /** The file of a still picture of a video or an animation. */
    still?: string;
    seconds?: number;
    font?: { family: string; weight: number; italic: boolean };
  };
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
  { role: 'image', label: 'Picture' },
  { role: 'video', label: 'Video' },
  { role: 'animation', label: 'Animation' },
  { role: 'sound', label: 'Sound' },
  { role: 'font', label: 'Font' },
  { role: 'document', label: 'Document' },
];
/** What a person can choose for a picture. */
export const PICTURE_USES = BRAND_ROLES.filter(({ role }) => (PICTURE_ROLES as readonly string[]).includes(role));

export const assetKind = (asset: BrandAsset): FileKind => kindOf(asset.file);

/** The address of its picture: itself, or the still of a video or an animation. Null when there is none. */
export function picturePath(asset: BrandAsset): string | null {
  if (assetKind(asset) === 'picture') return asset.path;
  return asset.details?.still ? asset.path.replace(asset.file, asset.details.still) : null;
}

/** What a dropped picture most likely is, from its name. People can change it. */
export function guessRole(fileName: string): BrandRole {
  const words = fileName.toLowerCase().replace(/[^a-z]+/g, ' ');
  if (/favicon|app ?icon|launcher/.test(words) || /\.ico$/i.test(fileName)) return 'app_icon';
  if (/logo|wordmark|brandmark/.test(words)) return /\b(white|light|reversed|inverse|inverted|on dark)\b/.test(words) ? 'logo_dark' : 'logo';
  return /icon|glyph|symbol/.test(words) ? 'icon' : 'image';
}

/** "farlight-logo_v2.svg" as "farlight logo v2". */
const nameFrom = (fileName: string): string => fileName.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim().slice(0, NAME_CHARS).trim() || 'File';

/** Kept between visits and shared by the panels: undefined before the first answer, null on a server without them. */
let assets: BrandAsset[] | null | undefined;
const watchers = new Set<() => void>();
const inOrder = (list: BrandAsset[]) => BRAND_ROLES.flatMap(({ role }) => list.filter((a) => a.role === role));

export const currentAssets = (): BrandAsset[] => assets ?? [];

export function setAssets(next: BrandAsset[] | null): void {
  assets = next && inOrder(next);
  setOwnFonts(currentAssets().flatMap((a) => (a.details?.font ? [{ ...a.details.font, url: fileUrl(a.path) }] : [])));
  watchers.forEach((tell) => tell());
}

const subscribe = (tell: () => void) => {
  watchers.add(tell);
  return () => void watchers.delete(tell);
};

/** The assets as they are now, fetched again when the part that shows them opens. */
export function useBrandAssets(onError?: (err: unknown) => void): BrandAsset[] | null | undefined {
  useEffect(() => {
    listBrandAssets().then(setAssets, (err: unknown) => onError?.(err));
    // Only when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return useSyncExternalStore(subscribe, () => assets, () => assets);
}

/** The workspace's brand assets, or null when this server has no place for them. */
export async function listBrandAssets(): Promise<BrandAsset[] | null> {
  const res = await apiFetch('/v1/brand').catch(unreachable);
  // 404: an API from before brand assets.
  if (res.status === 501 || res.status === 404) return null;
  return ((await answerOf(res)) as { assets: BrandAsset[] }).assets;
}

/** Without `still` and `seconds`, those of a file that's already there stay. */
export async function saveBrandAsset(file: string, { role, name, note, still, seconds }: BrandDetails & { still?: string; seconds?: number }): Promise<BrandAsset> {
  const res = await apiFetch(`/v1/brand/${file}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role, name, note, still, seconds }),
  }).catch(unreachable);
  return ((await answerOf(res)) as { asset: BrandAsset }).asset;
}

export async function removeBrandAsset(file: string): Promise<void> {
  const res = await apiFetch(`/v1/brand/${file}`, { method: 'DELETE' }).catch(unreachable);
  if (!res.ok) await answerOf(res);
}

/** A picture of a stored video or animation, and how long an animation is. */
async function lookInside(stored: { path: string; name: string }, kind: FileKind): Promise<{ picture: File | null; seconds?: number }> {
  if (kind === 'video') return { picture: await firstFrame(previewUrl(stored.path), stored.name) };
  const [{ stillOf }, res] = await Promise.all([import('./lottie'), fetch(previewUrl(stored.path))]);
  const data = (await res.json()) as LottieData;
  return { picture: await stillOf(data, stored.name), seconds: Math.round(((data.op - data.ip) / data.fr) * 10) / 10 };
}

/** Uploads a file as an asset. One that's already there keeps its name and note. */
export async function addBrandAsset(file: File, existing: BrandAsset[], onWork?: (part: number) => void): Promise<BrandAsset> {
  const stored = await uploadFile(file, { documents: true, onWork });
  const known = existing.find((a) => a.file === stored.file);
  const details = { role: known?.role ?? guessRole(file.name), name: known?.name ?? nameFrom(file.name), note: known?.note ?? '' };
  const kind = kindOf(stored.file);
  let { seconds } = stored;
  let still: string | undefined;
  if ((kind === 'video' || kind === 'lottie') && !known?.details?.still) {
    const inside = await lookInside(stored, kind);
    seconds ??= inside.seconds;
    if (inside.picture) still = (await uploadFile(inside.picture)).file;
  }
  return saveBrandAsset(stored.file, { ...details, still, seconds });
}

/** How wide each kind is when it's added to a screen. */
const WIDTHS: Partial<Record<BrandRole, number>> = { logo: 160, logo_dark: 160, app_icon: 96, icon: 64 };

const pictureOf = (asset: BrandAsset, size: { width: number; height: number }, fit: 'cover' | 'contain') => ({
  kind: 'image_url' as const,
  url: fileUrl(picturePath(asset) ?? asset.path),
  ...(assetKind(asset) === 'video' && { video: { url: fileUrl(asset.path), loop: true } }),
  alt: asset.name,
  cacheWithNextImage: false,
  ...size,
  fit,
});

/** True when a click can add it to a screen, and not only play it or open its details. */
export const canPlace = (asset: BrandAsset): boolean => {
  const kind = assetKind(asset);
  return kind === 'picture' || kind === 'lottie' || (kind === 'video' && !!asset.details?.still);
};

/** The element a click adds to the screen. */
export function brandBlock(asset: BrandAsset): Block {
  const size = fitPicture({ width: asset.width ?? 0, height: asset.height ?? 0 }, WIDTHS[asset.role] ?? 300);
  const still = picturePath(asset);
  const media =
    assetKind(asset) === 'lottie'
      ? { kind: 'lottie_url' as const, url: fileUrl(asset.path), loop: true, speed: 1, height: Math.min(280, still ? size.height : 200), ...(still && { stillUrl: fileUrl(still) }) }
      : pictureOf(asset, size, asset.role === 'image' || asset.role === 'video' ? 'cover' : 'contain');
  return applyPlacementToBlock({ id: makeId('media'), type: 'media', media, align: 'center' } as Block, 'body_flow');
}

/** The screen with a sound that plays when it opens, in place of one it already had. */
export function withOpeningSound(screen: Screen, asset: BrandAsset): Screen {
  const others = (screen.interactions ?? []).filter((i) => !(i.on === 'open' && i.sound && i.steps.length === 0));
  if (others.length >= 12) return screen;
  let n = 1;
  while (others.some((i) => i.id === `sound_${n}`)) n++;
  return { ...screen, interactions: [...others, InteractionSchema.parse({ id: `sound_${n}`, on: 'open', sound: { source: fileUrl(asset.path) } })] };
}

/** The asset behind the whole screen, with the shade and blur the screen already has. */
export function brandBackground(asset: BrandAsset, current: Screen['backgroundMedia']): NonNullable<Screen['backgroundMedia']> {
  return { ...(current ?? { overlayOpacity: 30, blurPx: 0 }), media: pictureOf(asset, { width: 393, height: 852 }, 'cover') };
}
