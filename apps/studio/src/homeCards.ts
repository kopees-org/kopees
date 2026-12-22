import { FlowSchema, type Flow } from '@kopees/core';

/** One published flow: a variant of a placement, from `GET /v1/studio/placements`. */
export interface PublishedFlow {
  placement: string;
  variantId: string;
  /** Largest traffic share on any platform. 0 means nobody gets this variant. */
  weight: number;
  /** Variants on the same placement, this one included. */
  variantCount: number;
  flow: Flow;
}

export type CardStatus = 'live' | 'paused' | 'draft';

export interface FlowCard {
  key: string;
  flow: Flow;
  status: CardStatus;
  /** The flow open in the editor (a workspace has one draft). */
  isDraft: boolean;
  /** The draft differs from what's published, or was never published. */
  unpublished: boolean;
  /** Set when the flow is published. */
  published: { version: number; updatedAt?: string } | null;
  variantCount: number;
}

/** Reads the placements response. Flows this Studio can't parse are skipped, not thrown. */
export function toPublishedFlows(body: unknown): PublishedFlow[] {
  const list = (body as { placements?: unknown } | null)?.placements;
  if (!Array.isArray(list)) return [];
  return list.flatMap((p): PublishedFlow[] => {
    const { placement, variants } = (p ?? {}) as { placement?: unknown; variants?: unknown };
    if (typeof placement !== 'string' || !Array.isArray(variants)) return [];
    return variants.flatMap((v): PublishedFlow[] => {
      const raw = (v ?? {}) as { id?: unknown; weight?: unknown; platformWeights?: Record<string, unknown>; flow?: unknown };
      const parsed = FlowSchema.safeParse(raw.flow);
      if (typeof raw.id !== 'string' || !parsed.success) return [];
      // The largest share on any platform, so a flow that's live only on iOS counts as live.
      const weight = Math.max(0, ...[raw.weight, ...Object.values(raw.platformWeights ?? {})].filter((n) => typeof n === 'number'));
      return [{ placement, variantId: raw.id, weight, variantCount: variants.length, flow: parsed.data }];
    });
  });
}

/** JSON with sorted keys, so the same content always reads the same. */
function stable(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
}

/** True when two flows show the same thing: publishing only stamps the version and time. */
export function sameContent(a: Flow, b: Flow): boolean {
  const content = (flow: Flow) => {
    const parsed = FlowSchema.safeParse(flow);
    return stable({ ...(parsed.success ? parsed.data : flow), version: 0, updatedAt: '' });
  };
  return content(a) === content(b);
}

/** The cards to show: the draft first, then published flows, newest first. */
export function buildFlowCards(draft: Flow, published: PublishedFlow[]): FlowCard[] {
  const cards = published.map((p): FlowCard => {
    const isDraft = p.placement === draft.placement && p.variantId === draft.variantId;
    return {
      key: `${p.placement}/${p.variantId}`,
      // The draft card shows what's in the editor, not what apps get.
      flow: isDraft ? draft : p.flow,
      status: p.weight > 0 ? 'live' : 'paused',
      isDraft,
      unpublished: isDraft && !sameContent(draft, p.flow),
      published: { version: p.flow.version, updatedAt: p.flow.updatedAt },
      variantCount: p.variantCount,
    };
  });
  if (!cards.some((c) => c.isDraft)) {
    cards.push({
      key: `${draft.placement}/${draft.variantId}`,
      flow: draft,
      status: 'draft',
      isDraft: true,
      unpublished: true,
      published: null,
      variantCount: 1,
    });
  }
  return cards.sort(
    (a, b) =>
      Number(b.isDraft) - Number(a.isDraft) ||
      (b.published?.updatedAt ?? '').localeCompare(a.published?.updatedAt ?? '') ||
      a.key.localeCompare(b.key),
  );
}

export const HOME_FILTERS = ['all', 'live', 'unpublished'] as const;
export type HomeFilter = (typeof HOME_FILTERS)[number];

export function filterFlowCards(cards: FlowCard[], filter: HomeFilter, query = ''): FlowCard[] {
  const q = query.trim().toLowerCase();
  return cards.filter((c) => {
    if (filter === 'live' && c.status !== 'live') return false;
    if (filter === 'unpublished' && !c.unpublished) return false;
    return !q || `${c.flow.name} ${c.flow.placement} ${c.flow.variantId}`.toLowerCase().includes(q);
  });
}

/** A placement no other flow uses, so publishing a new flow never replaces a live one. */
export function freePlacement(taken: Iterable<string>, base = 'onboarding'): string {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}_${n}`)) n += 1;
  return `${base}_${n}`;
}
