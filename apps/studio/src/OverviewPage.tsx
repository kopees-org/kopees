import React, { useCallback, useEffect, useState } from 'react';
import { LoadingShapes } from './LoadingShapes';
import { CHARTS, PLATFORMS, RANGES, addDays, unitOf, type DailyRow, type PlatformFilter, type Range } from './analytics';
import { Select, rangeOptions } from './MetricChart';
import type { Campaign } from './campaigns';
import { FlowThumb } from './FlowThumb';
import { toFlowCards, type FlowCard } from './homeCards';
import { IconCheck } from './icons';
import { formatValue } from './LineChart';
import { setupSteps, sparkline, summarize, type CampaignNumbers, type StepId, type Tile } from './overview';
import { PlanNotice } from './PlanNotice';
import { reasonOf, request } from './request';
import { formatCount } from './results';
import { PageTitle } from './shell/PageTitle';
import { formatAge } from './shell/PublishPopover';
import { hrefOf, isPlainClick, type Route } from './shell/route';
import './styles/home-page.css';
import './styles/campaigns-page.css';
import './styles/analytics-page.css';
import './styles/overview-page.css';

type Loaded = { campaigns: Campaign[]; cards: FlowCard[] };
type Numbers = { range: Range; today: string; rows: Map<string, DailyRow[]> };

interface OverviewPageProps {
  /** Saves edits that are still on their way, so the flows are up to date. */
  beforeLoad: () => Promise<void>;
  /** An app with the SDK was seen. Null until known. */
  connected: boolean | null;
  onNavigate: (to: Route) => void;
  onOpenDraft: (draftId: string) => Promise<boolean>;
}

/** Overview (DESIGN.md → Studio UX v2): how the onboarding does, what's live, and what to do next. */
export function OverviewPage({ beforeLoad, connected, onNavigate, onOpenDraft }: OverviewPageProps) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [numbers, setNumbers] = useState<Numbers | null>(null);
  const [failed, setFailed] = useState<{ what: 'page' | 'numbers'; reason: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [range, setRange] = useState<Range>(28);
  const [historyDays, setHistoryDays] = useState<number | null>(null);
  const [platform, setPlatform] = useState<PlatformFilter>('all');

  useEffect(() => {
    let active = true;
    (async () => {
      await beforeLoad();
      const [campaigns, drafts] = await Promise.all([request('/v1/studio/campaigns', 'GET'), request('/v1/studio/drafts', 'GET')]);
      const cards = toFlowCards(drafts);
      if (active) setLoaded({ campaigns: (campaigns as { campaigns: Campaign[] }).campaigns, cards });
    })().catch((err) => active && setFailed({ what: 'page', reason: reasonOf(err) }));
    return () => {
      active = false;
    };
  }, [beforeLoad, attempt]);

  useEffect(() => {
    if (!loaded) return;
    let active = true;
    const today = new Date().toISOString().slice(0, 10);
    // Twice the range: the period before is what the change compares with.
    const query = `from=${addDays(today, 1 - 2 * range)}&to=${today}`;
    request(`/v1/studio/daily?${query}`, 'GET')
      .then((body) => {
        if (!active) return;
        const { daily, historyDays } = body as { daily: Array<DailyRow & { placement: string }>; historyDays: number | null };
        // Every campaign with flows has its place, also without numbers yet.
        const rows = new Map(loaded.campaigns.filter((c) => c.flows.length > 0).map((c): [string, DailyRow[]] => [c.placement, []]));
        for (const { placement, ...row } of daily) rows.get(placement)?.push(row);
        setHistoryDays(historyDays);
        setNumbers({ range, today, rows });
      })
      .catch((err) => active && setFailed({ what: 'numbers', reason: reasonOf(err) }));
    return () => {
      active = false;
    };
  }, [loaded, range]);

  const retry = useCallback(() => {
    setFailed(null);
    setLoaded(null);
    setAttempt((n) => n + 1);
  }, []);

  const steps = loaded && setupSteps(loaded.cards, loaded.campaigns, connected);
  const everStarted = loaded?.campaigns.some((c) => c.starts > 0) ?? false;
  const summary = loaded && numbers ? summarize(numbers.rows, loaded.campaigns, numbers.range, numbers.today, platform) : null;

  return (
    <main id="studio-main" className="home-page">
      <section className="home-main overview" aria-busy={!loaded}>
        <header className="home-head">
          <PageTitle>Overview</PageTitle>
          {everStarted && (
            <div className="analytics-filters">
              <Select label="Dates" value={String(range)} onChange={(v) => setRange(Number(v) as Range)} options={rangeOptions(historyDays)} />
              <Select label="Platform" value={platform} onChange={(v) => setPlatform(v as PlatformFilter)} options={Object.entries(PLATFORMS)} />
            </div>
          )}
        </header>
        {failed && (
          <div className="home-note" role="alert">
            <p>{failed.what === 'page' ? 'Couldn’t load the overview.' : 'Couldn’t load the numbers.'} {failed.reason} Live apps aren’t affected.</p>
            <button type="button" className="ghost-btn" onClick={retry}>
              Try again
            </button>
          </div>
        )}
        {!loaded && !failed && <LoadingShapes label="Loading the overview" shape="tiles" />}
        <PlanNotice />
        {steps && <Checklist steps={steps} onNavigate={onNavigate} />}
        {loaded && everStarted && failed?.what !== 'numbers' && (summary && numbers ? (
          <>
            <div className="tiles" aria-busy={numbers.range !== range}>
              {summary.tiles.map((t) => (
                <StatTile key={t.metric} tile={t} range={numbers.range} onNavigate={onNavigate} />
              ))}
            </div>
            <p className="modal-sub">Someone who starts two flows counts once for each. Days are in UTC, and today isn’t over yet.</p>
          </>
        ) : (
          <LoadingShapes label="Loading numbers" shape="tiles" />
        ))}
        {summary && summary.campaigns.length > 0 && <LiveCampaigns campaigns={summary.campaigns} onNavigate={onNavigate} />}
        {loaded && <RecentFlows cards={loaded.cards} onNavigate={onNavigate} onOpenDraft={onOpenDraft} />}
      </section>
    </main>
  );
}

