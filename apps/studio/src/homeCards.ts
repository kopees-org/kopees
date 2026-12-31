import { FlowSchema, type Flow } from '@kopees/core';
import type { FlowDraftSummary } from '@kopees/mcp';
import { request } from './request';
import { platformShares } from './traffic';

/** One flow of the workspace, from `GET /v1/studio/drafts`. */
export interface FlowCard extends FlowDraftSummary {
  flow: Flow;
}

/** Reads the drafts response. Flows this Studio can't parse are skipped, not thrown. */
export function toFlowCards(body: unknown): FlowCard[] {
  const list = (body as { drafts?: unknown } | null)?.drafts;
  if (!Array.isArray(list)) return [];
  return (list as Array<FlowDraftSummary & { flow?: unknown }>).flatMap((draft): FlowCard[] => {
    const parsed = FlowSchema.safeParse(draft?.flow);
    if (!parsed.success || typeof draft.draftId !== 'string') return [];
    return [{ ...draft, flow: parsed.data }];
  });
}

const PAGE = 50;

/** Every flow of the workspace, a page at a time. `onPage` gets the ones so far, while there are more. */
export async function readFlowCards(onPage: (cards: FlowCard[]) => void): Promise<FlowCard[]> {
  // By id: a flow that moves in the list while it's read can be on two pages.
  const cards = new Map<string, FlowCard>();
  for (let offset = 0; ; offset += PAGE) {
    const body = await request(`/v1/studio/drafts?limit=${PAGE}&offset=${offset}`, 'GET');
    for (const card of toFlowCards(body)) if (!cards.has(card.draftId)) cards.set(card.draftId, card);
    const { total = 0 } = body as { total?: number };
    if (offset + PAGE >= total) return [...cards.values()];
    onPage([...cards.values()]);
  }
}

/** Placements where some people get this flow. Servers without `uses` only say it for the flow's own. */
export function liveUses({ uses, published }: Pick<FlowCard, 'uses' | 'published'>): number {
  if (uses) return uses.filter((u) => u.live).length;
  if (!published) return 0;
  const { ios, android } = platformShares(published);
  return Math.max(ios, android, published.weight) > 0 ? 1 : 0;
}

export const FLOW_FILTERS = { all: 'All', used: 'In use', unused: 'Not in use', archived: 'Archived' } as const;
export type FlowFilter = keyof typeof FLOW_FILTERS;

/** "Habits", then "Habits 2", so flows made from the same template can be told apart. */
export function freshName(base: string, taken: string[]): string {
  const used = new Set(taken.map((name) => name.trim().toLowerCase()));
  for (let n = 1; ; n++) {
    const name = n === 1 ? base : `${base} ${n}`;
    if (!used.has(name.toLowerCase())) return name;
  }
}

/** The folders of these flows, by name. */
export function foldersOf(cards: Pick<FlowCard, 'folder'>[]): string[] {
  return [...new Set(cards.flatMap((c) => c.folder ?? []))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** `folder`: a name, null for flows without one, or undefined for every flow. */
export function filterFlowCards(cards: FlowCard[], filter: FlowFilter, query = '', folder?: string | null): FlowCard[] {
  const q = query.trim().toLowerCase();
  return cards.filter((c) => {
    if (c.archived !== (filter === 'archived')) return false;
    if (folder !== undefined && (c.folder ?? null) !== folder) return false;
    if (filter === 'used' && liveUses(c) === 0) return false;
    if (filter === 'unused' && liveUses(c) > 0) return false;
    return !q || c.name.toLowerCase().includes(q) || (c.folder ?? '').toLowerCase().includes(q);
  });
}
