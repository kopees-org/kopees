import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthGate';
import { apiFetch } from './apiConfig';
import { getDevicePreset } from './devices';
import { HOME_FILTERS, filterFlowCards, toFlowCards, trafficRows, type CardStatus, type FlowCard, type HomeFilter } from './homeCards';
import { HomeDialog, TrafficDialog } from './HomeDialogs';
import { IconPlus } from './icons';
import { PhonePreview } from './PhonePreview';
import { formatAge } from './shell/PublishPopover';
import { ResultsDialog } from './ResultsDialog';
import { fetchResults, resultsLine, type FlowResults } from './results';
import { shareLabel } from './traffic';
import './styles/home-page.css';

const FILTER_LABEL: Record<HomeFilter, string> = {
  all: 'All flows',
  live: 'Live',
  unpublished: 'Unpublished changes',
  archived: 'Archived',
};
const STATUS_LABEL: Record<CardStatus, string> = { live: 'Live', stopped: 'Not live', draft: 'Not published' };
const EMPTY: Record<HomeFilter, string> = {
  all: 'No flows yet.',
  live: 'Nothing is live yet.',
  unpublished: 'Everything is published.',
  archived: 'No archived flows.',
};

type Loaded = { status: 'loading' } | { status: 'error' } | { status: 'ok'; cards: FlowCard[] };
type CardAction = 'results' | 'live' | 'traffic' | 'rename' | 'duplicate' | 'archive' | 'restore';
type Dialog = { kind: 'new' } | { kind: 'results' | 'live' | 'traffic' | 'rename'; card: FlowCard };

interface HomePageProps {
  /** The flow open in this Studio's editor. */
  openDraftId: string | null;
  /** Saves edits that are still on their way, so the cards show them. */
  beforeLoad: () => Promise<void>;
  onContinueEditing: () => void;
  onOpenDraft: (draftId: string) => Promise<boolean>;
  /** What's published or live changed. */
  onChanged: () => void;
  onOpenTemplates: () => void;
  onOpenConnect: () => void;
}

export function FlowCardView({
  card,
  now,
  isOpen,
  canSplit,
  results,
  onOpen,
  onAction,
}: {
  card: FlowCard;
  now: number;
  /** It's the flow in this Studio's editor. */
  isOpen: boolean;
  /** Other published flows share the placement. */
  canSplit: boolean;
  /** Everyone who got this flow. Undefined until loaded, or when it couldn't be. */
  results?: FlowResults;
  onOpen: () => void;
  onAction: (action: CardAction) => void;
}) {
  const { flow, published } = card;
  const age = formatAge(published?.updatedAt, now);
  const share = published ? shareLabel(published) : null;
  const action = (name: CardAction, label: string) => (
    <button type="button" className="home-card-action" aria-label={`${label}: ${card.name}`} onClick={() => onAction(name)}>
      {label}
    </button>
  );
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
          {card.archived ? (
            card.name
          ) : (
            <button type="button" className="home-card-open" onClick={onOpen}>
              {card.name}
            </button>
          )}
        </h3>
        <p className="home-card-meta">
          <span translate="no">{card.placement}</span>
          <span translate="no">{card.variantId}</span>
          <span>
            {card.screenCount} {card.screenCount === 1 ? 'screen' : 'screens'}
          </span>
        </p>
        <p className="home-card-meta">
          <span className={`home-status ${card.status}`}>
            {STATUS_LABEL[card.status]}
            {card.status === 'live' && ` · ${share}`}
          </span>
          {published && (
            <span>
              v{published.version}
              {age && ` published ${age}`}
            </span>
          )}
        </p>
        {(isOpen || (published && card.unpublishedChanges)) && (
          <p className="home-card-draft">
            {[isOpen && 'In the editor', published && card.unpublishedChanges && 'Unpublished changes'].filter(Boolean).join(' · ')}
          </p>
        )}
        {published && results && <p className="home-card-meta">{resultsLine(results)}</p>}
        <div className="home-card-actions">
          {published && action('results', 'Results')}
          {card.archived ? (
            action('restore', 'Restore')
          ) : (
            <>
              {published && share !== '100%' && action('live', 'Make live')}
              {published && canSplit && action('traffic', 'Split users')}
              {action('rename', 'Rename')}
              {action('duplicate', 'Duplicate')}
              {!isOpen && card.status !== 'live' && action('archive', 'Archive')}
            </>
          )}
        </div>
      </div>
    </article>
  );
}

