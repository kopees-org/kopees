import { FlowSchema, type Flow } from '@kopees/core';
import type { FlowDraftSummary } from '@kopees/mcp';
import { platformShares, type TrafficRow } from './traffic';

export type CardStatus = 'live' | 'stopped' | 'draft';

/** One flow of the workspace, from `GET /v1/studio/drafts`. */
export interface FlowCard extends FlowDraftSummary {
  flow: Flow;
  status: CardStatus;
}

/** Reads the drafts response. Flows this Studio can't parse are skipped, not thrown. */
export function toFlowCards(body: unknown): FlowCard[] {
  const list = (body as { drafts?: unknown } | null)?.drafts;
  if (!Array.isArray(list)) return [];
  return (list as Array<FlowDraftSummary & { flow?: unknown }>).flatMap((draft): FlowCard[] => {
    const parsed = FlowSchema.safeParse(draft?.flow);
    if (!parsed.success || typeof draft.draftId !== 'string') return [];
    return [{ ...draft, flow: parsed.data, status: statusOf(draft.published) }];
  });
}

function statusOf(published: FlowDraftSummary['published'] | undefined): CardStatus {
  if (!published) return 'draft';
  const { ios, android } = platformShares(published);
  return Math.max(ios, android, published.weight) > 0 ? 'live' : 'stopped';
}

export const HOME_FILTERS = ['all', 'live', 'unpublished', 'archived'] as const;
export type HomeFilter = (typeof HOME_FILTERS)[number];

export function filterFlowCards(cards: FlowCard[], filter: HomeFilter, query = ''): FlowCard[] {
  const q = query.trim().toLowerCase();
  return cards.filter((c) => {
    if (c.archived !== (filter === 'archived')) return false;
    if (filter === 'live' && c.status !== 'live') return false;
    if (filter === 'unpublished' && !c.unpublishedChanges) return false;
    return !q || `${c.name} ${c.placement} ${c.variantId}`.toLowerCase().includes(q);
  });
}

/** The published flows that can share a placement's users. Archived ones are left out. */
export function trafficRows(cards: FlowCard[], placement: string): TrafficRow[] {
  return cards
    .filter((c) => c.placement === placement && c.published && !c.archived)
    .map((c) => ({ variantId: c.variantId, name: c.name, ...platformShares(c.published!) }))
    .sort((a, b) => b.ios - a.ios || b.android - a.android || a.name.localeCompare(b.name));
}
