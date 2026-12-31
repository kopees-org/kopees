import React, { useCallback, useEffect, useState } from 'react';
import { LoadingShapes } from './LoadingShapes';
import { CampaignPage } from './CampaignPage';
import { NewCampaignDialog } from './CampaignDialogs';
import { CAMPAIGN_FILTERS, completionRate, filterCampaigns, isLive, type Campaign, type CampaignFilter } from './campaigns';
import { toFlowCards, type FlowCard } from './homeCards';
import { IconPlus } from './icons';
import { reasonOf, request } from './request';
import { formatCount } from './results';
import { PageTitle } from './shell/PageTitle';
import { hrefOf, isPlainClick, type Route } from './shell/route';
import './styles/home-page.css';
import './styles/campaigns-page.css';

export type CampaignView = Pick<Route, 'campaign' | 'audience' | 'tab'>;
type Loaded = { status: 'loading' } | { status: 'error'; reason: string } | { status: 'ok'; campaigns: Campaign[]; cards: FlowCard[] };

interface CampaignsPageProps {
  view: CampaignView;
  onView: (view: CampaignView) => void;
  /** Saves edits that are still on their way, so the flows are up to date. */
  beforeLoad: () => Promise<void>;
  onOpenDraft: (draftId: string) => Promise<boolean>;
  /** Who sees which flow changed. */
  onChanged: () => void;
  /** A flow (its draft) to add to the campaign that opens, or to a new one. */
  adding?: string | null;
  /** The flow to add was taken up. */
  onAdding?: () => void;
}

/** Campaigns (DESIGN.md → Studio UX v2): the only place that decides who sees which flow. */
export function CampaignsPage({ view, onView, beforeLoad, onOpenDraft, onChanged, adding = null, onAdding }: CampaignsPageProps) {
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [creating, setCreating] = useState(Boolean(adding) && !view.campaign);

  const load = useCallback(async () => {
    try {
      await beforeLoad();
      const [campaigns, drafts] = await Promise.all([request('/v1/studio/campaigns', 'GET'), request('/v1/studio/drafts', 'GET')]);
      setLoaded({ status: 'ok', campaigns: (campaigns as { campaigns: Campaign[] }).campaigns, cards: toFlowCards(drafts) });
    } catch (err) {
      setLoaded({ status: 'error', reason: reasonOf(err) });
    }
  }, [beforeLoad]);
  useEffect(() => void load(), [load]);

  /** Runs a change, then loads everything again. Returns what went wrong, if anything. */
  const change = async (run: () => Promise<unknown>): Promise<string | null> => {
    try {
      await run();
    } catch (err) {
      return err instanceof Error ? err.message : 'Something went wrong. Try again.';
    }
    await load();
    onChanged();
    return null;
  };

  const campaigns = loaded.status === 'ok' ? loaded.campaigns : [];
  const open = campaigns.find((c) => c.placement === view.campaign);

  if (open && loaded.status === 'ok') {
    return <CampaignPage key={open.placement} campaign={open} cards={loaded.cards} view={view} onView={onView} change={change} onRefresh={() => void load()} onOpenDraft={onOpenDraft} adding={adding} onAdding={onAdding} />;
  }
  return (
    <main id="studio-main" className="home-page">
      <section className="home-main" aria-busy={loaded.status === 'loading'}>
        <header className="home-head">
          <PageTitle>Campaigns</PageTitle>
          {loaded.status === 'ok' && !view.campaign && (
            <button type="button" className="primary-btn" onClick={() => setCreating(true)}>
              <IconPlus size={12} /> Create campaign
            </button>
          )}
        </header>
        {loaded.status === 'loading' && <LoadingShapes label="Loading campaigns" shape="rows" />}
        {loaded.status === 'error' && (
          <div className="home-note" role="alert">
            <p>Couldn’t load the campaigns. {loaded.reason} Live apps aren’t affected.</p>
            <button type="button" className="ghost-btn" onClick={() => void load()}>
              Try again
            </button>
          </div>
        )}
        {loaded.status === 'ok' &&
          (view.campaign ? (
            <div className="home-note" role="alert">
              <p>
                No campaign uses the placement <strong translate="no">{view.campaign}</strong>.
              </p>
              <button type="button" className="ghost-btn" onClick={() => onView({})}>
                All campaigns
              </button>
            </div>
          ) : (
            <CampaignList campaigns={campaigns} onOpen={(campaign) => onView({ campaign })} />
          ))}
      </section>
      {creating && (
        <NewCampaignDialog
          campaigns={campaigns}
          onCreate={async (body) => {
            const problem = await change(() => request('/v1/studio/campaigns', 'POST', body));
            if (!problem) onView({ campaign: body.placement });
            return problem;
          }}
          onOpen={(campaign) => {
            setCreating(false);
            onView({ campaign });
          }}
          onClose={() => setCreating(false)}
        />
      )}
    </main>
  );
}

export function CampaignList({ campaigns, onOpen }: { campaigns: Campaign[]; onOpen: (placement: string) => void }) {
  const [filter, setFilter] = useState<CampaignFilter>('all');
  const [query, setQuery] = useState('');
  if (campaigns.length === 0) {
    return (
      <div className="campaign-empty">
        <h2>Decide who sees which flow</h2>
        <p>A campaign is one place in your app, such as the first launch. Add flows to it, give each a share of people, and see which one more of them finish.</p>
      </div>
    );
  }
  const shown = filterCampaigns(campaigns, filter, query);
  return (
    <>
      <div className="campaign-tools">
        <div role="group" aria-label="Show" className="campaign-filters">
          {(Object.keys(CAMPAIGN_FILTERS) as CampaignFilter[]).map((f) => (
            <button key={f} type="button" className="home-nav" aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {CAMPAIGN_FILTERS[f]} <span className="home-count">{filterCampaigns(campaigns, f).length}</span>
            </button>
          ))}
        </div>
        <input type="search" className="campaign-search" aria-label="Search campaigns" placeholder="Search by name or placement" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {shown.length === 0 ? (
        <p className="home-note">{query ? `No campaigns match “${query}”.` : filter === 'live' ? 'No campaign is live. Open one and add a flow.' : 'Every campaign has a flow.'}</p>
      ) : (
        <div className="campaign-scroll">
          <table className="campaign-table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Placement</th>
                <th scope="col">Status</th>
                <th scope="col">Audiences</th>
                <th scope="col">Flows</th>
                <th scope="col">Started</th>
                <th scope="col">Completed</th>
                <th scope="col">Rate</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => {
                const rate = completionRate(c);
                const live = isLive(c);
                return (
                  <tr key={c.placement}>
                    <th scope="row">
                      <a
                        href={hrefOf({ page: 'tests', campaign: c.placement })}
                        className="campaign-open"
                        onClick={(e) => {
                          if (!isPlainClick(e)) return;
                          e.preventDefault();
                          onOpen(c.placement);
                        }}
                      >
                        {c.name}
                      </a>
                    </th>
                    <td>
                      <code className="campaign-chip" translate="no">
                        {c.placement}
                      </code>
                    </td>
                    <td>
                      <span className={`home-status ${live ? 'live' : 'stopped'}`}>{live ? 'Live' : c.flows.length === 0 ? 'No flows' : 'Not live'}</span>
                    </td>
                    {/* "Everyone else" is always there. */}
                    <td>{c.audiences.length + 1}</td>
                    <td>{c.flows.length}</td>
                    <td>{formatCount(c.starts)}</td>
                    <td>{formatCount(c.completions)}</td>
                    <td>{rate === null ? <span aria-label="No one has started yet">–</span> : `${rate}%`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
