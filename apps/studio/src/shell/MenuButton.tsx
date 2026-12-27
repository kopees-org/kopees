import React, { useEffect, useId, useRef, useState } from 'react';

export interface MenuItem {
  label: string;
  onSelect: () => void;
  icon?: React.ReactNode;
  /** Shown at the end of the row, already formatted. */
  shortcut?: string;
  disabled?: boolean;
  /** A line above it. */
  separated?: boolean;
}

/** Puts an open menu near a point, inside the window. */
function place(el: HTMLElement, at: { left: number; top: number; above?: number }) {
  const { offsetWidth: w, offsetHeight: h } = el;
  el.style.left = `${Math.max(8, Math.min(at.left, window.innerWidth - w - 8))}px`;
  const over = at.top + h + 8 > window.innerHeight;
  el.style.top = `${Math.max(8, over ? (at.above ?? window.innerHeight - 8) - h : at.top)}px`;
}

const entriesOf = (menu: HTMLElement | null) => [...(menu?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];

/** The rows of a menu, with its keys: arrows, Home and End move, Escape and Tab close. */
function MenuRows({ items, onClose }: { items: MenuItem[]; onClose: () => void }) {
  return items.map((item) => (
    <button
      key={item.label}
      type="button"
      role="menuitem"
      tabIndex={-1}
      disabled={item.disabled}
      className={item.separated ? 'is-separated' : undefined}
      onClick={() => {
        onClose();
        item.onSelect();
      }}
    >
      {item.icon && <span className="menu-icon" aria-hidden="true">{item.icon}</span>}
      <span>{item.label}</span>
      {item.shortcut && <kbd>{item.shortcut}</kbd>}
    </button>
  ));
}

function onMenuKey(e: React.KeyboardEvent, menu: HTMLElement | null, close: () => void) {
  if (e.key === 'Tab') return menu?.hidePopover();
  // The editor's own shortcuts wait until the menu is closed.
  e.stopPropagation();
  if (e.key === 'Escape') {
    e.preventDefault();
    return close();
  }
  const all = entriesOf(menu);
  const i = all.indexOf(document.activeElement as HTMLButtonElement);
  const to = { ArrowDown: (i + 1) % all.length, ArrowUp: (i - 1 + all.length) % all.length, Home: 0, End: all.length - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  all[to]?.focus();
}

/**
 * A button with a menu (ARIA menu button pattern), "⋯" when it has no children: arrow keys, Home
 * and End move, Escape closes and gives the focus back. The native popover keeps it above
 * everything, even in a card that clips its content.
 */
export function MenuButton({ label, items, className = 'menu-btn', children }: { label: string; items: MenuItem[]; className?: string; children?: React.ReactNode }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const show = () => {
    const el = menu.current;
    const at = button.current?.getBoundingClientRect();
    if (!el || !at) return;
    el.showPopover();
    place(el, { left: at.right - el.offsetWidth, top: at.bottom + 4, above: at.top - 4 });
    entriesOf(el)[0]?.focus();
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
        className={className}
        aria-label={label}
        title={children ? label : 'More'}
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
        {children ?? (
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3.5 8h.01M8 8h.01M12.5 8h.01" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        )}
      </button>
      <div
        ref={menu}
        id={id}
        role="menu"
        aria-label={label}
        className="menu-list"
        popover="auto"
        onToggle={(e) => setOpen(e.newState === 'open')}
        onKeyDown={(e) => onMenuKey(e, menu.current, close)}
      >
        <MenuRows items={items} onClose={close} />
      </div>
    </>
  );
}

/** The menu of a right click, open at that point until something is chosen. */
export function ContextMenu({ label, items, at, onClose }: { label: string; items: MenuItem[]; at: { x: number; y: number }; onClose: () => void }) {
  const menu = useRef<HTMLDivElement>(null);
  const before = useRef<Element | null>(null);
  useEffect(() => {
    const el = menu.current;
    if (!el) return;
    before.current ??= document.activeElement;
    if (!el.matches(':popover-open')) el.showPopover();
    place(el, { left: at.x, top: at.y });
    entriesOf(el)[0]?.focus();
  }, [at]);
  const close = () => {
    menu.current?.hidePopover();
    (before.current as HTMLElement | null)?.focus?.();
  };
  return (
    <div
      ref={menu}
      role="menu"
      aria-label={label}
      className="menu-list"
      popover="auto"
      onToggle={(e) => e.newState === 'closed' && onClose()}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => onMenuKey(e, menu.current, close)}
    >
      <MenuRows items={items} onClose={close} />
    </div>
  );
}
