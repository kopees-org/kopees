import React, { Suspense, lazy, useEffect, useState } from 'react';
import { PLAN_LIMIT_EVENT, type PlanLimit } from './apiConfig';
import { LazyBoundary } from './shell/LazyBoundary';

const UpgradeDialog = lazy(() => import('./UpgradeDialog').then((m) => ({ default: m.UpgradeDialog })));

/** Opens the Upgrade dialog when `askToUpgrade` runs, or when the server refused something because of the plan. */
export function UpgradeHost() {
  const [limit, setLimit] = useState<PlanLimit | null>(null);
  useEffect(() => {
    const open = (e: Event) => setLimit((now) => now ?? (e as CustomEvent<PlanLimit>).detail);
    window.addEventListener(PLAN_LIMIT_EVENT, open);
    return () => window.removeEventListener(PLAN_LIMIT_EVENT, open);
  }, []);
  if (!limit) return null;
  return (
    <LazyBoundary label="Plans">
      <Suspense fallback={null}>
        <UpgradeDialog limit={limit} onClose={() => setLimit(null)} />
      </Suspense>
    </LazyBoundary>
  );
}
