import type { FlowUse } from '@kopees/mcp';
import type { AbTest } from './abTests';
import type { FlowCard } from './homeCards';

/** One published flow of a campaign, with its shares of the people in no audience. */
export interface CampaignFlow {
  variantId: string;
  name: string;
  ios: number;
  android: number;
  /** Everyone in the campaign who got the flow, in an audience or not. */
  starts: number;
  completions: number;
}

/** A placement with a name, from `GET /v1/studio/campaigns`. */
export interface Campaign {
  placement: string;
  name: string;
  /** Running and paused, in the order apps check them. */
  audiences: AbTest[];
  ended: AbTest[];
  flows: CampaignFlow[];
  starts: number;
  completions: number;
}

/** The audience everyone gets who is in no other one. It isn't a test, so it has no id of its own. */
export const EVERYONE_ELSE = 'everyone-else';

export const CAMPAIGN_FILTERS = { all: 'All', live: 'Live', empty: 'No flows' } as const;
export type CampaignFilter = keyof typeof CAMPAIGN_FILTERS;

/** Someone's app shows one of its flows. */
export const isLive = (c: Campaign): boolean =>
  c.flows.some((f) => f.ios > 0 || f.android > 0) || c.audiences.some((a) => !a.paused);

export function filterCampaigns(campaigns: Campaign[], filter: CampaignFilter, query = ''): Campaign[] {
  const q = query.trim().toLowerCase();
  return campaigns.filter((c) => {
    if (filter === 'live' && !isLive(c)) return false;
    if (filter === 'empty' && c.flows.length > 0) return false;
    return !q || `${c.name} ${c.placement}`.toLowerCase().includes(q);
  });
}

/** Completions per start as a percentage, or null before anyone started. */
export function completionRate({ starts, completions }: { starts: number; completions: number }): number | null {
  return starts > 0 ? Math.round((Math.min(completions, starts) / starts) * 1000) / 10 : null;
}

/** "Main onboarding!" → "main_onboarding": what app code asks for. */
export function placementFor(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .slice(0, 64)
    .replace(/^_+|_+$/g, '');
}

/** The same rule as the API. */
export const isPlacement = (value: string): boolean => /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(value);

/** The library's flow behind one of a campaign's variants. */
export function cardFor(cards: FlowCard[], placement: string, variantId: string): FlowCard | undefined {
  const shows = (u: { placement: string; variantId: string }) => u.placement === placement && u.variantId === variantId;
  return cards.find((c) => c.uses?.some(shows)) ?? cards.find(shows);
}

/** The variant a library flow already has in this campaign. */
export function variantIn(campaign: Campaign, card: FlowCard): string | undefined {
  const own = card.published ? [{ placement: card.placement, variantId: card.variantId }] : [];
  return [...(card.uses ?? []), ...own].find((u) => u.placement === campaign.placement && campaign.flows.some((f) => f.variantId === u.variantId))?.variantId;
}

export interface PublishTargets {
  campaigns: Array<{ placement: string; name: string; live: boolean }>;
  /** Nothing is published there yet, so this flow goes to everyone. */
  first: boolean;
}

/** Where a new version of a flow goes: every campaign it's in, or the one it joins when it's first published. */
export function publishTargets(flow: { placement: string; uses?: FlowUse[] }, campaigns: Campaign[]): PublishTargets {
  const nameOf = (placement: string) => campaigns.find((c) => c.placement === placement)?.name ?? placement;
  if (flow.uses?.length) return { campaigns: flow.uses.map(({ placement, live }) => ({ placement, name: nameOf(placement), live })), first: false };
  const home = campaigns.find((c) => c.placement === flow.placement);
  return { campaigns: [{ placement: flow.placement, name: nameOf(flow.placement), live: false }], first: !home || home.flows.length === 0 };
}
