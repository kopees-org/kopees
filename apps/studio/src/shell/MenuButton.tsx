import React, { useId, useRef, useState } from 'react';

export interface MenuItem {
  label: string;
  onSelect: () => void;
}

/**
 * A "⋯" button with a menu (ARIA menu button pattern): arrow keys, Home and End move, Escape
 * closes and gives the focus back. The native popover keeps it above everything, even in a card
 * that clips its content.
 */
export function MenuButton({ label, items }: { label: string; items: MenuItem[] }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const entries = () => [...(menu.current?.querySelectorAll('button') ?? [])];

  const show = () => {
    const el = menu.current;
    const at = button.current?.getBoundingClientRect();
    if (!el || !at) return;
    el.showPopover();
    const { offsetWidth: w, offsetHeight: h } = el;
    el.style.left = `${Math.max(8, Math.min(at.right - w, window.innerWidth - w - 8))}px`;
    el.style.top = `${at.bottom + h + 12 > window.innerHeight ? Math.max(8, at.top - h - 4) : at.bottom + 4}px`;
    entries()[0]?.focus();
  };
  const close = () => {
    menu.current?.hidePopover();
    button.current?.focus();
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className="menu-btn"
        aria-label={label}
        title="More"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        // With `click`, the popover would have closed itself on pointerdown and open again.
        onPointerDown={(e) => open && e.preventDefault()}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown') return;
          e.preventDefault();
          show();
        }}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3.5 8h.01M8 8h.01M12.5 8h.01" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      </button>
      <div
        ref={menu}
        id={id}
        role="menu"
        aria-label={label}
        className="menu-list"
        popover="auto"
        onToggle={(e) => setOpen(e.newState === 'open')}
        onKeyDown={(e) => {
          if (e.key === 'Tab') return menu.current?.hidePopover();
          if (e.key === 'Escape') {
            e.preventDefault();
            return close();
          }
          const all = entries();
          const i = all.indexOf(document.activeElement as HTMLButtonElement);
          const to = { ArrowDown: (i + 1) % all.length, ArrowUp: (i - 1 + all.length) % all.length, Home: 0, End: all.length - 1 }[e.key];
          if (to === undefined) return;
          e.preventDefault();
          all[to]?.focus();
        }}
      >
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              close();
              item.onSelect();
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </>
  );
}
