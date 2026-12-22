import React, { useEffect, useId, useState } from 'react';
import { PLATFORM_LABEL, moved, statusOf, verdictText, type AbTest } from './abTests';
import { ConfirmChange, NameDialog, NewAudienceDialog, PickFlowDialog, TakenNote, publishNote, type Confirmable, type NewAudience } from './CampaignDialogs';
import { EVERYONE_ELSE, cardFor, completionRate, variantIn, type Campaign } from './campaigns';
import type { CampaignView } from './CampaignsPage';
import { FlowThumb } from './FlowThumb';
import type { FlowCard } from './homeCards';
import { HomeDialog, TrafficDialog } from './HomeDialogs';
import { IconCheck, IconChevronDown, IconChevronUp, IconCopy, IconEdit, IconPlus } from './icons';
import { request } from './request';
import { formatCount } from './results';
import { PageTitle } from './shell/PageTitle';
import { AUDIENCE_TABS, hrefOf, isPlainClick, type AudienceTab } from './shell/route';
import { evenShares, shareLabel, type TrafficRow } from './traffic';

type Pending = Confirmable | { kind: 'pick' | 'split' | 'audience' | 'rename' | 'delete' | 'new-flow' } | { kind: 'add'; card: FlowCard };

interface CampaignPageProps {
  campaign: Campaign;
  cards: FlowCard[];
  view: CampaignView;
  onView: (view: CampaignView) => void;
  /** Runs a change and loads the campaign again. Returns what went wrong, if anything. */
  change: (run: () => Promise<unknown>) => Promise<string | null>;
  onRefresh: () => void;
  onOpenDraft: (draftId: string) => Promise<boolean>;
  /** A flow (its draft) to add as soon as the page opens. */
  adding?: string | null;
  onAdding?: () => void;
}