/** Calls the flow library. Returns the response body, or throws with the reason. */
async function request(path: string, method: string, body?: unknown): Promise<unknown> {
  const res = await apiFetch(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? `The request failed (${res.status}).`);
  return data;
}

const resultsKey = (placement: string, variantId: string) => JSON.stringify([placement, variantId]);
const draftUrl = (card: FlowCard) => `/v1/studio/drafts/${encodeURIComponent(card.draftId)}`;
const trafficUrl = (placement: string) => `/v1/studio/placements/${encodeURIComponent(placement)}/traffic`;

/**
 * Workspace home (DESIGN.md → Studio UX v2 → Popovers and pages): every flow as a card, each
 * with its own draft, and the controls for who sees which one.
 */
export function HomePage({
  openDraftId,
  beforeLoad,
  onContinueEditing,
  onOpenDraft,
  onChanged,
  onOpenTemplates,
  onOpenConnect,
}: HomePageProps) {
  const auth = useAuth();
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [filter, setFilter] = useState<HomeFilter>('all');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Map<string, FlowResults>>(new Map());
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const now = Date.now();

  const load = useCallback(async () => {
    try {
      await beforeLoad();
      const res = await apiFetch('/v1/studio/drafts');
      if (!res.ok) throw new Error();
      const next = toFlowCards(await res.json());
      setLoaded({ status: 'ok', cards: next });
      // The cards don't wait for the numbers, and still work without them.
      const published = [...new Set(next.filter((c) => c.published).map((c) => c.placement))];
      void Promise.all(published.map(async (p) => (await fetchResults(p)).map((r) => [resultsKey(p, r.variantId), r] as const)))
        .then((all) => setResults(new Map(all.flat())))
        .catch(() => {});
    } catch {
      setLoaded({ status: 'error' });
    }
  }, [beforeLoad]);
  useEffect(() => void load(), [load]);

  const cards = useMemo(() => (loaded.status === 'ok' ? loaded.cards : []), [loaded]);
  const shown = filterFlowCards(cards, filter, query);
  const current = cards.find((c) => c.draftId === openDraftId) ?? cards.find((c) => c.current);
  const placements = [...new Set(cards.map((c) => c.placement))];
  const workspaceName =
    auth.mode === 'session' ? (auth.workspaces.find((w) => w.id === auth.workspaceId)?.name ?? 'Workspace') : 'Workspace';

  /** Runs a change, then reloads the cards. Returns what went wrong, if anything. */
  const change = async (run: () => Promise<unknown>): Promise<string | null> => {
    setProblem(null);
    try {
      await run();
    } catch (err) {
      return err instanceof Error ? err.message : 'Something went wrong. Try again.';
    }
    await load();
    onChanged();
    return null;
  };

  const onAction = async (action: CardAction, card: FlowCard) => {
    if (action === 'results' || action === 'live' || action === 'traffic' || action === 'rename') return setDialog({ kind: action, card });
    setProblem(
      await change(() =>
        action === 'duplicate'
          ? request('/v1/studio/drafts', 'POST', { copyOf: card.draftId })
          : request(draftUrl(card), 'PATCH', { archived: action === 'archive' }),
      ),
    );
  };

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
          <button type="button" className="primary-btn" disabled={loaded.status !== 'ok'} onClick={() => setDialog({ kind: 'new' })}>
            <IconPlus size={12} />
            <span>New flow</span>
          </button>
        </header>

        {problem && (
          <p className="home-dialog-error" role="alert">
            {problem}
          </p>
        )}
        {loaded.status === 'loading' && <p className="home-note">Loading flows…</p>}
        {loaded.status === 'error' && (
          <div className="home-note" role="alert">
            <p>Couldn't load this workspace's flows. The one in the editor is safe.</p>
            <button type="button" className="ghost-btn" onClick={() => void load()}>
              Try again
            </button>
            <button type="button" className="ghost-btn" onClick={onContinueEditing}>
              Open the editor
            </button>
          </div>
        )}
        {loaded.status === 'ok' && shown.length === 0 && (
          <p className="home-note">{query ? `No flows match “${query}”.` : EMPTY[filter]}</p>
        )}
        <div className="home-grid">
          {shown.map((card) => (
            <FlowCardView
              key={card.draftId}
              card={card}
              now={now}
              isOpen={card.draftId === openDraftId}
              results={results.get(resultsKey(card.placement, card.variantId))}
              canSplit={trafficRows(cards, card.placement).length > 1}
              onOpen={() => (card.draftId === openDraftId ? onContinueEditing() : void onOpenDraft(card.draftId))}
              onAction={(action) => void onAction(action, card)}
            />
          ))}
        </div>
      </section>

      {dialog?.kind === 'new' && (
        <NewFlowDialog
          placement={current?.placement ?? 'main_onboarding'}
          placements={placements}
          onCreate={async (input) => {
            try {
              const { draft } = (await request('/v1/studio/drafts', 'POST', input)) as { draft: { draftId: string } };
              await onOpenDraft(draft.draftId);
              return null;
            } catch (err) {
              return err instanceof Error ? err.message : 'Something went wrong. Try again.';
            }
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'results' && <ResultsDialog card={dialog.card} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'rename' && (
        <RenameDialog
          name={dialog.card.name}
          onRename={(name) => change(() => request(draftUrl(dialog.card), 'PATCH', { name, actor: 'studio' }))}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'live' && (
        <HomeDialog
          title={`Make “${dialog.card.name}” live?`}
          submitLabel="Make live"
          busyLabel="Updating…"
          onSubmit={() =>
            change(() => request(trafficUrl(dialog.card.placement), 'PUT', { shares: { [dialog.card.variantId]: 100 } }))
          }
          onClose={() => setDialog(null)}
        >
          <p className="modal-sub">
            Everyone on iOS and Android whose app asks for <strong translate="no">{dialog.card.placement}</strong> gets version{' '}
            {dialog.card.published?.version} of this flow. Other flows there stop, and keep their drafts.
            {dialog.card.unpublishedChanges && ' Your unpublished changes aren’t included until you publish them.'}
          </p>
        </HomeDialog>
      )}
      {dialog?.kind === 'traffic' && (
        <TrafficDialog
          placement={dialog.card.placement}
          rows={trafficRows(cards, dialog.card.placement)}
          onSave={(traffic) => change(() => request(trafficUrl(dialog.card.placement), 'PUT', traffic))}
          onClose={() => setDialog(null)}
        />
      )}
    </main>
  );
}

function NewFlowDialog({
  placement: initial,
  placements,
  onCreate,
  onClose,
}: {
  placement: string;
  placements: string[];
  onCreate: (input: { name: string; placement: string }) => Promise<string | null>;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [placement, setPlacement] = useState(initial);
  return (
    <HomeDialog
      title="New flow"
      submitLabel="Create flow"
      busyLabel="Creating…"
      disabled={!name.trim() || !placement.trim()}
      onSubmit={() => onCreate({ name: name.trim(), placement: placement.trim() })}
      onClose={onClose}
    >
      <label className="home-field">
        Name
        <input autoFocus maxLength={100} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="home-field">
        Placement
        <input
          list="home-placements"
          maxLength={64}
          autoComplete="off"
          spellCheck={false}
          translate="no"
          value={placement}
          onChange={(e) => setPlacement(e.target.value)}
        />
        <span>Where your app shows it. Flows on the same placement can share users.</span>
      </label>
      <datalist id="home-placements">
        {placements.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
    </HomeDialog>
  );
}

function RenameDialog({ name: initial, onRename, onClose }: { name: string; onRename: (name: string) => Promise<string | null>; onClose: () => void }) {
  const [name, setName] = useState(initial);
  return (
    <HomeDialog
      title="Rename flow"
      submitLabel="Rename"
      busyLabel="Renaming…"
      disabled={!name.trim()}
      onSubmit={() => onRename(name.trim())}
      onClose={onClose}
    >
      <label className="home-field">
        Name
        <input autoFocus maxLength={100} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
    </HomeDialog>
  );
}
