/**
 * Where a workspace's data is stored (Cloudflare only). The region is part of the workspace's
 * id, so every place that knows the id also knows the region: no lookup, and no way for two
 * parts of the system to disagree. It's chosen once and never changes.
 */
import { newId } from './keys.js';

/** `eu` and `us` are guaranteed by Cloudflare. `apac` is a preference it tries to follow. */
export const REGIONS = ['eu', 'us', 'apac'] as const;
export type Region = (typeof REGIONS)[number];

export function isRegion(value: unknown): value is Region {
  return (REGIONS as readonly unknown[]).includes(value);
}

/** A new workspace id: `ws_…`, or `ws_eu_…` with a region. */
export function newWorkspaceId(region?: Region | null): string {
  return newId(region ? `ws_${region}` : 'ws');
}

/** The region in a workspace id, or null when Cloudflare chooses the location. */
export function regionOf(workspaceId: string): Region | null {
  const region = /^ws_([a-z]+)_/.exec(workspaceId)?.[1];
  return isRegion(region) ? region : null;
}
