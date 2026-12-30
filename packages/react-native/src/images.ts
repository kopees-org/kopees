import { getScreenById, getScreenOutgoingTransitions, resolveScreenForMode, type ColorMode, type Flow } from '@kopees/core';

/** Background images are requested at this width, whatever the phone. */
export const BACKGROUND_IMAGE_WIDTH = 1080;

export function buildImageUri(url: string, cacheWithNextImage: boolean, nextImageBaseUrl?: string, width = 640): string {
  if (!cacheWithNextImage || !nextImageBaseUrl) return url;
  let end = nextImageBaseUrl.length;
  while (nextImageBaseUrl[end - 1] === '/') end--;
  const origin = nextImageBaseUrl.slice(0, end);
  return `${origin}/_next/image?url=${encodeURIComponent(url)}&w=${width}&q=80`;
}

/**
 * The images on the screens that can come right after this one, with the exact addresses the
 * renderer will ask for (another address would be another download). Only one step ahead, so
 * people don't spend data on screens they may never see.
 */
export function upcomingImages(flow: Flow, screenId: string, mode: ColorMode, nextImageBaseUrl?: string): string[] {
  const screen = getScreenById(flow, screenId);
  if (!screen) return [];
  const uris = new Set<string>();
  const collect = (value: unknown, background = false): void => {
    if (typeof value !== 'object' || value === null) return;
    const media = value as { kind?: unknown; url?: unknown; width?: unknown; cacheWithNextImage?: unknown; photo?: unknown; stillUrl?: unknown; iconUrl?: unknown };
    if (media.kind === 'image_url' && typeof media.url === 'string') {
      const width = background ? BACKGROUND_IMAGE_WIDTH : Number(media.width) * 2;
      uris.add(buildImageUri(media.url, media.cacheWithNextImage === true, nextImageBaseUrl, width));
      return;
    }
    // A background in parts is drawn from its parts.
    if (background && Array.isArray((value as { layers?: unknown }).layers)) {
      const { layers } = value as { layers: Array<{ url: string }> };
      if (layers.length > 0) {
        for (const { url } of layers) uris.add(url);
        return;
      }
    }
    // A photo on a card, an animation's still picture and an icon are asked for as they are.
    for (const own of ['photo', 'stillUrl', 'iconUrl'] as const) if (typeof media[own] === 'string') uris.add(media[own]);
    // `modes` holds the other color mode's overrides, which are already applied for this one.
    for (const [key, child] of Object.entries(value)) if (key !== 'modes') collect(child, background || key === 'backgroundMedia');
  };
  for (const { target } of getScreenOutgoingTransitions(flow, screen)) {
    const next = getScreenById(flow, target);
    if (next) collect(resolveScreenForMode(next, mode));
  }
  return [...uris];
}
