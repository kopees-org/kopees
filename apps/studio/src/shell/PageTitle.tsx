import React, { useEffect, useRef } from 'react';

/** Set when someone goes to another page, so that page's heading takes the focus once it shows. */
let focusNextTitle = false;
export function focusTitleOnArrival(): void {
  focusNextTitle = true;
}

/**
 * A page's heading. It names the browser tab, and after a navigation it takes the focus, so
 * screen readers say where you are and Tab continues from the page.
 */
export function PageTitle({ children, id, className }: { children: string; id?: string; className?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${children} · Kopees`;
    if (!focusNextTitle) return;
    focusNextTitle = false;
    ref.current?.focus({ preventScroll: true });
  }, [children]);
  return (
    <h1 ref={ref} id={id} tabIndex={-1} className={`page-title${className ? ` ${className}` : ''}`}>
      {children}
    </h1>
  );
}
