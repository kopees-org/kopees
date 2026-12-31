import React, { useCallback, useEffect, useState } from 'react';
import {
  CHARTS,
  PLATFORMS,
  addDays,
  changeLabel,
  measure,
  onPlatform,
  versionsIn,
  type Breakdown,
  type ChartId,
  type DailyRow,
  type PlatformFilter,
  type Range,
} from './analytics';
import { EVERYONE_ELSE, type Campaign } from './campaigns';
import { formatValue } from './LineChart';
import { ChartView, Select, rangeOptions } from './MetricChart';
import { reasonOf, request } from './request';
import { formatCount } from './results';
import { PageTitle } from './shell/PageTitle';
import { hrefOf, isPlainClick, type Route } from './shell/route';
import './styles/home-page.css';
import './styles/campaigns-page.css';
import './styles/analytics-page.css';

interface Data {
  range: Range;
  today: string;
  rows: DailyRow[];
  historyDays: number | null;
}

/** Analytics (DESIGN.md → Studio UX v2): every campaign added up and compared. One campaign's details are in its Results tab. */
export function AnalyticsPage({ chart, onNavigate }: { chart: ChartId; onNavigate: (to: Route) => void }) {
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [range, setRange] = useState<Range>(28);
  const [platform, setPlatform] = useState<PlatformFilter>('all');
  const [version, setVersion] = useState('');
  const [breakdown, setBreakdown] = useState<Breakdown | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    request('/v1/studio/campaigns', 'GET')
      .then((body) => active && setCampaigns((body as { campaigns: Campaign[] }).campaigns.filter((c) => c.flows.length > 0)))
      .catch((err) => active && setFailed(reasonOf(err)));
    return () => {
      active = false;
    };
  }, [attempt]);

  useEffect(() => {
    if (!campaigns) return;
    let active = true;
    const today = new Date().toISOString().slice(0, 10);
    // Twice the range: the period before is what the change compares with.
    const query = `from=${addDays(today, 1 - 2 * range)}&to=${today}`;
    Promise.all(
      campaigns.map(async ({ placement }) => {
        const { daily, historyDays = null } = (await request(`/v1/studio/analytics/${encodeURIComponent(placement)}/daily?${query}`, 'GET')) as { daily: DailyRow[]; historyDays?: number | null };
        return { rows: daily.map((r) => ({ ...r, placement })), historyDays };
      }),
    )
      .then((all) => active && setData({ range, today, rows: all.flatMap((a) => a.rows), historyDays: all[0]?.historyDays ?? null }))
      .catch((err) => active && setFailed(reasonOf(err)));
    return () => {
      active = false;
    };
  }, [campaigns, range]);

  const retry = useCallback(() => {
    setFailed(null);
    setCampaigns(null);
    setAttempt((n) => n + 1);
  }, []);

  const versions = versionsIn(data?.rows ?? []);
  // Another range may not have the picked version.
  const appVersion = versions.includes(version) ? version : '';
  // Until someone picks: campaigns next to each other, when there are several.
  const wanted = breakdown ?? ((campaigns?.length ?? 0) > 1 ? 'campaign' : 'none');
  const shownBy = wanted === 'version' && versions.length === 0 ? 'none' : wanted;
  const rows = onPlatform(data?.rows ?? [], platform).filter((r) => !appVersion || r.appVersion === appVersion);

  return (
    <main id="studio-main" className="home-page">
      <section className="home-main" aria-labelledby="analytics-title">
        <div className="analytics-body">
          <header>
            <PageTitle id="analytics-title">{CHARTS[chart].label}</PageTitle>
            <p className="modal-sub">{CHARTS[chart].about} This adds up all your campaigns.</p>
          </header>
          {failed ? (
            <p className="home-dialog-error" role="alert">
              Couldn’t load the numbers. {failed}{' '}
              <button type="button" className="ghost-btn" onClick={retry}>
                Try again
              </button>
            </p>
          ) : campaigns?.length === 0 ? (
            <p className="modal-sub">Nothing is published yet. Numbers appear here once apps show a published flow.</p>
          ) : !campaigns || !data ? (
            <p className="modal-sub" role="status">
              Loading numbers…
            </p>
          ) : (
            <>
              <div className="analytics-filters">
                <Select label="Dates" value={String(range)} onChange={(v) => setRange(Number(v) as Range)} options={rangeOptions(data.historyDays)} />
                <Select label="Platform" value={platform} onChange={(v) => setPlatform(v as PlatformFilter)} options={Object.entries(PLATFORMS)} />
                {versions.length > 0 && <Select label="App version" value={appVersion} onChange={setVersion} options={[['', 'All versions'], ...versions.map((v) => [v, v] as const)]} />}
                <Select
                  label="Break down by"
                  value={shownBy}
                  onChange={(v) => setBreakdown(v as Breakdown)}
                  options={[['none', 'Nothing'], ['campaign', 'Campaign'], ['platform', 'Platform'], ...(versions.length > 0 ? [['version', 'App version'] as const] : [])]}
                />
              </div>
              {/* While new numbers load, the old ones stay, faded. */}
              <div className="analytics-chart" aria-busy={data.range !== range}>
                <ChartView
                  chart={chart}
                  rows={rows}
                  range={data.range}
                  today={data.today}
                  breakdown={shownBy}
                  groups={campaigns.map((c) => ({ id: c.placement, name: c.name }))}
                  onOpenConnect={() => onNavigate({ page: 'connect' })}
                />
                <CampaignComparison campaigns={campaigns} rows={rows} range={data.range} today={data.today} onNavigate={onNavigate} />
              </div>
              <p className="modal-sub">
                Each person counts once per flow, on the day they first got there, so someone who starts two flows counts twice. Days are in UTC, and today isn’t over yet.
                {platform !== 'all' && ' People counted before Kopees recorded platforms are only under Everyone.'}
                {(appVersion || shownBy === 'version') && ' People count under the version of your app they had that day.'}
              </p>
            </>
          )}
        </div>
      </section>
    </main>
  );
}

