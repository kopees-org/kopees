import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { fetchBilling, fetchMembers, openBillingPortal, startCheckout, type BillingInterval, type BillingStatus, type Plan, type PlanLimit, type WorkspaceMember } from './apiConfig';
import { useAuth } from './AuthGate';
import { IntervalChoice, goToStripe, peopleNotice, planSummary, priceNote } from './BillingSettings';
import { IconCheck } from './icons';
import { hrefOf } from './shell/route';
import './styles/home-page.css';
import './styles/settings-page.css';
import './styles/upgrade-dialog.css';

type Limits = Plan['limits'];

const count = (n: number | null, one: string, many = `${one}s`) => (n === null ? `Unlimited ${many}` : `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`);
const size = (limit: Limits[keyof Limits]): number => (limit === null ? Infinity : Number(limit));

/** What a plan gives, in the order the dialog lists it. */
const GIVES: Record<keyof Limits, (limits: Limits) => string> = {
  aiReplies: (l) => `${count(l.aiReplies, 'AI reply', 'AI replies')} a month`,
  people: (l) => `${count(l.people, 'person', 'people')} a month`,
  liveFlows: (l) => count(l.liveFlows, 'live flow'),
  campaigns: (l) => count(l.campaigns, 'live campaign'),
  audiences: () => 'Different flows for iPhone and Android',
  historyDays: (l) => (l.historyDays === null ? 'All your analytics' : l.historyDays === 365 ? '1 year of analytics' : `${l.historyDays} days of analytics`),
  members: (l) => count(l.members, 'member'),
};

/** The plans that have more of what ran out. Empty when no upgrade would help. */
export function plansWithMore({ plans, plan }: Pick<BillingStatus, 'plans' | 'plan'>, limit: PlanLimit): Plan[] {
  const now = plans.find((p) => p.id === plan)?.limits;
  if (!now) return [];
  // Any paid plan makes room for another free workspace.
  if (limit === 'workspaces') return plan === 'free' ? plans.filter((p) => p.id !== 'free') : [];
  return plans.filter((p) => size(p.limits[limit]) > size(now[limit]));
}

/** What `plan` has more of than `now`, starting with what ran out. */
export function gains(plan: Plan, now: Limits, limit: PlanLimit): string[] {
  const more = (Object.keys(GIVES) as Array<keyof Limits>).filter((key) => size(plan.limits[key]) > size(now[key]));
  const rest = more.filter((key) => key !== limit).map((key) => GIVES[key](plan.limits));
  return [limit === 'workspaces' ? 'Room for another workspace' : GIVES[limit](plan.limits), ...rest];
}

/** What ran out, and what people can do about it. */
export function limitText(billing: BillingStatus, limit: PlanLimit, now = new Date()): { title: string; text: string } {
  const limits = billing.plans.find((p) => p.id === billing.plan)!.limits;
  switch (limit) {
    case 'aiReplies': {
      const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
      return { title: `This workspace has used its ${limits.aiReplies} AI replies for this month`, text: `Upgrade to keep building with the AI agent now. Otherwise, new replies come on ${next}. You can still edit by hand.` };
    }
    case 'people':
      return { title: billing.publishingPaused ? 'Publishing is paused' : 'You’ve reached your plan’s people for this month', text: peopleNotice(billing) ?? '' };
    case 'liveFlows':
      return { title: `Your plan has room for ${count(limits.liveFlows, 'live flow')}`, text: 'Upgrade to have more flows live at once, or stop one first. Drafts are unlimited.' };
    case 'campaigns':
      return { title: `Your plan has room for ${count(limits.campaigns, 'live campaign')}`, text: 'Upgrade to run more campaigns at once. Drafts are unlimited.' };
    case 'audiences':
      return { title: 'Your plan shows everyone the same flows', text: 'Upgrade to show people on iPhone and Android different flows.' };
    case 'historyDays':
      return { title: `Your plan shows the last ${limits.historyDays} days`, text: 'Upgrade to look further back. Older numbers are kept, so they’re there right away.' };
    case 'members':
      return {
        title: limits.members === 1 ? 'Your plan is for one person' : `Your plan is for ${count(limits.members, 'person', 'people')}`,
        text: `Upgrade to build flows with more of your team.${limits.members === 1 ? '' : ' Pending invites count too.'}`,
      };
    case 'workspaces':
      return { title: 'You can have one free workspace', text: 'Choose a paid plan for this workspace, then you can add another.' };
  }
}

interface UpgradeOptionsProps {
  billing: BillingStatus;
  limit: PlanLimit;
  /** Whom to ask, for someone who can't change the plan. Null while loading. */
  owners: WorkspaceMember[] | null;
  interval: BillingInterval;
  onInterval: (interval: BillingInterval) => void;
  busy: boolean;
  onChoose: (plan: Plan['id']) => void;
  onManage: () => void;
}