function PageLink({ to, onNavigate, className, children }: { to: Route; onNavigate: (to: Route) => void; className?: string; children: React.ReactNode }) {
  return (
    <a
      href={hrefOf(to)}
      className={className}
      onClick={(e) => {
        if (!isPlainClick(e)) return;
        e.preventDefault();
        onNavigate(to);
      }}
    >
      {children}
    </a>
  );
}

const W = 240;
const H = 44;

/** One number, how it changed and its shape over time. The chart behind it has every value, and a table. */
export function StatTile({ tile, range, onNavigate }: { tile: Tile; range: Range; onNavigate: (to: Route) => void }) {
  const { path, end } = sparkline(tile.points, W, H);
  return (
    <article className="tile chart-s1">
      <h2>
        <PageLink to={{ page: 'analytics', chart: tile.metric }} onNavigate={onNavigate} className="tile-open">
          {CHARTS[tile.metric].label}
        </PageLink>
      </h2>
      <p className="tile-value">{tile.value === null ? '–' : formatValue(tile.value, unitOf(tile.metric))}</p>
      <p className="tile-change">{tile.value === null ? 'No starts in this period' : tile.change === null ? `Last ${RANGES[range]}` : tile.change === 'Same as before' ? tile.change : `${tile.change} from the ${RANGES[range]} before`}</p>
      <svg viewBox={`-4 -4 ${W + 8} ${H + 8}`} aria-hidden="true">
        <path d={path} className="tile-line" />
        {end && <circle cx={end.x} cy={end.y} r="4" className="tile-end" />}
      </svg>
    </article>
  );
}

const STEP: Record<StepId, { title: string; detail: string; action: string; to: Route }> = {
  flow: { title: 'Create a flow', detail: 'Start from a template and make it yours.', action: 'Browse templates', to: { page: 'templates' } },
  campaign: { title: 'Add it to a campaign', detail: 'A campaign decides who sees which flow, and where in your app.', action: 'Open Campaigns', to: { page: 'tests' } },
  connect: { title: 'Connect your app', detail: 'Install the SDK. The first time your app asks for a flow, it shows up here.', action: 'Connect app', to: { page: 'connect' } },
};