/** The flow being added has no variant in this campaign yet. */
const ADDED = '(new)';
const date = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** One campaign: its audiences on the left, and the open one's flows, results and settings. */
export function CampaignPage({ campaign, cards, view, onView, change, onRefresh, onOpenDraft, adding, onAdding }: CampaignPageProps) {
  const [pending, setPending] = useState<Pending | null>(() => {
    const card = adding ? cards.find((c) => c.draftId === adding) : undefined;
    return card ? { kind: 'add', card } : null;
  });
  useEffect(() => onAdding?.(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const { placement, audiences, ended } = campaign;
  const all = [...audiences, ...ended];
  // `null` is "Everyone else".
  const test = view.audience === EVERYONE_ELSE ? null : (all.find((a) => a.id === view.audience) ?? audiences[0] ?? null);
  const tab = view.tab === 'settings' && !test ? 'flows' : (view.tab ?? 'flows');
  const base = `/v1/studio/campaigns/${encodeURIComponent(placement)}`;
  const close = () => setPending(null);
  const empty = campaign.flows.length === 0;
  const show = (audience: string, nextTab: AudienceTab = tab) => onView({ campaign: placement, audience, tab: nextTab });

  /** Puts a library flow in the campaign, and returns its variant there. */
  const add = async (card: FlowCard): Promise<string> => ((await request(`${base}/flows`, 'POST', { draftId: card.draftId })) as { variantId: string }).variantId;

  const send = (p: Confirmable) =>
    p.kind === 'move'
      ? request(`/v1/studio/placements/${encodeURIComponent(placement)}/campaign-order`, 'PUT', { ids: p.ids })
      : request(`/v1/studio/tests/${encodeURIComponent(p.test.id)}/${p.kind}`, 'POST', p.kind === 'end' ? { winner: p.winner } : {});

  const start = (audience: NewAudience) =>
    change(async () => {
      const shares: Record<string, number> = {};
      let controlId = '';
      for (const { card, share } of audience.flows) {
        const id = variantIn(campaign, card) ?? (await add(card));
        controlId ||= id;
        shares[id] = share;
      }
      const { name, platform, goal } = audience;
      const { test: started } = (await request('/v1/studio/tests', 'POST', { name, placement, platform, goal, controlId, shares })) as { test: AbTest };
      show(started.id, 'flows');
    });

  const here: TrafficRow[] = test
    ? test.variants.map((v) => ({ variantId: v.id, name: v.name, ios: v.share, android: v.share }))
    : campaign.flows.map(({ variantId, name, ios, android }) => ({ variantId, name, ios, android }));
  const active = (rows: TrafficRow[]) => rows.filter((r) => r.ios > 0 || r.android > 0);
  const addable = cards.filter((c) => {
    const id = variantIn(campaign, c);
    return !c.archived && !active(here).some((r) => r.variantId === id);
  });

  /** The split with one more flow in it, even to start with. */
  const withFlow = (card: FlowCard): TrafficRow[] => {
    const id = variantIn(campaign, card) ?? ADDED;
    const rows = here.some((r) => r.variantId === id) ? here : [...here, { variantId: id, name: card.name, ios: 0, android: 0 }];
    const joins = rows.filter((r) => r.variantId === id || r.ios > 0 || r.android > 0);
    const even = evenShares(joins.length);
    return rows.map((r) => ({ ...r, ios: even[joins.indexOf(r)] ?? 0, android: even[joins.indexOf(r)] ?? 0 }));
  };

  const saveSplit = (traffic: { shares: Record<string, number>; ios?: Record<string, number>; android?: Record<string, number> }, card?: FlowCard) =>
    change(async () => {
      let body = traffic;
      if (card && ADDED in traffic.shares) {
        const id = await add(card);
        const named = (shares: Record<string, number>) => Object.fromEntries(Object.entries(shares).map(([k, v]) => [k === ADDED ? id : k, v]));
        body = { shares: named(traffic.shares), ...(traffic.ios && traffic.android ? { ios: named(traffic.ios), android: named(traffic.android) } : {}) };
      }
      return test
        ? request(`/v1/studio/tests/${encodeURIComponent(test.id)}/shares`, 'PUT', { shares: body.shares })
        : request(`/v1/studio/placements/${encodeURIComponent(placement)}/traffic`, 'PUT', body);
    });

  const who = test ? (test.platform === 'all' ? 'everyone' : `people on ${PLATFORM_LABEL[test.platform]}`) : 'everyone who isn’t in another audience';

  return (
    <main id="studio-main" className="campaign-page">
      <section className="campaign-side" aria-label="Campaign">
        <a
          href={hrefOf({ page: 'tests' })}
          className="campaign-back"
          onClick={(e) => {
            if (!isPlainClick(e)) return;
            e.preventDefault();
            onView({});
          }}
        >
          <span aria-hidden="true">‹</span> Campaigns
        </a>
        <div className="campaign-name">
          <PageTitle>{campaign.name}</PageTitle>
          <button type="button" className="campaign-icon-btn" aria-label="Rename the campaign" title="Rename" onClick={() => setPending({ kind: 'rename' })}>
            <IconEdit size={14} />
          </button>
        </div>
        <Placement placement={placement} />
        <AudienceList campaign={campaign} current={test} onShow={(id) => show(id)} onMove={(moving, ids) => setPending({ kind: 'move', test: moving, ids })} />
        {!empty && (
          <button type="button" className="ghost-btn" onClick={() => setPending({ kind: 'audience' })}>
            <IconPlus size={12} /> Add audience
          </button>
        )}
        {empty && (
          <button type="button" className="ghost-btn" onClick={() => setPending({ kind: 'delete' })}>
            Delete campaign
          </button>
        )}
      </section>

      <section className="campaign-main" aria-labelledby="audience-title">
        <header className="campaign-head">
          <div>
            <h2 id="audience-title">{test?.name ?? 'Everyone else'}</h2>
            <p className="modal-sub">
              {test ? (
                <>
                  {PLATFORM_LABEL[test.platform]} · {statusOf(test)} · {test.endedAt ? `${date(test.startedAt)} to ${date(test.endedAt)}` : `since ${date(test.startedAt)}`}
                </>
              ) : audiences.length > 0 ? (
                'People who aren’t in an audience above.'
              ) : (
                'Everyone who opens this place in your app. Add an audience to treat some of them differently.'
              )}
            </p>
          </div>
          {tab === 'results' && (
            <button type="button" className="ghost-btn" onClick={onRefresh}>
              Refresh
            </button>
          )}
          {tab === 'flows' && !empty && !test?.endedAt && (!test || test.campaign) && (
            <div className="campaign-actions">
              <button type="button" className="ghost-btn" disabled={here.length < 2} title={here.length < 2 ? 'Add a second flow first' : undefined} onClick={() => setPending({ kind: 'split' })}>
                Edit split
              </button>
              <button type="button" className="primary-btn" onClick={() => setPending({ kind: 'pick' })}>
                <IconPlus size={12} /> Add flow
              </button>
            </div>
          )}
        </header>
        <Tabs value={tab} tabs={test ? (['flows', 'results', 'settings'] as const) : (['flows', 'results'] as const)} onChange={(t) => show(test?.id ?? EVERYONE_ELSE, t)}>
          {test && !test.endedAt && !test.paused && tab !== 'settings' && <TakenNote earlier={audiences.slice(0, audiences.indexOf(test))} platform={test.platform} />}
          {!test && tab === 'flows' && <TakenNote earlier={audiences} platform="all" />}
          {tab === 'flows' &&
            (empty ? (
              <div className="campaign-empty">
                <h3>No flow yet</h3>
                <p>Apps that ask for this placement show their built-in flow until you add one. The first flow you add goes live for everyone.</p>
                <button type="button" className="primary-btn" onClick={() => setPending({ kind: 'pick' })}>
                  <IconPlus size={12} /> Add flow
                </button>
              </div>
            ) : (
              <FlowTiles rows={here} campaign={campaign} cards={cards} test={test} onOpenDraft={onOpenDraft} />
            ))}
          {tab === 'results' &&
            (test ? (
              <AudienceResults test={test} cards={cards} onMakeLive={(winner) => setPending({ kind: 'end', test, winner })} />
            ) : (
              <EveryoneResults campaign={campaign} />
            ))}
          {tab === 'settings' && test && (
            <AudienceSettings
              key={test.id}
              test={test}
              cards={cards}
              onRename={(name) => change(() => request(`/v1/studio/tests/${encodeURIComponent(test.id)}`, 'PATCH', { name }))}
              onPause={() => setPending({ kind: test.paused ? 'resume' : 'pause', test })}
              onEnd={() => setPending({ kind: 'end', test })}
            />
          )}
        </Tabs>
      </section>

      {pending?.kind === 'pick' && <PickFlowDialog cards={addable} onPick={(card) => setPending({ kind: 'add', card })} onNew={() => setPending({ kind: 'new-flow' })} onClose={close} />}
      {pending?.kind === 'new-flow' && (
        <NameDialog
          title="New flow"
          submitLabel="Create and edit"
          hint="Nobody sees it until you publish it and give it a share of people here."
          onSubmit={async (name) => {
            try {
              const { draft } = (await request('/v1/studio/drafts', 'POST', { name, placement })) as { draft: { draftId: string } };
              await onOpenDraft(draft.draftId);
              return null;
            } catch (err) {
              return err instanceof Error ? err.message : 'Something went wrong. Try again.';
            }
          }}
          onClose={close}
        />
      )}
      {pending?.kind === 'add' && empty && (
        <HomeDialog title={`Make “${pending.card.name}” live for everyone?`} submitLabel="Update live apps" busyLabel="Updating…" onSubmit={() => change(() => add(pending.card))} onClose={close}>
          <p className="modal-sub">
            It’s the first flow here, so everyone whose app asks for <strong translate="no">{placement}</strong> gets it.
            {publishNote(pending.card)}
          </p>
        </HomeDialog>
      )}
      {pending && (pending.kind === 'split' || (pending.kind === 'add' && !empty)) && (
        <TrafficDialog
          key={pending.kind}
          title={pending.kind === 'add' ? `Add “${pending.card.name}”` : 'Edit split'}
          placement={placement}
          intro={
            <>
              This is for {who}, in <strong>{campaign.name}</strong>. Flows at 0% get nobody.
              {pending.kind === 'add' && publishNote(pending.card)}
            </>
          }
          note={test ? 'People keep the flow they already have, unless it goes to 0%. New people get the new split.' : undefined}
          rows={pending.kind === 'add' ? withFlow(pending.card) : here}
          perPlatform={!test}
          onSave={(traffic) => saveSplit(traffic, pending.kind === 'add' ? pending.card : undefined)}
          onClose={close}
        />
      )}
      {pending?.kind === 'audience' && <NewAudienceDialog campaign={campaign} cards={cards} onCreate={start} onClose={close} />}
      {pending?.kind === 'rename' && (
        <NameDialog title="Rename campaign" submitLabel="Rename" name={campaign.name} hint="Only your team sees it. The placement stays the same." onSubmit={(name) => change(() => request(base, 'PATCH', { name }))} onClose={close} />
      )}
      {pending?.kind === 'delete' && (
        <HomeDialog
          title={`Delete “${campaign.name}”?`}
          submitLabel="Delete campaign"
          busyLabel="Deleting…"
          onSubmit={async () => {
            const problem = await change(() => request(base, 'DELETE'));
            if (!problem) onView({});
            return problem;
          }}
          onClose={close}
        >
          <p className="modal-sub">It has no flows, so live apps don’t change.</p>
        </HomeDialog>
      )}
      {pending && 'test' in pending && <ConfirmChange pending={pending} audiences={audiences} onSubmit={() => change(() => send(pending))} onClose={close} />}
    </main>
  );
}

function Placement({ placement }: { placement: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="campaign-placement">
      <span>Placement</span>
      <code translate="no">{placement}</code>
      <button
        type="button"
        className="campaign-icon-btn"
        aria-label="Copy the placement"
        title="Copy"
        onClick={() => {
          void navigator.clipboard.writeText(placement).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          });
        }}
      >
        {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
      </button>
      <span className="sr-only" role="status">
        {copied && 'Copied'}
      </span>
    </div>
  );
}

export function AudienceList({
  campaign,
  current,
  onShow,
  onMove,
}: {
  campaign: Campaign;
  current: AbTest | null;
  onShow: (id: string) => void;
  onMove: (test: AbTest, ids: string[]) => void;
}) {
  const [dragged, setDragged] = useState<AbTest | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const movable = campaign.audiences.filter((a) => a.campaign);
  const ids = movable.map((a) => a.id);

  const item = (id: string, name: string, detail: string, isCurrent: boolean, place?: number) => (
    <a
      href={hrefOf({ page: 'tests', campaign: campaign.placement, audience: id })}
      className="audience"
      aria-current={isCurrent ? 'true' : undefined}
      draggable={false}
      onClick={(e) => {
        if (!isPlainClick(e)) return;
        e.preventDefault();
        onShow(id);
      }}
    >
      {place !== undefined && <span className="audience-place">{place}</span>}
      <span className="audience-text">
        <strong>{name}</strong>
        <span>{detail}</span>
      </span>
    </a>
  );
  const flows = (n: number) => `${n} ${n === 1 ? 'flow' : 'flows'}`;
  const running = (a: AbTest) => a.variants.filter((v) => v.share > 0).length;
  const drop = (target: AbTest) => {
    if (dragged && dragged !== target && target.campaign) {
      const rest = ids.filter((id) => id !== dragged.id);
      // Dropped on one further down, it goes after it; further up, before it.
      const after = ids.indexOf(dragged.id) < ids.indexOf(target.id) ? 1 : 0;
      rest.splice(rest.indexOf(target.id) + after, 0, dragged.id);
      onMove(dragged, rest);
    }
    setDragged(null);
    setOver(null);
  };

  return (
    <nav className="audiences" aria-label="Audiences">
      <h2>Audiences</h2>
      <p>Checked top to bottom. People get the first one that’s for them.</p>
      <ol>
        {campaign.audiences.map((a, i) => {
          const isCurrent = a === current;
          const up = moved(ids, a.id, -1);
          const down = moved(ids, a.id, 1);
          return (
            <li
              key={a.id}
              className={over === a.id && dragged !== a ? 'over' : undefined}
              draggable={ids.length > 1 && Boolean(a.campaign)}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'move';
                setDragged(a);
              }}
              onDragOver={(e) => {
                if (!dragged) return;
                e.preventDefault();
                setOver(a.id);
              }}
              onDrop={(e) => {
                e.preventDefault();
                drop(a);
              }}
              onDragEnd={() => {
                setDragged(null);
                setOver(null);
              }}
            >
              {item(a.id, a.name, `${PLATFORM_LABEL[a.platform]} · ${flows(running(a))} · ${statusOf(a)}`, isCurrent, i + 1)}
              {isCurrent && (up || down) && (
                // `disabled` would drop the focus when a move reaches the end of the list.
                <span className="audience-move">
                  <button type="button" className="campaign-icon-btn" aria-label={`Move “${a.name}” up`} title="Move up" aria-disabled={!up} onClick={() => up && onMove(a, up)}>
                    <IconChevronUp size={14} />
                  </button>
                  <button type="button" className="campaign-icon-btn" aria-label={`Move “${a.name}” down`} title="Move down" aria-disabled={!down} onClick={() => down && onMove(a, down)}>
                    <IconChevronDown size={14} />
                  </button>
                </span>
              )}
            </li>
          );
        })}
        <li>{item(EVERYONE_ELSE, 'Everyone else', `${flows(campaign.flows.filter((f) => f.ios > 0 || f.android > 0).length)} · Always last`, current === null)}</li>
      </ol>
      {campaign.ended.length > 0 && (
        <details open={Boolean(current?.endedAt) || undefined}>
          <summary>Ended ({campaign.ended.length})</summary>
          <ul>
            {campaign.ended.map((a) => (
              <li key={a.id}>{item(a.id, a.name, `${PLATFORM_LABEL[a.platform]} · ended ${a.endedAt ? date(a.endedAt) : ''}`, a === current)}</li>
            ))}
          </ul>
        </details>
      )}
    </nav>
  );
}