export function UpgradeOptions({ billing, limit, owners, interval, onInterval, busy, onChoose, onManage }: UpgradeOptionsProps) {
  const { plans, plan, subscription, canManage, testMode } = billing;
  const now = plans.find((p) => p.id === plan)!.limits;
  // Stripe changes a subscription on its own page, and keeps the way it's paid.
  const payBy = subscription?.interval ?? interval;
  const unpaid = subscription !== null && plan === 'free';
  return (
    <>
      {testMode && <p className="billing-note">Test mode. Only Stripe’s test cards work, and no money moves.</p>}
      {unpaid && <p className="billing-note billing-problem">{planSummary(billing).hint}</p>}
      {canManage && !subscription && <IntervalChoice value={interval} onChange={onInterval} />}
      {!unpaid && (
        <ul className="upgrade-plans">
          {plansWithMore(billing, limit).map((option, i) => (
            <li key={option.id}>
              <h3>{option.name}</h3>
              <p className="upgrade-price">
                <strong>${option.price[payBy]}</strong> a {payBy}
              </p>
              <ul>
                {gains(option, now, limit).map((gain) => (
                  <li key={gain}>
                    <IconCheck size={12} />
                    {gain}
                  </li>
                ))}
              </ul>
              {canManage && (
                <button type="button" className={i === 0 ? 'primary-btn' : 'ghost-btn'} disabled={busy} onClick={() => (subscription ? onManage() : onChoose(option.id))}>
                  Upgrade to {option.name}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {unpaid && canManage && (
        <button type="button" className="primary-btn" disabled={busy} onClick={onManage}>
          Manage plan
        </button>
      )}
      {!canManage && (
        <p className="upgrade-ask">
          Only an owner can upgrade this workspace.
          {owners && owners.length > 0 && (
            <>
              {' Ask '}
              {owners.map((o, i) => (
                <React.Fragment key={o.userId}>
                  {i > 0 && ' or '}
                  <a href={`mailto:${o.email}`}>{o.name ?? o.email}</a>
                </React.Fragment>
              ))}
              .
            </>
          )}
        </p>
      )}
      <p className="billing-small">{priceNote(billing)} You can cancel at any time.</p>
    </>
  );
}

/** Says which limit was reached and sells the plans that have more. Shows nothing when none does. */
export function UpgradeDialog({ limit, onClose }: { limit: PlanLimit; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const auth = useAuth();
  const workspaceId = auth.mode === 'session' ? auth.workspaceId : null;
  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [owners, setOwners] = useState<WorkspaceMember[] | null>(null);
  const [interval, setChosenInterval] = useState<BillingInterval>('month');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    let active = true;
    void fetchBilling().then((result) => {
      if (!active) return;
      if (!result.ok) return setProblem(result.error);
      // Someone else's plan doesn't decide how many free workspaces this person can have.
      const helps = result.enabled && plansWithMore(result, limit).length > 0 && (result.canManage || limit !== 'workspaces');
      if (!helps) return close.current();
      setBilling(result);
      if (result.canManage || !workspaceId) return;
      void fetchMembers(workspaceId).then((members) => active && members.ok && setOwners(members.members.filter((m) => m.role === 'owner')));
    });
    // "Back" from Stripe can show this page as it was left, with its buttons off.
    const onShow = (e: PageTransitionEvent) => e.persisted && setBusy(false);
    window.addEventListener('pageshow', onShow);
    return () => {
      active = false;
      window.removeEventListener('pageshow', onShow);
    };
  }, [limit, workspaceId]);

  const ready = billing !== null || problem !== null;
  useEffect(() => {
    if (ready && !ref.current?.open) ref.current?.showModal();
  }, [ready]);

  const leave = useCallback(async (page: ReturnType<typeof openBillingPortal>) => {
    setBusy(true);
    setProblem(null);
    const error = await goToStripe(page);
    if (!error) return;
    setProblem(error);
    setBusy(false);
  }, []);

  if (!ready) return null;
  const { title, text } = billing ? limitText(billing, limit) : { title: 'You’ve reached a limit of your plan', text: 'The plans can’t be shown right now.' };
  return (
    <dialog ref={ref} className="modal-panel home-dialog upgrade-dialog" aria-labelledby={titleId} onClose={onClose}>
      <div className="home-dialog-body">
        <h2 id={titleId}>{title}</h2>
        <p className="modal-sub">{text}</p>
        {billing && (
          <UpgradeOptions
            billing={billing}
            limit={limit}
            owners={owners}
            interval={interval}
            onInterval={setChosenInterval}
            busy={busy}
            onChoose={(plan) => void leave(startCheckout(plan, interval))}
            onManage={() => void leave(openBillingPortal())}
          />
        )}
        {problem && (
          <p className="home-dialog-error" role="alert">
            {problem}
          </p>
        )}
        <div className="home-dialog-actions">
          <a className="ghost-btn" href={hrefOf({ page: 'settings', section: 'billing' })}>
            Compare plans
          </a>
          <button type="button" className="ghost-btn" onClick={() => ref.current?.close()}>
            Not now
          </button>
        </div>
      </div>
    </dialog>
  );
}
