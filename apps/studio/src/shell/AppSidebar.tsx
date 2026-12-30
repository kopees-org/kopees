import React, { useEffect, useRef, useState } from 'react';
import type { StudioPage } from '@kopees/mcp';
import { AccountMenu } from '../AccountMenu';
import { useAuth } from '../AuthGate';
import { CHARTS, type ChartId } from '../analytics';
import { IconMoon, IconSun } from '../icons';
import { SETTINGS_SECTIONS, type SettingsSection } from '../settingsSections';
import { PAGE_LABELS, PAGE_SHORTCUTS, hrefOf, isPlainClick, type Route } from './route';
import { formatShortcut } from './shortcuts';
import './sidebar.css';

const COLLAPSED_KEY = 'kopees.sidebar.collapsed';
const DOCS_URL = 'https://github.com/kopees-org/kopees#readme';

const PATHS: Record<Exclude<StudioPage, 'templates' | 'connect' | 'mcp' | 'keys'> | 'search' | 'docs' | 'collapse' | 'menu', string> = {
  overview: 'M4 4h7v8H4ZM13 4h7v5h-7ZM13 11h7v9h-7ZM4 14h7v6H4Z',
  home: 'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM10 17.5h4',
  studio: 'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z',
  tests: 'M4 6h5c5 0 4 12 9 12h2M4 18h5c1.5 0 2.5-1 3.2-2.5M18 6h2M12.8 8.5C13.5 7 14.5 6 16 6h4M17.5 3.5 20 6l-2.5 2.5M17.5 15.5 20 18l-2.5 2.5',
  analytics: 'M4 4v16h16M8 16v-4M12.5 16V8M17 16v-6',
  integrations: 'M9 7V3M15 7V3M6 7h12v4a6 6 0 0 1-12 0ZM12 17v4',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM16.5 16.5 21 21',
  docs: 'M5 4h9l5 5v11H5ZM14 4v5h5M8.5 13h7M8.5 16.5h7',
  collapse: 'M4 5h16v14H4ZM9.5 5v14',
  menu: 'M4 7h16M4 12h16M4 17h16',
};

const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);

interface SubItem {
  label: string;
  route: Route;
}
interface Item extends SubItem {
  icon: keyof typeof PATHS;
  /** Shown under the item while one of its pages is open. */
  children?: SubItem[];
}

const ITEMS: Item[] = [
  { label: PAGE_LABELS.overview, icon: 'overview', route: { page: 'overview' } },
  {
    label: PAGE_LABELS.home,
    icon: 'home',
    route: { page: 'home' },
    children: [
      { label: 'Library', route: { page: 'home' } },
      { label: PAGE_LABELS.templates, route: { page: 'templates' } },
    ],
  },
  { label: PAGE_LABELS.tests, icon: 'tests', route: { page: 'tests' } },
  {
    label: PAGE_LABELS.analytics,
    icon: 'analytics',
    route: { page: 'analytics', chart: 'starts' },
    children: (Object.keys(CHARTS) as ChartId[]).map((chart) => ({ label: CHARTS[chart].label, route: { page: 'analytics', chart } })),
  },
  {
    label: PAGE_LABELS.integrations,
    icon: 'integrations',
    route: { page: 'integrations' },
    children: [
      { label: 'All', route: { page: 'integrations' } },
      ...(['connect', 'mcp', 'keys'] as const).map((page) => ({ label: PAGE_LABELS[page], route: { page } })),
    ],
  },
  {
    label: PAGE_LABELS.settings,
    icon: 'settings',
    route: { page: 'settings', section: 'account' },
    children: (Object.keys(SETTINGS_SECTIONS) as SettingsSection[]).map((section) => ({
      label: SETTINGS_SECTIONS[section],
      route: { page: 'settings', section },
    })),
  },
];

export interface AppSidebarProps {
  route: Route;
  onNavigate: (route: Route) => void;
  /** Pages with something connected right now. */
  live: Partial<Record<StudioPage, boolean>>;
  studioTheme: 'dark' | 'light';
  onToggleTheme: () => void;
  onOpenPalette: () => void;
  /** Icons only, for pages with a panel of their own. */
  compact?: boolean;
}

