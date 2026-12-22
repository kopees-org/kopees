import type { PlatformWeights } from '@kopees/core';

export const NO_USERS = 'No users';

interface Share {
  weight: number;
  platformWeights?: PlatformWeights;
}

/** The share of users on each platform. A platform without its own split uses the shared one. */
export function platformShares({ weight, platformWeights }: Share): { ios: number; android: number } {
  return { ios: platformWeights?.ios ?? weight, android: platformWeights?.android ?? weight };
}

/** "100%", "iOS 50% · Android 100%" or "No users". */
export function shareLabel(share: Share): string {
  const { ios, android } = platformShares(share);
  if (ios === android) return ios > 0 ? `${ios}%` : NO_USERS;
  return `iOS ${ios}% · Android ${android}%`;
}

/** One published flow in the traffic editor. */
export interface TrafficRow {
  variantId: string;
  name: string;
  ios: number;
  android: number;
}

/** Whole percentages that add up to 100, as even as they can be. */
export function evenShares(count: number): number[] {
  const base = Math.floor(100 / count);
  return Array.from({ length: count }, (_, i) => base + (i < 100 - base * count ? 1 : 0));
}

export function trafficTotal(rows: TrafficRow[], platform: 'ios' | 'android'): number {
  return rows.reduce((sum, row) => sum + row[platform], 0);
}

/**
 * The body of `PUT /v1/studio/placements/:placement/traffic`. With separate splits, anything
 * that isn't iOS or Android gets the iOS one.
 */
export function toTraffic(rows: TrafficRow[], separate: boolean) {
  const of = (platform: 'ios' | 'android') => Object.fromEntries(rows.map((row) => [row.variantId, row[platform]]));
  return separate ? { shares: of('ios'), ios: of('ios'), android: of('android') } : { shares: of('ios') };
}