/** Tabs with the arrow keys, Home and End (ARIA tabs pattern). */
function Tabs({ value, tabs, onChange, children }: { value: AudienceTab; tabs: readonly AudienceTab[]; onChange: (tab: AudienceTab) => void; children: React.ReactNode }) {
  const id = useId();
  return (
    <>
      <div
        role="tablist"
        aria-label="Audience"
        className="campaign-tabs"
        onKeyDown={(e) => {
          const i = tabs.indexOf(value);
          const to = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key];
          if (to === undefined) return;
          e.preventDefault();
          onChange(tabs[to]!);
          (e.currentTarget.children[to] as HTMLElement | undefined)?.focus();
        }}
      >
        {tabs.map((t) => (
          <button key={t} type="button" role="tab" id={`${id}-${t}`} aria-selected={t === value} aria-controls={`${id}-panel`} tabIndex={t === value ? 0 : -1} onClick={() => onChange(t)}>
            {AUDIENCE_TABS[t]}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${value}`} className="campaign-panel">
        {children}
      </div>
    </>
  );
}

export function FlowTiles({
  rows,
  campaign,
  cards,
  test,
  onOpenDraft,
}: {
  rows: TrafficRow[];
  campaign: Campaign;
  cards: FlowCard[];
  test: AbTest | null;
  onOpenDraft: (draftId: string) => Promise<boolean>;
}) {
  // An audience's stopped flows stay, because people got them. Elsewhere 0% means it's only in the campaign.
  const shown = rows.filter((r) => test || r.ios > 0 || r.android > 0).sort((a, b) => b.ios + b.android - a.ios - a.android);
  const others = rows.filter((r) => !shown.includes(r));
  return (
    <>
      {shown.length === 0 && <p className="home-note">Nobody here gets a flow, so apps show their built-in one. Add a flow or edit the split.</p>}
      <ul className="flow-tiles">
        {shown.map((row) => {
          const card = cardFor(cards, campaign.placement, row.variantId);
          const share = shareLabel({ weight: row.ios, platformWeights: { ios: row.ios, android: row.android } });
          return (
            <li key={row.variantId} className="flow-tile">
              <div className="flow-tile-stage">{card ? <FlowThumb flow={card.flow} scale={0.42} /> : <span>No preview</span>}</div>
              <div className="flow-tile-body">
                <h3>
                  {card && !card.archived ? (
                    <button type="button" className="home-card-open" aria-label={`Edit “${row.name}”`} title="Open in the editor" onClick={() => void onOpenDraft(card.draftId)}>
                      {row.name}
                    </button>
                  ) : (
                    row.name
                  )}
                </h3>
                <p className="flow-tile-share">{row.ios > 0 || row.android > 0 ? share : 'Stopped'}</p>
                {row.ios === row.android && (
                  <span className="home-results-bar" aria-hidden="true">
                    <span style={{ width: `${row.ios}%` }} />
                  </span>
                )}
                {card?.published && card.unpublishedChanges && <p className="flow-tile-note">Unpublished changes. People see version {card.published.version}.</p>}
              </div>
            </li>
          );
        })}
      </ul>
      {others.length > 0 && <p className="modal-sub">Also in this campaign, with nobody here: {others.map((r) => r.name).join(', ')}.</p>}
    </>
  );
}

export function AudienceResults({ test, cards, onMakeLive }: { test: AbTest; cards: FlowCard[]; onMakeLive: (variantId: string) => void }) {
  const verdict = verdictText(test);
  const winner = test.variants.find((v) => v.id === test.winner);
  return (
    <>
      <div className={`campaign-verdict ${test.verdict.status}`} role="status">
        <strong>{verdict.title}</strong>
        <p>{verdict.detail}</p>
      </div>
      {test.endedBy === 'split_changed' && <p className="modal-sub">It ended because someone changed who sees these flows.</p>}
      {winner && <p className="modal-sub">“{winner.name}” was made live when it ended.</p>}
      <div className="campaign-scroll">
        <table className="campaign-table results">
          <thead>
            <tr>
              <th scope="col">Flow</th>
              <th scope="col">People</th>
              <th scope="col">Started</th>
              <th scope="col">{goalName(test, cards)}</th>
              <th scope="col">Rate</th>
              {test.variants.length > 1 && <th scope="col">Beats “{test.variants[0]!.name}”</th>}
              {!test.endedAt && (
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {test.variants.map((v, i) => (
              <tr key={v.id}>
                <th scope="row">
                  {v.name}
                  {v.changed && <small>Published again since it started, so its numbers mix versions</small>}
                </th>
                <td>{v.share > 0 ? `${v.share}%` : 'Stopped'}</td>
                <td>{formatCount(v.starts)}</td>
                <td>{formatCount(v.reached)}</td>
                <td>{v.starts > 0 ? `${v.rate}%` : 'None yet'}</td>
                {test.variants.length > 1 && <td>{i === 0 ? '' : v.chance === null ? 'None yet' : `${Math.min(99, Math.max(1, v.chance))}% chance`}</td>}
                {!test.endedAt && (
                  <td>
                    <button type="button" className="ghost-btn" aria-label={`Make live: ${v.name}`} onClick={() => onMakeLive(v.id)}>
                      Make live
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="modal-sub">Only people this audience gave a flow count, once per flow.</p>
    </>
  );
}

function goalName({ goal, placement, variants }: AbTest, cards: FlowCard[]): string {
  if (goal.type === 'completed') return 'Completed';
  const flow = cardFor(cards, placement, variants[0]!.id)?.flow;
  return `Reached “${flow?.screens.find((s) => s.id === goal.screenId)?.name ?? goal.screenId}”`;
}

export function EveryoneResults({ campaign }: { campaign: Campaign }) {
  const flows = campaign.flows.filter((f) => f.starts > 0 || f.ios > 0 || f.android > 0);
  if (campaign.starts === 0) return <p className="home-note">No one has started a flow here yet. The numbers show up as soon as someone does.</p>;
  return (
    <>
      <div className="campaign-scroll">
        <table className="campaign-table results">
          <thead>
            <tr>
              <th scope="col">Flow</th>
              <th scope="col">Started</th>
              <th scope="col">Completed</th>
              <th scope="col">Rate</th>
            </tr>
          </thead>
          <tbody>
            {flows.map((f) => {
              const rate = completionRate(f);
              return (
                <tr key={f.variantId}>
                  <th scope="row">{f.name}</th>
                  <td>{formatCount(f.starts)}</td>
                  <td>{formatCount(f.completions)}</td>
                  <td>{rate === null ? 'None yet' : `${rate}%`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="modal-sub">
        These are all the people in this campaign, in an audience or not, since each flow was first published here. The flows didn’t start together, so this isn’t a fair comparison. For one, add an
        audience with the flows you want to compare.
      </p>
    </>
  );
}

export function AudienceSettings({
  test,
  cards,
  onRename,
  onPause,
  onEnd,
}: {
  test: AbTest;
  cards: FlowCard[];
  onRename: (name: string) => Promise<string | null>;
  onPause: () => void;
  onEnd: () => void;
}) {
  const [name, setName] = useState(test.name);
  const [problem, setProblem] = useState<string | null>(null);
  const dirty = name.trim() !== '' && name.trim() !== test.name;
  return (
    <div className="audience-settings">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (dirty) setProblem(await onRename(name.trim()));
        }}
      >
        <label className="home-field">
          Name
          <input maxLength={100} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button type="submit" className="ghost-btn" disabled={!dirty}>
          Save name
        </button>
      </form>
      {problem && (
        <p className="home-dialog-error" role="alert">
          {problem}
        </p>
      )}
      <dl>
        <dt>Who it’s for</dt>
        <dd>{PLATFORM_LABEL[test.platform]}</dd>
        <dt>Goal</dt>
        <dd>{goalName(test, cards)}</dd>
      </dl>
      <p className="modal-sub">These stay as they are, so its results stay comparable. For other people or another goal, add an audience.</p>
      {!test.endedAt && (
        <div className="campaign-actions">
          {test.campaign && (
            <button type="button" className="ghost-btn" onClick={onPause}>
              {test.paused ? 'Resume' : 'Pause'}
            </button>
          )}
          <button type="button" className="ghost-btn danger" onClick={onEnd}>
            End audience
          </button>
        </div>
      )}
    </div>
  );
}
