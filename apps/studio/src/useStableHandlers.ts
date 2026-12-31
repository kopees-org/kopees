import { useLayoutEffect, useRef, useState } from 'react';

type Handlers = Record<string, ((...args: never[]) => unknown) | undefined>;

/**
 * The same handlers on every render, each running the newest version of its function. For big
 * `memo` components: they'd draw again for every new function otherwise. Always pass the same names,
 * and only call them from events, not while rendering.
 */
export function useStableHandlers<T extends Handlers>(handlers: T): T {
  const latest = useRef(handlers);
  useLayoutEffect(() => {
    latest.current = handlers;
  });
  const [stable] = useState(
    () => Object.fromEntries(Object.keys(handlers).map((name) => [name, (...args: never[]) => latest.current[name]?.(...args)])) as T,
  );
  return stable;
}
