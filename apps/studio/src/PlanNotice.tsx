import { useEffect, useState } from 'react';
import { fetchBilling } from './apiConfig';
import { useAuth } from './AuthGate';
import { peopleNotice } from './BillingSettings';
import { hrefOf } from './shell/route';

/** On Overview, when the plan's people are nearly used up. Nothing where no plans are sold. */
export function PlanNotice() {
  const auth = useAuth();
  const paidPlans = auth.mode === 'session' && auth.paidPlans;
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!paidPlans) return;
    let active = true;
    void fetchBilling().then((result) => active && result.ok && setNotice(peopleNotice(result)));
    return () => {
      active = false;
    };
  }, [paidPlans]);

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
