import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from './apiConfig';
import { NameDialog } from './CampaignDialogs';
import type { Campaign } from './campaigns';
import { FlowThumb } from './FlowThumb';
import { FLOW_FILTERS, filterFlowCards, liveUses, toFlowCards, type FlowCard, type FlowFilter } from './homeCards';
import { HomeDialog } from './HomeDialogs';
import { IconPlus } from './icons';
import { request } from './request';
import { ResultsDialog } from './ResultsDialog';
import { MenuButton, type MenuItem } from './shell/MenuButton';
import { PageTitle } from './shell/PageTitle';
import { formatAge } from './shell/PublishPopover';
import { hrefOf, isPlainClick } from './shell/route';
import './styles/home-page.css';
import './styles/campaigns-page.css';
import './styles/flows-page.css';

const EMPTY: Record<FlowFilter, string> = {
  all: '',
  used: 'No flow is in use. Add one to a campaign to show it to people.',
  unused: 'Every flow is in use.',
  archived: 'No archived flows.',
};
const LAYOUT_KEY = 'kopees.flows.layout';

type Loaded = { status: 'loading' } | { status: 'error' } | { status: 'ok'; cards: FlowCard[] };
type Dialog = { kind: 'new' } | { kind: 'results' | 'rename' | 'campaign'; card: FlowCard };

interface FlowsPageProps {
  /** The flow open in this Studio's editor. */
  openDraftId: string | null;
  /** Saves edits that are still on their way, so the cards show them. */
  beforeLoad: () => Promise<void>;
  onContinueEditing: () => void;
  onOpenDraft: (draftId: string) => Promise<boolean>;
  onOpenTemplates: () => void;
  /** Opens a campaign with the flow ready to add. Without a campaign, the list. */
  onAddToCampaign: (placement: string | null, draftId: string) => void;
  /** What's published or live changed. */
  onChanged: () => void;
}