export function Checklist({ steps, onNavigate }: { steps: Array<{ id: StepId; done: boolean }>; onNavigate: (to: Route) => void }) {
  const next = steps.find((s) => !s.done);
  return (
    <section className="setup" aria-labelledby="setup-title">
      <h2 id="setup-title">Get your first flow to people</h2>
      <p>
        {steps.filter((s) => s.done).length} of {steps.length} done
      </p>
      <ol>
        {steps.map((s, i) => {
          const { title, detail, action, to } = STEP[s.id];
          return (
            <li key={s.id} className={s.done ? 'done' : undefined}>
              <span className="setup-mark" aria-hidden="true">
                {s.done ? <IconCheck size={13} /> : i + 1}
              </span>
              <div>
                <h3>
                  {title}
                  {s.done && <span className="sr-only">, done</span>}
                </h3>
                {!s.done && <p>{detail}</p>}
              </div>
              {!s.done && (
                <PageLink to={to} onNavigate={onNavigate} className={s === next ? 'primary-btn' : 'ghost-btn'}>
                  {action}
                </PageLink>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const SHOWN = 5;

export function LiveCampaigns({ campaigns, onNavigate }: { campaigns: CampaignNumbers[]; onNavigate: (to: Route) => void }) {
  return (
    <section aria-labelledby="live-title" className="overview-part">
      <header>
        <h2 id="live-title">Live campaigns</h2>
        <PageLink to={{ page: 'tests' }} onNavigate={onNavigate}>
          All campaigns
        </PageLink>
      </header>
      <div className="campaign-scroll">
        <table className="campaign-table overview-campaigns">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Flows</th>
              <th scope="col">Started</th>
              <th scope="col">Completed</th>
              <th scope="col">Rate</th>
            </tr>
          </thead>
          <tbody>
            {campaigns.slice(0, SHOWN).map(({ campaign, starts, completed, rate }) => (
              <tr key={campaign.placement}>
                <th scope="row">
                  <PageLink to={{ page: 'tests', campaign: campaign.placement }} onNavigate={onNavigate} className="campaign-open">
                    {campaign.name}
                  </PageLink>
                  {campaigns.some((c) => c.campaign !== campaign && c.campaign.name === campaign.name) && <small translate="no">{campaign.placement}</small>}
                </th>
                <td>{campaign.flows.length}</td>
                <td>{formatCount(starts)}</td>
                <td>{formatCount(completed)}</td>
                <td>{rate === null ? 'None yet' : `${rate}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {campaigns.length > SHOWN && (
        <p className="modal-sub">
          The {SHOWN} with the most starts, of {campaigns.length}.
        </p>
      )}
    </section>
  );
}

function RecentFlows({ cards, onNavigate, onOpenDraft }: { cards: FlowCard[]; onNavigate: (to: Route) => void; onOpenDraft: (draftId: string) => Promise<boolean> }) {
  const editedAt = (c: FlowCard) => c.updatedAt ?? c.published?.updatedAt ?? '';
  const recent = cards
    .filter((c) => !c.archived)
    .sort((a, b) => editedAt(b).localeCompare(editedAt(a)))
    .slice(0, 4);
  if (recent.length === 0) return null;
  const now = Date.now();
  return (
    <section aria-labelledby="recent-title" className="overview-part">
      <header>
        <h2 id="recent-title">Recently edited flows</h2>
        <PageLink to={{ page: 'home' }} onNavigate={onNavigate}>
          All flows
        </PageLink>
      </header>
      <ul className="recent">
        {recent.map((card) => {
          const age = formatAge(editedAt(card) || undefined, now);
          return (
            <li key={card.draftId}>
              <FlowThumb flow={card.flow} scale={0.2} />
              <h3>
                <PageLink to={{ page: 'studio', flow: card.draftId }} onNavigate={() => void onOpenDraft(card.draftId)} className="recent-open">
                  {card.name}
                </PageLink>
              </h3>
              <p>{age ? `Edited ${age}` : 'Not edited yet'}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
