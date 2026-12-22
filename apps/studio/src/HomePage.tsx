import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Flow } from '@kopees/core';
import { useAuth } from './AuthGate';
import { apiFetch } from './apiConfig';
import { getDevicePreset } from './devices';
import {
  HOME_FILTERS,
  buildFlowCards,
  filterFlowCards,
  freePlacement,
  toPublishedFlows,
  type CardStatus,
  type FlowCard,
  type HomeFilter,
  type PublishedFlow,
} from './homeCards';
import { IconPlus } from './icons';
import { PhonePreview } from './PhonePreview';
import { formatAge } from './shell/PublishPopover';
import './styles/home-page.css';

const FILTER_LABEL: Record<HomeFilter, string> = { all: 'All flows', live: 'Live', unpublished: 'Unpublished changes' };
const STATUS_LABEL: Record<CardStatus, string> = { live: 'Live', paused: 'Paused', draft: 'Not published' };

type Loaded = { status: 'loading' } | { status: 'error' } | { status: 'ok'; flows: PublishedFlow[] };

interface HomePageProps {
  /** The flow open in the editor. */
  draft: Flow;
  onContinueEditing: () => void;
  /** Replaces the draft with a published flow (one undo step). */
  onOpenFlow: (flow: Flow) => void;
  /** Replaces the draft with a blank flow on `placement` (one undo step). */
  onNewFlow: (placement: string) => void;
  onOpenTemplates: () => void;
  onOpenConnect: () => void;
}

export function FlowCardView({
  card,
  now,
  confirming,
  onOpen,
  onConfirm,
  onCancel,
}: {
  card: FlowCard;
  now: number;
  /** Asking before the draft's unpublished changes are replaced. */
  confirming: boolean;
  onOpen: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { flow, published } = card;
  const age = formatAge(published?.updatedAt, now);
  return (
    <article className="home-card">
      <div className="home-card-stage" aria-hidden="true" inert>
        <PhonePreview
          flow={flow}
          device={getDevicePreset('iphone-16')}
          scale={0.3}
          selectedScreenId={flow.entryScreenId}
          interactive={false}
          resetSignal={0}
        />
      </div>
      <div className="home-card-body">
        <h3>
          <button type="button" className="home-card-open" onClick={onOpen}>
            {flow.name}
          </button>
        </h3>
        <p className="home-card-meta">
          <span translate="no">{flow.placement}</span>
          {card.variantCount > 1 && <span>Variant {flow.variantId}</span>}
          <span>
            {flow.screens.length} {flow.screens.length === 1 ? 'screen' : 'screens'}
          </span>
        </p>
        <p className="home-card-meta">
          <span className={`home-status ${card.status}`}>
            {STATUS_LABEL[card.status]}
            {published && ` v${published.version}`}
          </span>
          {age && <span>Published {age}</span>}
        </p>
        {card.isDraft && (
          <p className="home-card-draft">{card.published && card.unpublished ? 'In the editor, with unpublished changes' : 'In the editor'}</p>
        )}
      </div>
      {confirming && <ReplaceDraft onConfirm={onConfirm} onCancel={onCancel} />}
    </article>
  );
}

function ReplaceDraft({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="home-confirm" role="alertdialog" aria-label="Replace the draft?">
      <p>The flow in the editor has unpublished changes. Opening another one replaces it. You can undo this.</p>
      <div>
        <button type="button" className="ghost-btn" autoFocus onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="primary-btn" onClick={onConfirm}>
          Replace draft
        </button>
      </div>
    </div>
  );
}

/**
 * Workspace home (DESIGN.md → Studio UX v2 → Popovers and pages): every published flow and the
 * draft as cards. A workspace has one draft, so opening another flow loads it into the editor.
 */
export function HomePage({ draft, onContinueEditing, onOpenFlow, onNewFlow, onOpenTemplates, onOpenConnect }: HomePageProps) {
  const auth = useAuth();
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [filter, setFilter] = useState<HomeFilter>('all');
  const [query, setQuery] = useState('');
  /** The card key (or `new`) waiting for a yes before the draft is replaced. */
  const [confirming, setConfirming] = useState<string | null>(null);
  const now = Date.now();

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/v1/studio/placements');
      setLoaded(res.ok ? { status: 'ok', flows: toPublishedFlows(await res.json()) } : { status: 'error' });
    } catch {
      setLoaded({ status: 'error' });
    }
  }, []);
  useEffect(() => void load(), [load]);

  const cards = useMemo(() => (loaded.status === 'ok' ? buildFlowCards(draft, loaded.flows) : []), [loaded, draft]);
  const shown = filterFlowCards(cards, filter, query);
  const draftAtRisk = cards.some((c) => c.isDraft && c.unpublished);
  const workspaceName =
    auth.mode === 'session' ? (auth.workspaces.find((w) => w.id === auth.workspaceId)?.name ?? 'Workspace') : 'Workspace';

  const newFlow = () => onNewFlow(freePlacement(cards.map((c) => c.flow.placement)));

  return (
    <main id="studio-main" className="home-page">
      <aside className="home-sidebar">
        <h1>{workspaceName}</h1>
        <div role="group" aria-label="Show">
          {HOME_FILTERS.map((f) => (
            <button key={f} type="button" className="home-nav" aria-pressed={filter === f} onClick={() => setFilter(f)}>
              <span>{FILTER_LABEL[f]}</span>
              {loaded.status === 'ok' && <span className="home-count">{filterFlowCards(cards, f).length}</span>}
            </button>
          ))}
        </div>
        <nav aria-label="Workspace">
          <button type="button" className="home-nav" onClick={onOpenTemplates}>
            Templates
          </button>
          <button type="button" className="home-nav" onClick={onOpenConnect}>
            Connect app
          </button>
        </nav>
      </aside>

      <section className="home-main" aria-labelledby="home-title" aria-busy={loaded.status === 'loading'}>
        <header className="home-head">
          <h2 id="home-title">{FILTER_LABEL[filter]}</h2>
          <input
            type="search"
            aria-label="Search flows"
            placeholder="Search flows"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button
            type="button"
            className="primary-btn"
            disabled={loaded.status !== 'ok'}
            onClick={() => (draftAtRisk ? setConfirming('new') : newFlow())}
          >
            <IconPlus size={12} />
            <span>New flow</span>
          </button>
        </header>
        {confirming === 'new' && <ReplaceDraft onConfirm={newFlow} onCancel={() => setConfirming(null)} />}

        {loaded.status === 'loading' && <p className="home-note">Loading flows…</p>}
        {loaded.status === 'error' && (
          <div className="home-note" role="alert">
            <p>Couldn't load this workspace's flows. Your draft is safe in the editor.</p>
            <button type="button" className="ghost-btn" onClick={() => void load()}>
              Try again
            </button>
            <button type="button" className="ghost-btn" onClick={onContinueEditing}>
              Open the editor
            </button>
          </div>
        )}
        {loaded.status === 'ok' && shown.length === 0 && (
          <p className="home-note">{query ? `No flows match “${query}”.` : filter === 'live' ? 'Nothing is live yet.' : 'Everything is published.'}</p>
        )}
        <div className="home-grid">
          {shown.map((card) => (
            <FlowCardView
              key={card.key}
              card={card}
              now={now}
              confirming={confirming === card.key}
              onOpen={() => {
                if (card.isDraft) onContinueEditing();
                else if (draftAtRisk) setConfirming(card.key);
                else onOpenFlow(card.flow);
              }}
              onConfirm={() => onOpenFlow(card.flow)}
              onCancel={() => setConfirming(null)}
            />
          ))}
        </div>
      </section>
    </main>
  );
}
