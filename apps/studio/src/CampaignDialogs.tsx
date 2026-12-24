import React, { useEffect, useId, useRef, useState } from 'react';
import { PLATFORM_LABEL, commonScreens, takenBy, type AbTest, type TestGoal, type TestPlatform } from './abTests';
import { cardFor, isPlacement, placementFor, variantIn, type Campaign } from './campaigns';
import { FlowThumb } from './FlowThumb';
import type { FlowCard } from './homeCards';
import { HomeDialog } from './HomeDialogs';
import { IconPlus } from './icons';
import { evenShares } from './traffic';

type Result = Promise<string | null>;
const ENTRY = '<OnboardingFlow placement="…" />';

/** A change to an audience that waits for a yes, because live apps show it. */
export type Confirmable = { kind: 'end'; test: AbTest; winner?: string } | { kind: 'pause' | 'resume'; test: AbTest } | { kind: 'move'; test: AbTest; ids: string[] };

/** Says what apps will do after the change, before it's made. */
export function ConfirmChange({ pending, audiences, onSubmit, onClose }: { pending: Confirmable; audiences: AbTest[]; onSubmit: () => Result; onClose: () => void }) {
  const { kind, test } = pending;
  const people = test.platform === 'all' ? 'everyone' : `everyone on ${PLATFORM_LABEL[test.platform]}`;
  const winner = kind === 'end' ? test.variants.find((v) => v.id === pending.winner) : undefined;
  const title = winner
    ? `Make “${winner.name}” live?`
    : kind === 'end'
      ? `End “${test.name}”?`
      : kind === 'pause'
        ? `Pause “${test.name}”?`
        : kind === 'resume'
          ? `Resume “${test.name}”?`
          : 'Change the order?';
  return (
    <HomeDialog title={title} submitLabel="Update live apps" busyLabel="Updating…" onSubmit={onSubmit} onClose={onClose}>
      {kind === 'move' ? (
        <>
          <p className="modal-sub">Apps will check the audiences in this order. People get the first one that’s for them, so some may see a different flow.</p>
          <ol className="campaign-confirm">
            {pending.ids.map((id) => {
              const t = audiences.find((x) => x.id === id);
              return (
                <li key={id}>
                  {t?.name} · {t && PLATFORM_LABEL[t.platform]}
                  {t?.paused && ' · Paused'}
                </li>
              );
            })}
            <li>Everyone else</li>
          </ol>
        </>
      ) : (
        <p className="modal-sub">
          {winner
            ? `This audience ends, and “${winner.name}” becomes the flow in “Everyone else” for ${people}. People in another audience keep that audience’s flows.`
            : kind === 'end'
              ? test.campaign
                ? 'It stops for good and keeps its results. Its people get the next audience that’s for them, or “Everyone else”.'
                : 'It stops counting and keeps its results. Apps keep the same split until you change it.'
              : kind === 'pause'
                ? 'Its people get the next audience that’s for them, or “Everyone else”. It keeps its results and its place in the order.'
                : `It takes back its place in the order, and gives ${people} who isn’t in an earlier audience one of its flows.`}
        </p>
      )}
    </HomeDialog>
  );
}

/** Tells people whose phones never reach this audience, because an earlier one gets them. */
export function TakenNote({ earlier, platform, isNew = false }: { earlier: AbTest[]; platform: TestPlatform; isNew?: boolean }) {
  const { some, all } = takenBy(earlier, platform);
  if (some.length === 0) return null;
  const names = some.map((t) => `“${t.name}”`).join(', ');
  const [is, gets] = some.length === 1 ? ['is', 'gets'] : ['are', 'get'];
  return (
    <p className="campaign-note" role="note">
      {all
        ? `${isNew ? 'Nobody will get this audience at first' : 'Nobody gets this audience now'}: ${names} ${is} checked first and ${gets} the same people. ${isNew ? 'You can move this one up afterwards.' : 'Move this one up to change that.'}`
        : `${names} ${is} checked first, so ${[...new Set(some.map((t) => PLATFORM_LABEL[t.platform]))].join(' and ')} people don’t get this audience.`}
    </p>
  );
}

