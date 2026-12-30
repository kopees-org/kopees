import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LoadingShapes } from './LoadingShapes';
import { NameDialog } from './CampaignDialogs';
import type { Campaign } from './campaigns';
import { FlowThumb } from './FlowThumb';
import { FLOW_FILTERS, filterFlowCards, foldersOf, liveUses, readFlowCards, type FlowCard, type FlowFilter } from './homeCards';
import { HomeDialog } from './HomeDialogs';
import { IconFolder, IconPlus } from './icons';
import { reasonOf, request } from './request';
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

type Loaded = { status: 'loading' } | { status: 'error'; reason: string } | { status: 'ok'; cards: FlowCard[]; more: boolean };
type Dialog = { kind: 'new' | 'rename-folder' } | { kind: 'results' | 'rename' | 'campaign' | 'folder'; card: FlowCard };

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
  /** A folder, null for flows without one, or undefined for every flow. */
  const [chosenFolder, setFolder] = useState<string | null>();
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

  /** Counts the loads, so an older answer never replaces a newer one or a change made since. */
  const loadRef = useRef(0);
  const load = useCallback(async () => {
    const run = ++loadRef.current;
    const isLatest = () => run === loadRef.current;
    try {
      await beforeLoad();
      const all = await readFlowCards((cards) => {
        // The first cards show while the rest is on its way. A list that's already there stays until all are in.
        if (isLatest()) setLoaded((prev) => (prev.status === 'ok' && !prev.more ? prev : { status: 'ok', cards, more: true }));
      });
      if (isLatest()) setLoaded({ status: 'ok', cards: all, more: false });
    } catch (err) {
      if (isLatest()) setLoaded({ status: 'error', reason: reasonOf(err) });
    }
  }, [beforeLoad]);
  useEffect(() => {
    void load();
    return () => void loadRef.current++;
  }, [load]);

  const cards = loaded.status === 'ok' ? loaded.cards : [];
  const folders = foldersOf(cards);
  // The last flow left the folder: show them all.
  const folder = chosenFolder && !folders.includes(chosenFolder) ? undefined : chosenFolder;
  const shown = filterFlowCards(cards, filter, query, folder);
  const draftUrl = (card: FlowCard) => `/v1/studio/drafts/${encodeURIComponent(card.draftId)}`;

  const edit = (patch: (card: FlowCard) => FlowCard) => setLoaded((prev) => (prev.status === 'ok' ? { ...prev, cards: prev.cards.map(patch) } : prev));
  /** Runs a change, shows it, and reloads the cards behind it. Returns what went wrong, if anything. */
  const change = async (run: () => Promise<unknown>, patch?: (card: FlowCard) => FlowCard): Promise<string | null> => {
    setProblem(null);
    try {
      await run();
    } catch (err) {
      return err instanceof Error ? err.message : 'Something went wrong. Try again.';
    }
    if (patch) edit(patch);
    void load();
    onChanged();
    return null;
  };
  const changeNow = async (run: () => Promise<unknown>) => setProblem(await change(run));
  const only = (card: FlowCard, now: Partial<FlowCard>) => (c: FlowCard) => (c.draftId === card.draftId ? { ...c, ...now } : c);
  /** Shows it before the server answers. If the server refuses, the card goes back and the reason shows. */
  const setArchived = async (card: FlowCard, archived: boolean) => {
    loadRef.current++; // A load that's on its way doesn't know about this yet.
    edit(only(card, { archived }));
    const reason = await change(() => request(draftUrl(card), 'PATCH', { archived }));
    if (!reason) return;
    edit(only(card, { archived: !archived }));
    setProblem(reason);
    void load();
  };

  const showAs = (list: boolean) => {
    setAsList(list);
    try {
      localStorage.setItem(LAYOUT_KEY, list ? 'list' : 'grid');
    } catch {
      // Private browsing: it just isn't remembered.
    }
  };

  const menuOf = (card: FlowCard): MenuItem[] => {
    const open = (kind: 'results' | 'rename' | 'campaign' | 'folder') => () => setDialog({ kind, card });
    const results = card.published ? [{ label: 'Results', onSelect: open('results') }] : [];
    if (card.archived) return [...results, { label: 'Restore', onSelect: () => void setArchived(card, false) }];
    return [
      { label: 'Add to a campaign', onSelect: open('campaign') },
      ...results,
      { label: 'Rename', onSelect: open('rename') },
      { label: card.folder ? 'Change folder' : 'Move to a folder', onSelect: open('folder') },
      { label: 'Duplicate', onSelect: () => void changeNow(() => request('/v1/studio/drafts', 'POST', { copyOf: card.draftId })) },
      // A flow people get, or the one in the editor, can't be archived.
      ...(liveUses(card) === 0 && card.draftId !== openDraftId
        ? [{ label: 'Archive', onSelect: () => void setArchived(card, true) }]
        : []),
    ];
  };

  return (
    <main id="studio-main" className="home-page">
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
                  {FLOW_FILTERS[f]} <span className="home-count">{filterFlowCards(cards, f, '', folder).length}</span>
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

        {folders.length > 0 && (
          <div role="group" aria-label="Folder" className="campaign-filters flow-folders">
            {[undefined, ...folders, null].map((f) => (
              <button key={f === undefined ? 'all' : f === null ? 'none' : `in ${f}`} type="button" className="home-nav" aria-pressed={folder === f} onClick={() => setFolder(f)}>
                {f && <IconFolder size={13} />}
                <span className="flow-folder-name">{f === undefined ? 'All folders' : (f ?? 'No folder')}</span>
                <span className="home-count">{filterFlowCards(cards, filter, '', f).length}</span>
              </button>
            ))}
            {folder && (
              <button type="button" className="ghost-btn" onClick={() => setDialog({ kind: 'rename-folder' })}>
                Rename folder
              </button>
            )}
          </div>
        )}

        {problem && (
          <p className="home-dialog-error" role="alert">
            {problem}
          </p>
        )}
        {loaded.status === 'loading' && <LoadingShapes label="Loading flows" shape={asList ? 'rows' : 'cards'} />}
        {loaded.status === 'error' && (
          <div className="home-note" role="alert">
            <p>Couldn’t load this workspace’s flows. {loaded.reason} The one in the editor is safe.</p>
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
        {cards.length > 0 && shown.length === 0 && <p className="home-note">{query ? `No flows match “${query}”.` : folder !== undefined ? 'Nothing here with this filter.' : EMPTY[filter] || 'Every flow is archived.'}</p>}

        {shown.length > 0 && (
          <ul className={asList ? 'library-list' : 'home-grid'}>
            {shown.map((card) => (
              <FlowCardView
                key={card.draftId}
                card={card}
                now={now}
                asList={asList}
                showFolder={folder === undefined}
                menu={menuOf(card)}
                onAdd={() => setDialog({ kind: 'campaign', card })}
                onOpen={() => (card.draftId === openDraftId ? onContinueEditing() : void onOpenDraft(card.draftId))}
              />
            ))}
          </ul>
        )}
        {loaded.status === 'ok' && loaded.more && (
          <p className="home-note" role="status">
            Loading more flows…
          </p>
        )}
      </section>

      {dialog?.kind === 'new' && (
        <NameDialog
          title="New flow"
          submitLabel="Create flow"
          hint={`${folder ? `It goes in “${folder}”. ` : ''}Nobody sees it yet. Add it to a campaign when it’s ready.`}
          onSubmit={async (name) => {
            try {
              const { draft } = (await request('/v1/studio/drafts', 'POST', { name, ...(folder ? { folder } : {}) })) as { draft: { draftId: string } };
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
          onSubmit={(name) => change(() => request(draftUrl(dialog.card), 'PATCH', { name, actor: 'studio' }), only(dialog.card, { name }))}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'rename-folder' && folder && (
        <NameDialog
          title="Rename folder"
          submitLabel="Rename"
          name={folder}
          maxLength={60}
          onSubmit={async (name) => {
            // Another folder can have this name with other capitals. Then the two are one now.
            const renamed = folders.find((f) => f !== folder && f.toLowerCase() === name.toLowerCase()) ?? name;
            const reason = await change(
              () => request(`/v1/studio/folders/${encodeURIComponent(folder)}`, 'PATCH', { name }),
              (c) => (c.folder === folder ? { ...c, folder: renamed } : c),
            );
            if (!reason) setFolder(renamed);
            return reason;
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'folder' && (
        <FolderDialog
          card={dialog.card}
          folders={folders}
          onSubmit={(next) => change(() => request(draftUrl(dialog.card), 'PATCH', { folder: next }), only(dialog.card, { folder: next }))}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'campaign' && <ChooseCampaign name={dialog.card.name} onChoose={(placement) => onAddToCampaign(placement, dialog.card.draftId)} onClose={() => setDialog(null)} />}
    </main>
  );
}

/** One flow: its picture, its name, and whether anyone gets it. Everything else is in the menu. */
export function FlowCardView({ card, now, asList = false, showFolder = false, menu, onAdd, onOpen }: { card: FlowCard; now: number; asList?: boolean; showFolder?: boolean; menu: MenuItem[]; onAdd?: () => void; onOpen: () => void }) {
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
            {showFolder && card.folder && (
              <span className="flow-card-folder">
                <IconFolder size={12} /> {card.folder}
              </span>
            )}
            {edited ? `Edited ${edited}` : `${card.screenCount} ${card.screenCount === 1 ? 'screen' : 'screens'}`}
          </p>
          <p className="flow-card-badges">
            <span className={`home-status ${uses > 0 ? 'live' : 'stopped'}`}>{uses > 0 ? `In ${uses} ${uses === 1 ? 'campaign' : 'campaigns'}` : 'Not in use'}</span>
            {card.published && card.unpublishedChanges && <span className="flow-changes">Unpublished changes</span>}
          </p>
          {onAdd && uses === 0 && !card.archived && (
            <button type="button" className="ghost-btn flow-card-add" aria-label={`Add to a campaign: ${card.name}`} onClick={onAdd}>
              Add to a campaign
            </button>
          )}
        </div>
        <MenuButton label={`More for ${card.name}`} items={menu} />
      </div>
    </li>
  );
}

const NEW = -1;

/** Picks a folder for a flow, or names a new one. Folders are only names, so there's nothing to create first. */
export function FolderDialog({ card, folders, onSubmit, onClose }: { card: FlowCard; folders: string[]; onSubmit: (folder: string | null) => Promise<string | null>; onClose: () => void }) {
  const options = [null, ...folders];
  /** The place in `options`, or NEW. */
  const [picked, setPicked] = useState(folders.length > 0 ? options.indexOf(card.folder ?? null) : NEW);
  const [name, setName] = useState('');
  return (
    <HomeDialog
      title={`Move “${card.name}” to a folder`}
      submitLabel="Move"
      busyLabel="Moving…"
      disabled={picked === NEW && !name.trim()}
      onSubmit={() => onSubmit(picked === NEW ? name.trim() : (options[picked] ?? null))}
      onClose={onClose}
    >
      {folders.length > 0 && (
        <fieldset className="choose-campaign">
          <legend className="sr-only">Folder</legend>
          {[...options.map((f, i) => ({ at: i, label: f ?? 'No folder' })), { at: NEW, label: 'A new folder' }].map((o) => (
            <label key={o.at}>
              <input type="radio" name="folder" checked={picked === o.at} onChange={() => setPicked(o.at)} />
              <span>{o.label}</span>
            </label>
          ))}
        </fieldset>
      )}
      {picked === NEW && (
        <label className="home-field">
          Folder name
          <input autoFocus={folders.length === 0} maxLength={60} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
      )}
      <p className="modal-sub">Folders only sort this page. Nothing changes in your apps.</p>
    </HomeDialog>
  );
}

const CREATE = '';

/** Picks the campaign a flow goes in. Its share of people is the next step, on the campaign's page. */
export function ChooseCampaign({ name, onChoose, onClose }: { name: string; onChoose: (placement: string | null) => void; onClose: () => void }) {
  const [campaigns, setCampaigns] = useState<Campaign[] | 'loading' | 'error'>('loading');
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => {
    request('/v1/studio/campaigns', 'GET')
      .then((body) => setCampaigns((body as { campaigns: Campaign[] }).campaigns))
      .catch(() => setCampaigns('error'));
  }, []);
  return (
    <HomeDialog
      title={`Add “${name}” to a campaign`}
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
