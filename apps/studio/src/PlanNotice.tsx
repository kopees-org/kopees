import { useEffect, useState } from 'react';
import { askToUpgrade, fetchBilling, type BillingStatus } from './apiConfig';
import { useAuth } from './AuthGate';
import { peopleNotice } from './BillingSettings';
import { hrefOf } from './shell/route';

/** Once a month in each browser, when the plan's people are used up and this person can buy a bigger one. */
export function offerMorePeople({ plans, plan, usage, canManage }: BillingStatus, workspaceId: string, month = new Date().toISOString().slice(0, 7)): boolean {
  const limit = plans.find((p) => p.id === plan)?.limits.people;
  if (!canManage || limit == null || usage.people < limit) return false;
  const key = `kopees.people-offer.${workspaceId}`;
  try {
    if (localStorage.getItem(key) === month) return false;
    localStorage.setItem(key, month);
  } catch {
    // Without storage it would open on every visit. The notice on the page is enough then.
    return false;
  }
  return true;
}

/** On Overview, when the plan's people are nearly used up. Nothing where no plans are sold. */
export function PlanNotice() {
  const auth = useAuth();
  const paidPlans = auth.mode === 'session' && auth.paidPlans;
  const workspaceId = auth.mode === 'session' ? auth.workspaceId : null;
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!paidPlans || !workspaceId) return;
    let active = true;
    void fetchBilling().then((result) => {
      if (!active || !result.ok) return;
      setNotice(peopleNotice(result));
      if (offerMorePeople(result, workspaceId)) askToUpgrade('people');
    });
    return () => {
      active = false;
    };
  }, [paidPlans, workspaceId]);

  if (!notice) return null;
  return (
    <div className="home-note" role="status">
      <p>{notice}</p>
      <a className="ghost-btn" href={hrefOf({ page: 'settings', section: 'billing' })}>
        See plans
      </a>
    </div>
  );
}