/** Every flow of the library that isn't in the audience yet. */
export function PickFlowDialog({ cards, onPick, onNew, onClose }: { cards: FlowCard[]; onPick: (card: FlowCard) => void; onNew: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [query, setQuery] = useState('');
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  const shown = cards.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <dialog ref={ref} className="modal-panel home-dialog pick-dialog" aria-labelledby={titleId} onClose={onClose}>
      <div className="home-dialog-body">
        <h2 id={titleId}>Add a flow</h2>
        <div className="pick-tools">
          <input type="search" autoFocus aria-label="Search flows" placeholder="Search flows" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="button" className="ghost-btn" onClick={onNew}>
            <IconPlus size={12} /> New flow
          </button>
        </div>
        {shown.length === 0 && <p className="modal-sub">{cards.length === 0 ? 'Every flow is here already. Create a new one to add it.' : `No flows match “${query}”.`}</p>}
        <ul className="pick-list">
          {shown.map((card) => (
            <li key={card.draftId} className="pick-flow">
              <FlowThumb flow={card.flow} scale={0.17} />
              {/* Covers the whole card (CSS). The picture has buttons of its own, so it can't be inside. */}
              <button type="button" onClick={() => onPick(card)}>
                {card.name}
              </button>
              <span>{card.published ? `Published, version ${card.published.version}` : 'Not published yet'}</span>
            </li>
          ))}
        </ul>
        <div className="home-dialog-actions">
          <button type="button" className="ghost-btn" onClick={() => ref.current?.close()}>
            Cancel
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** What adding a flow does to it, when that isn't obvious. */
export function publishNote(card: FlowCard): string {
  if (!card.published) return ` “${card.name}” isn’t published yet, so this publishes it.`;
  return card.unpublishedChanges ? ` People see version ${card.published.version} of “${card.name}”. Its newer changes wait until you publish them.` : '';
}

export function NameDialog({
  title,
  submitLabel,
  name: initial = '',
  hint,
  maxLength = 100,
  onSubmit,
  onClose,
}: {
  title: string;
  submitLabel: string;
  name?: string;
  hint?: string;
  maxLength?: number;
  onSubmit: (name: string) => Result;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial);
  const hintId = useId();
  return (
    <HomeDialog title={title} submitLabel={submitLabel} busyLabel="Saving…" disabled={!name.trim()} onSubmit={() => onSubmit(name.trim())} onClose={onClose}>
      <label className="home-field">
        Name
        <input autoFocus maxLength={maxLength} autoComplete="off" aria-describedby={hint ? hintId : undefined} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      {hint && (
        <p id={hintId} className="modal-sub">
          {hint}
        </p>
      )}
    </HomeDialog>
  );
}

export function NewCampaignDialog({
  campaigns,
  onCreate,
  onOpen,
  onClose,
}: {
  campaigns: Campaign[];
  onCreate: (body: { name: string; placement: string }) => Result;
  onOpen: (placement: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  // Follows the name until someone types one.
  const [typed, setTyped] = useState<string | null>(null);
  const placement = (typed ?? placementFor(name)).trim();
  const taken = campaigns.find((c) => c.placement === placement);
  const hintId = useId();
  return (
    <HomeDialog
      title="Create campaign"
      submitLabel="Create campaign"
      busyLabel="Creating…"
      disabled={!name.trim() || !isPlacement(placement) || Boolean(taken)}
      onSubmit={() => onCreate({ name: name.trim(), placement })}
      onClose={onClose}
    >
      <label className="home-field">
        Name
        <input autoFocus maxLength={100} autoComplete="off" placeholder="Main onboarding" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="home-field">
        Placement
        <input
          maxLength={64}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          translate="no"
          placeholder="main_onboarding"
          aria-describedby={hintId}
          aria-invalid={Boolean(taken) || (placement !== '' && !isPlacement(placement))}
          value={typed ?? placement}
          onChange={(e) => setTyped(e.target.value)}
        />
      </label>
      <div className="home-field" id={hintId} aria-live="polite">
        {taken ? (
          <span className="campaign-taken">
            “{taken.name}” already uses this placement. Add flows or audiences there, or pick another name.{' '}
            <button type="button" className="ghost-btn" onClick={() => onOpen(taken.placement)}>
              Open “{taken.name}”
            </button>
          </span>
        ) : placement && !isPlacement(placement) ? (
          <span>Use letters, numbers, dots, dashes and underscores, and start with a letter or number.</span>
        ) : (
          <span>
            Where your app shows it: <code translate="no">{ENTRY.replace('…', placement || 'main_onboarding')}</code>. It can’t change later.
          </span>
        )}
      </div>
    </HomeDialog>
  );
}

export interface NewAudience {
  name: string;
  platform: TestPlatform;
  goal: TestGoal;
  /** The first is the one the others are compared with. */
  flows: Array<{ card: FlowCard; share: number }>;
}

export function NewAudienceDialog({ campaign, cards, onCreate, onClose }: { campaign: Campaign; cards: FlowCard[]; onCreate: (audience: NewAudience) => Result; onClose: () => void }) {
  // The campaign's flows first, the one most people get now at the top.
  const inCampaign = [...campaign.flows]
    .sort((a, b) => b.ios + b.android - (a.ios + a.android))
    .flatMap((f) => cardFor(cards, campaign.placement, f.variantId) ?? []);
  const options = [...new Set([...inCampaign, ...cards])].filter((c) => !c.archived);
  const [name, setName] = useState('');
  const [platform, setPlatform] = useState<TestPlatform>('ios');
  const [shares, setShares] = useState<Record<string, number>>(() => (options[0] ? { [options[0].draftId]: 100 } : {}));
  const [goal, setGoal] = useState('');
  const hintId = useId();
  const chosen = options.filter((c) => c.draftId in shares);
  const total = Object.values(shares).reduce((a, b) => a + b, 0);
  const screens = commonScreens(chosen);
  const goalScreen = screens.find((s) => s.id === goal);
  const publishes = chosen.filter((c) => !c.published);

  const toggle = (id: string) => {
    const ids = options.map((c) => c.draftId).filter((d) => (d === id ? !(d in shares) : d in shares));
    const even = evenShares(ids.length);
    setShares(Object.fromEntries(ids.map((d, i) => [d, even[i]!])));
  };

  return (
    <HomeDialog
      title="Add an audience"
      submitLabel="Update live apps"
      busyLabel="Starting…"
      disabled={!name.trim() || chosen.length === 0 || total !== 100 || chosen.some((c) => !shares[c.draftId])}
      onSubmit={() =>
        onCreate({
          name: name.trim(),
          platform,
          goal: goalScreen ? { type: 'screen', screenId: goalScreen.id } : { type: 'completed' },
          flows: chosen.map((card) => ({ card, share: shares[card.draftId]! })),
        })
      }
      onClose={onClose}
    >
      <label className="home-field">
        Name
        <input autoFocus maxLength={100} autoComplete="off" placeholder="iPhone, short or long quiz" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="home-field">
        Who it’s for
        <select value={platform} onChange={(e) => setPlatform(e.target.value as TestPlatform)}>
          {(['ios', 'android', 'all'] as const).map((p) => (
            <option key={p} value={p}>
              {p === 'all' ? 'Everyone' : `People on ${PLATFORM_LABEL[p]}`}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="campaign-fieldset">
        <legend>Flows</legend>
        <div className="home-traffic-scroll">
          <table className="home-traffic">
            <tbody>
              {options.map((c) => {
                const on = c.draftId in shares;
                return (
                  <tr key={c.draftId}>
                    <th scope="row">
                      <label className="campaign-check">
                        <input type="checkbox" checked={on} onChange={() => toggle(c.draftId)} />
                        <span>
                          {c.name}
                          {!variantIn(campaign, c) && <small>New to this campaign</small>}
                        </span>
                      </label>
                    </th>
                    <td>
                      {on && (
                        <>
                          <input
                            type="number"
                            min={1}
                            max={100}
                            step={1}
                            aria-label={`${c.name}, percent of people`}
                            value={shares[c.draftId]}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              const share = Math.max(0, Math.min(100, Math.round(e.target.valueAsNumber) || 0));
                              setShares((all) => ({ ...all, [c.draftId]: share }));
                            }}
                          />
                          %
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className={`campaign-total${total === 100 ? '' : ' off'}`} aria-live="polite">
          Total {total}%{total !== 100 && chosen.length > 0 && `, ${total < 100 ? `add ${100 - total}` : `remove ${total - 100}`}`}
        </p>
      </fieldset>
      <label className="home-field">
        Goal
        <select aria-describedby={hintId} value={goalScreen ? goal : ''} onChange={(e) => setGoal(e.target.value)}>
          <option value="">Finish the flow</option>
          {screens.map((s) => (
            <option key={s.id} value={s.id}>
              Reach “{s.name}”
            </option>
          ))}
        </select>
      </label>
      <p id={hintId} className="modal-sub">
        What the results compare. This and who it’s for can’t change later, so the numbers stay fair.
      </p>
      <TakenNote earlier={campaign.audiences} platform={platform} isNew />
      <p className="modal-sub">
        Starts right away for {platform === 'all' ? 'everyone' : `people on ${PLATFORM_LABEL[platform]}`}. Some may see a different flow than before.
        {publishes.length > 0 && ` This also publishes ${publishes.map((c) => `“${c.name}”`).join(', ')}.`}
      </p>
    </HomeDialog>
  );
}