/** Every campaign's numbers in the period, the busiest first. Each links to its Results tab. */
export function CampaignComparison({ campaigns, rows, range, today, onNavigate }: { campaigns: Campaign[]; rows: DailyRow[]; range: Range; today: string; onNavigate: (to: Route) => void }) {
  const start = addDays(today, 1 - range);
  const lines = campaigns
    .map((campaign) => {
      const own = rows.filter((r) => r.placement === campaign.placement);
      const now = own.filter((r) => r.day >= start);
      const starts = measure(now, 'starts');
      return { campaign, now, starts, change: changeLabel(starts, measure(own.filter((r) => r.day < start), 'starts'), 'starts') };
    })
    .sort((a, b) => (b.starts ?? 0) - (a.starts ?? 0) || a.campaign.name.localeCompare(b.campaign.name));
  return (
    <section className="results-section" aria-labelledby="by-campaign">
      <h2 id="by-campaign">Campaigns compared</h2>
      <div className="campaign-scroll">
        <table className="campaign-table results">
          <thead>
            <tr>
              <th scope="col">Campaign</th>
              <th scope="col">Flows</th>
              <th scope="col">Started</th>
              <th scope="col">Change</th>
              <th scope="col">Completed</th>
              <th scope="col">Rate</th>
              <th scope="col">Typical time</th>
              <th scope="col">Notifications</th>
            </tr>
          </thead>
          <tbody>
            {lines.map(({ campaign, now, starts, change }) => {
              const to: Route = { page: 'tests', campaign: campaign.placement, audience: EVERYONE_ELSE, tab: 'results' };
              return (
                <tr key={campaign.placement}>
                  <th scope="row">
                    <a
                      href={hrefOf(to)}
                      className="campaign-open"
                      onClick={(e) => {
                        if (!isPlainClick(e)) return;
                        e.preventDefault();
                        onNavigate(to);
                      }}
                    >
                      {campaign.name}
                    </a>
                  </th>
                  <td>{campaign.flows.length}</td>
                  <td>{formatCount(starts ?? 0)}</td>
                  <td>{change ?? '–'}</td>
                  <td>{formatCount(measure(now, 'completed') ?? 0)}</td>
                  <td>{formatValue(measure(now, 'rate'), 'percent', '–')}</td>
                  <td>{formatValue(measure(now, 'time'), 'seconds', '–')}</td>
                  <td>{formatValue(measure(now, 'notifications'), 'percent', '–')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="modal-sub">Open a campaign for its screen funnel, quiz answers and how its flows compare. Change is against the period before. A dash means there’s nothing to measure.</p>
    </section>
  );
}
