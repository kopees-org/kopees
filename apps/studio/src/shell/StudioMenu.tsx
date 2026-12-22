import React, { useEffect, useRef, useState } from 'react';
import { IconCheck } from '../icons';
import { formatShortcut } from './shortcuts';

export type ShellPage = 'home' | 'templates' | 'studio' | 'mcp' | 'connect' | 'settings' | 'tests' | 'analytics';

export const SHELL_PAGE_LABELS: Record<ShellPage, string> = {
  home: 'Home',
  studio: 'Editor',
  tests: 'A/B tests',
  analytics: 'Analytics',
  templates: 'Templates',
  connect: 'Connect app',
  mcp: 'MCP & agents',
  settings: 'Settings',
};

const PAGE_ORDER: ShellPage[] = ['home', 'studio', 'tests', 'analytics', 'connect', 'templates', 'mcp', 'settings'];

/**
 * Mode shortcuts (DESIGN.md → Studio UX v2): Editor ⌥1, A/B tests ⌥2, Analytics ⌥3, Connect ⌥4,
 * Settings ⌥5. The numbers are fixed now so muscle memory survives as the other modes ship.
 */
export const PAGE_SHORTCUTS: Partial<Record<ShellPage, string>> = {
  studio: 'alt+1',
  tests: 'alt+2',
  analytics: 'alt+3',
  connect: 'alt+4',
  settings: 'alt+5',
};

export interface StudioMenuProps {
  page: ShellPage;
  onNavigate: (page: ShellPage) => void;
  /** Pages with a live signal (an SDK install or an MCP client), shown as a green dot. */
  live: Partial<Record<ShellPage, boolean>>;
  studioTheme: 'dark' | 'light';
  onToggleTheme: () => void;
  /** Opens the command palette ("Quick actions"). */
  onOpenPalette?: () => void;
}

/**
 * The Studio menu (top-left): the brand, the current page, and a popover to move between
 * pages. It replaces the row of page tabs so the editor's top bar holds only editor tools.
 */
export function StudioMenu({ page, onNavigate, live, studioTheme, onToggleTheme, onOpenPalette }: StudioMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const anyLive = Object.values(live).some(Boolean);

  useEffect(() => {
    if (!open) return;
    // Move focus into the menu, on the current page.
    popoverRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const items = Array.from(popoverRef.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? []);
      if (items.length === 0) return;
      e.preventDefault();
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      const next = e.key === 'ArrowDown' ? (index + 1) % items.length : (index - 1 + items.length) % items.length;
      items[next]?.focus();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const go = (target: ShellPage) => {
    setOpen(false);
    onNavigate(target);
  };

  return (
    <div className="studio-menu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="studio-menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Kopees menu, current page ${SHELL_PAGE_LABELS[page]}`}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="brand-mark" aria-hidden="true" />
        <span className="studio-menu-page" translate="no">
          {SHELL_PAGE_LABELS[page]}
        </span>
        {anyLive && <span className="live-dot" aria-hidden="true" />}
        <svg className="studio-menu-caret" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M2.5 4l2.5 2.5L7.5 4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </button>

      {open && (
        <div className="studio-menu-popover" role="menu" aria-label="Kopees" ref={popoverRef}>
          <div className="account-group" role="group" aria-label="Pages">
            {PAGE_ORDER.map((target) => (
              <button
                key={target}
                type="button"
                role="menuitemradio"
                aria-checked={target === page}
                className="account-item"
                onClick={() => go(target)}
              >
                <span className="account-check" aria-hidden="true">
                  {target === page && <IconCheck size={12} />}
                </span>
                <span className="account-item-label">{SHELL_PAGE_LABELS[target]}</span>
                <span className="studio-menu-meta">
                  {live[target] && <span className="live-dot" aria-label="Live" />}
                  {PAGE_SHORTCUTS[target] && (
                    <kbd className="studio-menu-kbd">{formatShortcut(PAGE_SHORTCUTS[target]!)}</kbd>
                  )}
                </span>
              </button>
            ))}
          </div>
          {onOpenPalette && (
            <div className="account-group">
              <button
                type="button"
                role="menuitem"
                className="account-item"
                onClick={() => {
                  setOpen(false);
                  onOpenPalette();
                }}
              >
                <span className="account-check" aria-hidden="true" />
                <span className="account-item-label">Quick actions</span>
                <span className="studio-menu-meta">
                  <kbd className="studio-menu-kbd">{formatShortcut('mod+k')}</kbd>
                </span>
              </button>
            </div>
          )}
          <div className="account-group">
            <button
              type="button"
              role="menuitem"
              className="account-item"
              onClick={() => {
                setOpen(false);
                onToggleTheme();
              }}
            >
              <span className="account-check" aria-hidden="true" />
              <span className="account-item-label">
                {studioTheme === 'dark' ? 'Light interface' : 'Dark interface'}
              </span>
              <span aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
