import React, { useEffect, useState } from 'react';
import { LoadingShapes } from './LoadingShapes';
import { fetchBilling, openBillingPortal, refreshBilling, startCheckout, type BillingInterval, type BillingStatus, type Plan } from './apiConfig';
import { Group, Row } from './SettingsRow';

/** Set while someone is on Stripe's pages, so Studio knows to ask Stripe for the plan when they come back. */
const AT_STRIPE = 'kopees.billing.atStripe';

const count = (n: number | null, unlimited = 'Unlimited') => (n === null ? unlimited : n.toLocaleString('en-US'));
const history = (days: number | null) => (days === null ? 'All' : days === 365 ? '1 year' : `${days} days`);

/** What plans differ in, in the order people compare them. */
export const PLAN_ROWS: ReadonlyArray<[label: string, value: (limits: Plan['limits']) => string]> = [
  ['People who see a flow, a month', (l) => count(l.people)],
  ['Flows live at once', (l) => count(l.liveFlows)],
  ['Campaigns running at once', (l) => count(l.campaigns)],
  ['Who a campaign can be for', (l) => (l.audiences ? 'Any audience' : 'Everyone')],
  ['AI replies a month', (l) => count(l.aiReplies)],
  ['Analytics history', (l) => history(l.historyDays)],
  ['Members', (l) => count(l.members)],
];

const day = (iso: string, timeZone?: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone });

/** The plan in one sentence, and what happens next. */
export function planSummary({ subscription, plans, plan, givenUntil }: Pick<BillingStatus, 'subscription' | 'plans' | 'plan' | 'givenUntil'>): { hint: string; problem: boolean } {
  if (plan === null) return { hint: 'This workspace belongs to the server and has no limits.', problem: false };
  // The server's admin gave it a plan (docs/ADMIN.md). It ends with a day in UTC.
  const given = givenUntil ? `You have ${plans.find((p) => p.id === plan)?.name ?? 'this plan'} for free until ${day(givenUntil, 'UTC')}. Nothing is deleted after that.` : '';
  if (!subscription) return { hint: given || 'Free for as long as you like. No card needed.', problem: false };
  const { interval, status, periodEnd, endsAt } = subscription;
  if (status === 'past_due') return { hint: 'The last payment didn’t go through. Check the card under “Manage plan” to keep this plan.', problem: true };
  if (plan === 'free') return { hint: 'Payments stopped, so the limits of Free apply. Your flows stay live. Pay the open invoice under “Manage plan” to get your plan back.', problem: true };
  if (given && status !== 'active' && status !== 'trialing') return { hint: `${given} Payments for your own plan stopped: pay the open invoice under “Manage plan” to keep it.`, problem: true };
  if (endsAt) return { hint: `Canceled. You keep this plan until ${day(endsAt)}, then the workspace moves to Free. Nothing is deleted.`, problem: false };
  const price = plans.find((p) => p.id === subscription.plan)?.price;
  const cost = price && interval ? `$${price[interval]} a ${interval}, before tax.` : '';
  return { hint: `${cost}${periodEnd ? ` Renews on ${day(periodEnd)}.` : ''} ${given}`.trim(), problem: false };
}

/** What the workspace has used of its plan. Only what the plan limits. */
export function usageRows({ plans, plan, usage }: Pick<BillingStatus, 'plans' | 'plan' | 'usage'>): Array<{ label: string; used: number; limit: number }> {
  const limits = plans.find((p) => p.id === plan)?.limits;
  if (!limits) return [];
  return [
    { label: 'People this month', used: usage.people, limit: limits.people },
    { label: 'AI replies this month', used: usage.aiReplies, limit: limits.aiReplies },
    { label: 'Flows live now', used: usage.liveFlows, limit: limits.liveFlows },
    { label: 'Campaigns people opened in the last 30 days', used: usage.campaigns, limit: limits.campaigns },
  ].flatMap(({ limit, ...row }) => (limit === null ? [] : [{ ...row, limit }]));
}

/** A warning about the people limit, or null while there's room. */
export function peopleNotice({ plans, plan, usage, publishingPaused }: Pick<BillingStatus, 'plans' | 'plan' | 'usage' | 'publishingPaused'>): string | null {
  const limit = plans.find((p) => p.id === plan)?.limits.people;
  if (limit == null || usage.people < limit * 0.8) return null;
  const used = `${usage.people.toLocaleString('en-US')} people opened your flows this month. Your plan is for ${limit.toLocaleString('en-US')}.`;
  if (publishingPaused) return `${used} Last month was over too, so publishing is paused. Your live flows keep working.`;
  if (usage.people > limit) return `${used} Your live flows keep working. If next month goes over too, publishing pauses until you choose a bigger plan.`;
  return used;
}