/** The flow library (DESIGN.md → Studio UX v2). Who sees a flow is decided in Campaigns, not here. */
export function FlowsPage({ openDraftId, beforeLoad, onContinueEditing, onOpenDraft, onOpenTemplates, onAddToCampaign, onChanged }: FlowsPageProps) {
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [filter, setFilter] = useState<FlowFilter>('all');
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [asList, setAsList] = useState(() => {
    try {
      return localStorage.getItem(LAYOUT_KEY) === 'list';
    } catch {
      return false;
    }
  });
  const now = Date.now();

  const load = useCallback(async () => {
    try {
      await beforeLoad();
      const res = await apiFetch('/v1/studio/drafts');
      if (!res.ok) throw new Error();
      setLoaded({ status: 'ok', cards: toFlowCards(await res.json()) });
    } catch {
      setLoaded({ status: 'error' });
    }
  }, [beforeLoad]);
  useEffect(() => void load(), [load]);

  const cards = loaded.status === 'ok' ? loaded.cards : [];
  const shown = filterFlowCards(cards, filter, query);
  const draftUrl = (card: FlowCard) => `/v1/studio/drafts/${encodeURIComponent(card.draftId)}`;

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
  const changeNow = async (run: () => Promise<unknown>) => setProblem(await change(run));

  const showAs = (list: boolean) => {
    setAsList(list);
    try {
      localStorage.setItem(LAYOUT_KEY, list ? 'list' : 'grid');
    } catch {
      // Private browsing: it just isn't remembered.
    }
  };

  const menuOf = (card: FlowCard): MenuItem[] => {
    const open = (kind: 'results' | 'rename' | 'campaign') => () => setDialog({ kind, card });
    const results = card.published ? [{ label: 'Results', onSelect: open('results') }] : [];
    if (card.archived) return [...results, { label: 'Restore', onSelect: () => void changeNow(() => request(draftUrl(card), 'PATCH', { archived: false })) }];
    return [
      { label: 'Add to a campaign', onSelect: open('campaign') },
      ...results,
      { label: 'Rename', onSelect: open('rename') },
      { label: 'Duplicate', onSelect: () => void changeNow(() => request('/v1/studio/drafts', 'POST', { copyOf: card.draftId })) },
      // A flow people get, or the one in the editor, can't be archived.
      ...(liveUses(card) === 0 && card.draftId !== openDraftId
        ? [{ label: 'Archive', onSelect: () => void changeNow(() => request(draftUrl(card), 'PATCH', { archived: true })) }]
        : []),
    ];
  };

  return (
    <main id="studio-main" className="home-page single">
      <section className="home-main" aria-busy={loaded.status === 'loading'}>
        <header className="home-head">
          <PageTitle>Flows</PageTitle>
          <button type="button" className="primary-btn" disabled={loaded.status !== 'ok'} onClick={() => setDialog({ kind: 'new' })}>
            <IconPlus size={12} /> New flow
          </button>
        </header>

        {cards.length > 0 && (
          <div className="campaign-tools">
            <div role="group" aria-label="Show" className="campaign-filters">
              {(Object.keys(FLOW_FILTERS) as FlowFilter[]).map((f) => (
                <button key={f} type="button" className="home-nav" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                  {FLOW_FILTERS[f]} <span className="home-count">{filterFlowCards(cards, f).length}</span>
                </button>
              ))}
            </div>
            <div className="flows-find">
              <input type="search" className="campaign-search" aria-label="Search flows" placeholder="Search flows" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} />
              <div role="group" aria-label="Layout" className="campaign-filters">
                <button type="button" className="home-nav" aria-pressed={!asList} onClick={() => showAs(false)}>
                  Grid
                </button>
                <button type="button" className="home-nav" aria-pressed={asList} onClick={() => showAs(true)}>
                  List
                </button>
              </div>
            </div>
          </div>
        )}

        {problem && (
          <p className="home-dialog-error" role="alert">
            {problem}
          </p>
        )}
        {loaded.status === 'loading' && <p className="home-note">Loading flows…</p>}
        {loaded.status === 'error' && (
          <div className="home-note" role="alert">
            <p>Couldn’t load this workspace’s flows. The one in the editor is safe.</p>
            <button type="button" className="ghost-btn" onClick={() => void load()}>
              Try again
            </button>
            <button type="button" className="ghost-btn" onClick={onContinueEditing}>
              Open the editor
            </button>
          </div>
        )}
        {loaded.status === 'ok' && cards.length === 0 && (
          <div className="campaign-empty">
            <h2>Make your first flow</h2>
            <p>A flow is the screens people see, such as an onboarding. Start from a template, or from an empty screen with “New flow”.</p>
            <button type="button" className="ghost-btn" onClick={onOpenTemplates}>
              Browse templates
            </button>
          </div>
        )}
        {cards.length > 0 && shown.length === 0 && <p className="home-note">{query ? `No flows match “${query}”.` : EMPTY[filter] || 'Every flow is archived.'}</p>}

        {shown.length > 0 && (
          <ul className={asList ? 'library-list' : 'home-grid'}>
            {shown.map((card) => (
              <FlowCardView
                key={card.draftId}
                card={card}
                now={now}
                asList={asList}
                menu={menuOf(card)}
                onOpen={() => (card.draftId === openDraftId ? onContinueEditing() : void onOpenDraft(card.draftId))}
              />
            ))}
          </ul>
        )}
      </section>

      {dialog?.kind === 'new' && (
        <NameDialog
          title="New flow"
          submitLabel="Create flow"
          hint="Nobody sees it yet. Add it to a campaign when it’s ready."
          onSubmit={async (name) => {
            try {
              const { draft } = (await request('/v1/studio/drafts', 'POST', { name })) as { draft: { draftId: string } };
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
        <NameDialog
          title="Rename flow"
          submitLabel="Rename"
          name={dialog.card.name}
          onSubmit={(name) => change(() => request(draftUrl(dialog.card), 'PATCH', { name, actor: 'studio' }))}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'campaign' && <ChooseCampaign card={dialog.card} onChoose={(placement) => onAddToCampaign(placement, dialog.card.draftId)} onClose={() => setDialog(null)} />}
    </main>
  );
}

/** One flow: its picture, its name, and whether anyone gets it. Everything else is in the menu. */
export function FlowCardView({ card, now, asList = false, menu, onOpen }: { card: FlowCard; now: number; asList?: boolean; menu: MenuItem[]; onOpen: () => void }) {
  const uses = liveUses(card);
  const edited = formatAge(card.updatedAt ?? card.published?.updatedAt, now);
  return (
    <li className={asList ? 'library-row' : 'home-card'}>
      <div className="home-card-stage">
        <FlowThumb flow={card.flow} scale={asList ? 0.1 : 0.34} />
      </div>
      <div className="flow-card-body">
        <div className="flow-card-text">
          <h2>
            {card.archived ? (
              card.name
            ) : (
              <a
                href={hrefOf({ page: 'studio', flow: card.draftId })}
                className="home-card-open"
                onClick={(e) => {
                  if (!isPlainClick(e)) return;
                  e.preventDefault();
                  onOpen();
                }}
              >
                {card.name}
              </a>
            )}
          </h2>
          <p className="flow-card-meta">
            {edited ? `Edited ${edited}` : `${card.screenCount} ${card.screenCount === 1 ? 'screen' : 'screens'}`}
          </p>
          <p className="flow-card-badges">
            <span className={`home-status ${uses > 0 ? 'live' : 'stopped'}`}>{uses > 0 ? `In ${uses} ${uses === 1 ? 'campaign' : 'campaigns'}` : 'Not in use'}</span>
            {card.published && card.unpublishedChanges && <span className="flow-changes">Unpublished changes</span>}
          </p>
        </div>
        <MenuButton label={`More for ${card.name}`} items={menu} />
      </div>
    </li>
  );
}

const CREATE = '';

function ChooseCampaign({ card, onChoose, onClose }: { card: FlowCard; onChoose: (placement: string | null) => void; onClose: () => void }) {
  const [campaigns, setCampaigns] = useState<Campaign[] | 'loading' | 'error'>('loading');
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => {
    request('/v1/studio/campaigns', 'GET')
      .then((body) => setCampaigns((body as { campaigns: Campaign[] }).campaigns))
      .catch(() => setCampaigns('error'));
  }, []);
  return (
    <HomeDialog
      title={`Add “${card.name}” to a campaign`}
      submitLabel="Continue"
      busyLabel="Opening…"
      disabled={chosen === null}
      onSubmit={async () => {
        onChoose(chosen === CREATE ? null : chosen);
        return null;
      }}
      onClose={onClose}
    >
      {campaigns === 'loading' && <p className="modal-sub">Loading campaigns…</p>}
      {campaigns === 'error' && (
        <p className="home-dialog-error" role="alert">
          Couldn’t load the campaigns. Close this and try again.
        </p>
      )}
      {Array.isArray(campaigns) && (
        <>
          <fieldset className="choose-campaign">
            <legend className="sr-only">Campaign</legend>
            {[...campaigns.map((c) => ({ value: c.placement, name: c.name, detail: c.placement })), { value: CREATE, name: 'A new campaign', detail: 'Another place in your app' }].map((o) => (
              <label key={o.value}>
                <input type="radio" name="campaign" checked={chosen === o.value} onChange={() => setChosen(o.value)} />
                <span>
                  {o.name}
                  <small translate={o.value ? 'no' : undefined}>{o.detail}</small>
                </span>
              </label>
            ))}
          </fieldset>
          <p className="modal-sub">Next, you choose how many people get it. Nothing changes until then.</p>
        </>
      )}
    </HomeDialog>
  );
}