/** Every page except the editor has it: where you are, and one click to anywhere else. */
export function AppSidebar({ route, onNavigate, live, studioTheme, onToggleTheme, onOpenPalette, compact = false }: AppSidebarProps) {
  const auth = useAuth();
  const paidPlans = auth.mode === 'session' && auth.paidPlans;
  // Where plans are sold, Billing shows the usage too.
  const shown = ({ section }: Route) => section !== (paidPlans ? 'usage' : 'billing');
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  // On narrow windows it's a drawer.
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const here = hrefOf(paidPlans && route.section === 'usage' ? { ...route, section: 'billing' } : route);
  const rail = (collapsed || compact) && !open;

  useEffect(() => setOpen(false), [here]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      menuButton.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const toggle = () => {
    setCollapsed(!collapsed);
    try {
      localStorage.setItem(COLLAPSED_KEY, collapsed ? '0' : '1');
    } catch {
      // Private browsing: it just isn't remembered.
    }
  };
  const link = (item: SubItem, content: React.ReactNode, className: string, current: 'page' | undefined, title?: string) => (
    <a
      href={hrefOf(item.route)}
      className={className}
      aria-current={current}
      aria-label={title}
      title={title}
      onClick={(e) => {
        if (!isPlainClick(e)) return;
        e.preventDefault();
        setOpen(false);
        onNavigate(item.route);
      }}
    >
      {content}
    </a>
  );
  const themeLabel = studioTheme === 'dark' ? 'Light interface' : 'Dark interface';

  return (
    <>
      <div className="side-bar-narrow">
        <button ref={menuButton} type="button" className="side-icon-btn" aria-expanded={open} aria-controls="app-sidebar" aria-label="Menu" onClick={() => setOpen(!open)}>
          <Icon name="menu" />
        </button>
        <span className="brand-mark" aria-hidden="true" />
        <span>Kopees</span>
      </div>
      {open && <div className="side-backdrop" aria-hidden="true" onClick={() => setOpen(false)} />}
      <aside id="app-sidebar" className={`side${rail ? ' rail' : ''}${open ? ' open' : ''}`} aria-label="Studio">
        <div className="side-head">
          <AccountMenu variant="workspace" compact={rail} onNavigate={onNavigate} />
        </div>
        <button type="button" className="side-item side-search" aria-label={rail ? 'Search' : undefined} title={rail ? 'Search' : undefined} onClick={onOpenPalette}>
          <Icon name="search" />
          {!rail && (
            <>
              <span className="side-label">Search</span>
              <kbd>{formatShortcut('mod+k')}</kbd>
            </>
          )}
        </button>
        <nav className="side-nav" aria-label="Main">
          <ul>
            {ITEMS.map((item) => {
              const within = item.route.page === route.page || Boolean(item.children?.some((c) => c.route.page === route.page));
              const showChildren = within && !rail && item.children;
              const shortcut = PAGE_SHORTCUTS[item.route.page];
              const isLive = live[item.route.page];
              return (
                <li key={item.label}>
                  {link(
                    item,
                    <>
                      <Icon name={item.icon} />
                      {!rail && <span className="side-label">{item.label}</span>}
                      {isLive && (
                        <span className="side-live">
                          <span className="live-dot" aria-hidden="true" />
                          <span className={rail ? 'sr-only' : undefined}>Live</span>
                        </span>
                      )}
                      {!rail && shortcut && !isLive && (
                        <kbd className="side-hint" aria-hidden="true">
                          {formatShortcut(shortcut)}
                        </kbd>
                      )}
                    </>,
                    `side-item${within ? ' within' : ''}`,
                    within && !showChildren ? 'page' : undefined,
                    rail ? `${item.label}${isLive ? ', live' : ''}` : undefined,
                  )}
                  {showChildren && (
                    <ul className="side-children">
                      {item.children!.filter((c) => shown(c.route)).map((child) => (
                        <li key={child.label}>{link(child, child.label, 'side-item side-child', hrefOf(child.route) === here ? 'page' : undefined)}</li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="side-foot">
          <a className="side-item" href={DOCS_URL} target="_blank" rel="noreferrer" aria-label={rail ? 'Docs, opens in a new tab' : undefined} title={rail ? 'Docs' : undefined}>
            <Icon name="docs" />
            {!rail && (
              <span className="side-label">
                Docs<span className="sr-only">, opens in a new tab</span>
              </span>
            )}
          </a>
          <button type="button" className="side-item" aria-label={rail ? themeLabel : undefined} title={rail ? themeLabel : undefined} onClick={onToggleTheme}>
            {studioTheme === 'dark' ? <IconSun size={17} /> : <IconMoon size={17} />}
            {!rail && <span className="side-label">{themeLabel}</span>}
          </button>
          {!compact && (
            <button type="button" className="side-item side-collapse" aria-expanded={!rail} aria-label={rail ? 'Expand the sidebar' : undefined} title={rail ? 'Expand the sidebar' : undefined} onClick={toggle}>
              <Icon name="collapse" />
              {!rail && <span className="side-label">Collapse</span>}
            </button>
          )}
          <AccountMenu variant="account" compact={rail} onNavigate={onNavigate} />
        </div>
      </aside>
    </>
  );
}