export function PlanTable({
  billing,
  interval,
  busy,
  onChoose,
}: {
  billing: BillingStatus;
  interval: BillingInterval;
  busy: boolean;
  /** Absent when the viewer can't buy a plan here. */
  onChoose?: (plan: Plan['id']) => void;
}) {
  return (
    <table className="plan-table">
      <caption className="sr-only">What each plan includes</caption>
      <thead>
        <tr>
          <td />
          {billing.plans.map((plan) => (
            <th key={plan.id} scope="col" className={plan.id === billing.plan ? 'is-current' : undefined} aria-current={plan.id === billing.plan ? 'true' : undefined}>
              <span className="plan-name">{plan.name}</span>
              <span className="plan-price">${plan.price[interval]}</span>
              <span className="plan-per">{plan.price[interval] === 0 ? 'forever' : `a ${interval}`}</span>
              {plan.id === billing.plan ? (
                <span className="plan-current">Your plan</span>
              ) : onChoose && plan.id !== 'free' ? (
                <button type="button" className="primary-btn" aria-label={`Choose ${plan.name}`} disabled={busy} onClick={() => onChoose(plan.id)}>
                  Choose
                </button>
              ) : null}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {PLAN_ROWS.map(([label, value]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            {billing.plans.map((plan) => (
              <td key={plan.id} className={plan.id === billing.plan ? 'is-current' : undefined}>
                {value(plan.limits)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function wentToStripe(): boolean {
  try {
    return sessionStorage.getItem(AT_STRIPE) !== null;
  } catch {
    return false;
  }
}

/** Leaves Studio for a page of Stripe's. Returns what went wrong, if it can't. */
export async function goToStripe(page: ReturnType<typeof openBillingPortal>): Promise<string | null> {
  const result = await page;
  if (!result.ok) return result.error;
  try {
    sessionStorage.setItem(AT_STRIPE, '1');
  } catch {
    // Stripe's event still updates the plan.
  }
  window.location.assign(result.url);
  return null;
}

export function IntervalChoice({ value, onChange }: { value: BillingInterval; onChange: (interval: BillingInterval) => void }) {
  return (
    <div className="plan-interval" role="group" aria-label="Pay by">
      {(['month', 'year'] as const).map((choice) => (
        <button key={choice} type="button" className={`seg-btn${value === choice ? ' active' : ''}`} aria-pressed={value === choice} onClick={() => onChange(choice)}>
          {choice === 'month' ? 'Monthly' : 'Yearly, 2 months free'}
        </button>
      ))}
    </div>
  );
}

/** Whom people pay, and in which money. */
export function priceNote({ seller, soldByStripe }: BillingStatus): string {
  const price = 'Prices are in US dollars, for this workspace, before tax.';
  if (soldByStripe) return `${price} ${seller ? `${seller} sells` : 'They’re sold'} through Link, by Stripe, which adds the tax and can charge you in your own currency.`;
  return `${price} ${seller ? `You pay ${seller} through Stripe.` : 'Stripe handles the payment.'}`;
}

export function BillingSettings() {
  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [interval, setChosenInterval] = useState<BillingInterval>('month');
  const [busy, setBusy] = useState(false);
  const [isBack, setIsBack] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const fresh = wentToStripe() ? await refreshBilling() : null;
      const result = fresh?.ok ? fresh : await fetchBilling();
      if (!active) return;
      if (!result.ok) return setProblem(result.error);
      setBilling(result);
      if (!fresh?.ok) return;
      setIsBack(true);
      sessionStorage.removeItem(AT_STRIPE);
    };
    void load();
    // "Back" from Stripe can show this page as it was left, with its buttons off.
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      setBusy(false);
      void load();
    };
    window.addEventListener('pageshow', onShow);
    return () => {
      active = false;
      window.removeEventListener('pageshow', onShow);
    };
  }, []);

  const goTo = async (page: ReturnType<typeof openBillingPortal>) => {
    setBusy(true);
    setProblem(null);
    const error = await goToStripe(page);
    if (!error) return;
    setProblem(error);
    setBusy(false);
  };

  if (!billing) {
    return problem ? (
      <p className="home-dialog-error" role="alert">
        {problem}
      </p>
    ) : (
      <LoadingShapes label="Loading your plan" shape="rows" />
    );
  }

  const { plans, plan, subscription, canManage, hasInvoices, testMode } = billing;
  const name = plans.find((p) => p.id === (subscription?.plan ?? plan))?.name ?? 'No plan';
  const summary = planSummary(billing);
  const notice = peopleNotice(billing);
  const usage = usageRows(billing);
  return (
    <>
      {testMode && <p className="billing-note">Test mode. Only Stripe’s test cards work, and no money moves.</p>}
      <p role="status" className="settings-status">
        {isBack && `This workspace is on ${name}.`}
      </p>
      <section className="plan-card" aria-label="Your plan">
        <div>
          {plan !== null && <span className="plan-current">Your plan</span>}
          <h2>{name}</h2>
          <p className={summary.problem ? 'billing-problem' : undefined}>{summary.hint}</p>
        </div>
        {canManage && (subscription || hasInvoices) && (
          <button type="button" className="ghost-btn" disabled={busy} onClick={() => void goTo(openBillingPortal())}>
            {subscription ? 'Manage plan' : 'Past invoices'}
          </button>
        )}
      </section>
      {problem && (
        <p className="home-dialog-error" role="alert">
          {problem}
        </p>
      )}
      {notice && <p className={`billing-note${billing.publishingPaused ? ' billing-problem' : ''}`}>{notice}</p>}
      {usage.length > 0 && (
        <Group title="Usage">
          {usage.map(({ label, used, limit }) => (
            <Row key={label} label={label}>
              <meter min={0} max={limit} value={used} aria-label={label} />
              <span className="settings-number">
                {used.toLocaleString('en-US')} of {limit.toLocaleString('en-US')}
              </span>
            </Row>
          ))}
        </Group>
      )}
      {plan !== null && (
        <>
          <IntervalChoice value={interval} onChange={setChosenInterval} />
          <PlanTable
            billing={billing}
            interval={interval}
            busy={busy}
            onChoose={canManage && !subscription ? (id) => void goTo(startCheckout(id, interval)) : undefined}
          />
          <p className="billing-small">
            {subscription && canManage && 'To switch plans or cancel, use “Manage plan”. '}
            {!canManage && 'Only an owner can change the plan. '}
            {priceNote(billing)} You can cancel at any time.
          </p>
        </>
      )}
    </>
  );
}
