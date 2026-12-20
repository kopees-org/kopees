import type { Flow, Theme, VisualMedia } from '@kopees/core';

/** One media item used somewhere in the flow, with where it lives so the editor can select it. */
export interface MediaAsset {
  key: string;
  label: string;
  kind: VisualMedia['kind'];
  screenId: string;
  screenName: string;
  /** The block that uses it, or null for a screen background. */
  blockId: string | null;
}

export interface ColorAsset {
  token: keyof Theme;
  label: string;
  value: string;
}

const MEDIA_KINDS = new Set<VisualMedia['kind']>([
  'emoji',
  'icon3d',
  'illustration',
  'image_url',
  'device_asset',
  'lottie_url',
  'lottie_asset',
]);

const KIND_LABELS: Record<VisualMedia['kind'], string> = {
  emoji: 'Emoji',
  icon3d: '3D icon',
  illustration: 'Illustration',
  image_url: 'Image',
  device_asset: 'App image',
  lottie_url: 'Lottie',
  lottie_asset: 'App Lottie',
};

function isMedia(value: unknown): value is VisualMedia {
  return (
    typeof value === 'object' &&
    value !== null &&
    MEDIA_KINDS.has((value as { kind?: unknown }).kind as VisualMedia['kind'])
  );
}

function fileName(url: string): string {
  try {
    const last = new URL(url).pathname.split('/').filter(Boolean).pop();
    return last ? decodeURIComponent(last) : url;
  } catch {
    return url;
  }
}

export function mediaName(media: VisualMedia): string {
  switch (media.kind) {
    case 'emoji':
      return media.value;
    case 'icon3d':
    case 'illustration':
      return media.name.replace(/_/g, ' ');
    case 'image_url':
    case 'lottie_url':
      return fileName(media.url);
    case 'device_asset':
    case 'lottie_asset':
      return media.assetKey;
  }
}

/** Every media object in a value, found by walking it (blocks nest media in different fields). */
function collectMedia(value: unknown, out: VisualMedia[]): void {
  if (Array.isArray(value)) {
    for (const item of value) collectMedia(item, out);
    return;
  }
  if (typeof value !== 'object' || value === null) return;
  if (isMedia(value)) {
    out.push(value);
    return;
  }
  for (const child of Object.values(value)) collectMedia(child, out);
}

/** Media used in the flow, one entry per distinct item per screen, in screen order. */
export function collectMediaAssets(flow: Flow): MediaAsset[] {
  const assets: MediaAsset[] = [];
  for (const screen of flow.screens) {
    const seen = new Set<string>();
    const add = (media: VisualMedia, blockId: string | null) => {
      const id = `${media.kind}:${mediaName(media)}`;
      if (seen.has(id)) return;
      seen.add(id);
      assets.push({
        key: `${screen.id}:${blockId ?? 'background'}:${id}`,
        label: mediaName(media),
        kind: media.kind,
        screenId: screen.id,
        screenName: screen.name,
        blockId,
      });
    };
    for (const block of screen.blocks) {
      const found: VisualMedia[] = [];
      collectMedia(block, found);
      for (const media of found) add(media, block.id);
    }
    const { blocks: _blocks, ...rest } = screen;
    const background: VisualMedia[] = [];
    collectMedia(rest, background);
    for (const media of background) add(media, null);
  }
  return assets;
}

export function mediaKindLabel(kind: VisualMedia['kind']): string {
  return KIND_LABELS[kind];
}

const COLOR_TOKENS: Array<[keyof Theme, string]> = [
  ['primary', 'Primary'],
  ['accent', 'Accent'],
  ['background', 'Background'],
  ['surface', 'Surface'],
  ['surfaceActive', 'Surface active'],
  ['border', 'Border'],
  ['textPrimary', 'Text'],
  ['textSecondary', 'Text secondary'],
  ['primaryText', 'Text on primary'],
];

/** The theme's color tokens, in a stable, designer-friendly order. */
export function collectColorAssets(theme: Theme): ColorAsset[] {
  return COLOR_TOKENS.flatMap(([token, label]) => {
    const value = theme[token];
    return typeof value === 'string' ? [{ token, label, value: value.toUpperCase() }] : [];
  });
}
