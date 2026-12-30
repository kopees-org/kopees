import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../AuthGate';
import { IconMoon, IconSun } from '../icons';
import { focusTitleOnArrival } from '../shell/PageTitle';
import { isPlainClick } from '../shell/route';
import { AiView } from './AiView';
import { HealthView, LogView } from './HealthView';
import { OverviewView } from './OverviewView';
import { PeopleView } from './PeopleView';
import { RevenueView } from './RevenueView';
import { WorkspacesView } from './WorkspacesView';
import { WorkspaceView } from './WorkspaceView';
import { VIEWS, adminHref, parseAdminRoute, type AdminRoute, type View } from './adminData';
import { GoContext } from './parts';
import '../shell/sidebar.css';
import '../styles/home-page.css';
import '../styles/campaigns-page.css';
import '../styles/analytics-page.css';
import '../styles/overview-page.css';
import './admin.css';

const ICONS: Record<View, string> = {
  overview: 'M4 4h7v8H4ZM13 4h7v5h-7ZM13 11h7v9h-7ZM4 14h7v6H4Z',
  workspaces: 'M4 8h16v11H4ZM9 8V5h6v3M4 13h16',
  people: 'M9 4a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM3 20c0-3.5 2.5-5.5 6-5.5s6 2 6 5.5M16 4.5a3.5 3.5 0 0 1 0 6.5M18 15c2 .8 3 2.5 3 5',
  revenue: 'M12 3v18M16.5 7.5c-1-1.3-2.6-2-4.5-2-2.5 0-4.2 1.1-4.2 3 0 4.3 9 2.2 9 6.7 0 2-2 3.3-4.8 3.3-2.2 0-4-.8-5-2.3',
  ai: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2ZM19 16v5M16.5 18.5h5',
  health: 'M3 12h4l3-7 4 14 3-7h4',
  log: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
};

type Theme = 'dark' | 'light';

/** The admin of the whole server (docs/ADMIN.md). The API decides who gets anything; this only shows it. */
export function AdminApp() {
  const auth = useAuth();
  const [route, setRoute] = useState(() => parseAdminRoute(window.location.search));
  const [theme, setTheme] = useState<Theme>(() => (new URLSearchParams(window.location.search).get('ui') === 'light' ? 'light' : 'dark'));
  const [open, setOpen] = useState(false);

  const go = useCallback((to: AdminRoute) => {
    focusTitleOnArrival();
    window.history.pushState(null, '', adminHref(to) + (document.documentElement.dataset.studioTheme === 'light' ? '&ui=light' : ''));
    setRoute(to);
    setOpen(false);
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(parseAdminRoute(window.location.search));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.studioTheme = theme;
    document.documentElement.style.colorScheme = theme;
  }, [theme]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    const url = new URL(window.location.href);
    if (next === 'light') url.searchParams.set('ui', 'light');
    else url.searchParams.delete('ui');
    window.history.replaceState(null, '', url);
    setTheme(next);
  };

  return (
    <GoContext.Provider value={go}>
      <div className="studio-root with-sidebar admin" data-studio-theme={theme}>
        <a href="#studio-main" className="skip-link">
          Skip to content
        </a>
        <div className="side-bar-narrow">
          <button type="button" className="side-icon-btn" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(true)}>
            <Icon path="M4 7h16M4 12h16M4 17h16" />
          </button>
          {VIEWS[route.view]}
        </div>
        {open && <div className="side-backdrop" onClick={() => setOpen(false)} />}
        <aside className={`side${open ? ' open' : ''}`}>
          <div className="admin-brand">
            <span className="brand-mark" aria-hidden="true" />
            Kopees admin
          </div>
          <nav className="side-nav" aria-label="Admin">
            <ul>
              {(Object.keys(VIEWS) as View[]).map((view) => (
                <li key={view}>
                  <a
                    href={adminHref({ view })}
                    className="side-item"
                    aria-current={route.view === view ? 'page' : undefined}
                    onClick={(e) => {
                      if (!isPlainClick(e)) return;
                      e.preventDefault();
                      go({ view });
                    }}
                  >
                    <Icon path={ICONS[view]} />
                    <span className="side-label">{VIEWS[view]}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="side-foot">
            <button type="button" className="side-item" onClick={toggleTheme}>
              {theme === 'dark' ? <IconSun size={17} /> : <IconMoon size={17} />}
              <span className="side-label">{theme === 'dark' ? 'Light interface' : 'Dark interface'}</span>
            </button>
            <a href="/?page=overview" className="side-item">
              <Icon path="M10 6 4 12l6 6M4 12h16" />
              <span className="side-label">Back to Studio</span>
            </a>
            {auth.mode === 'session' && <p className="admin-who">{auth.user.email}</p>}
          </div>
        </aside>
        <div className="page-frame">
          <main id="studio-main" className="home-page">
            {/* A new page starts fresh, so nothing of the last one stays. */}
            <section className="home-main overview" key={adminHref(route)}>
              <Page route={route} />
            </section>
          </main>
        </div>
      </div>
    </GoContext.Provider>
  );
}

function Page({ route }: { route: AdminRoute }) {
  if (route.id) return <WorkspaceView id={route.id} />;
  switch (route.view) {
    case 'overview':
      return <OverviewView />;
    case 'workspaces':
      return <WorkspacesView />;
    case 'people':
      return <PeopleView />;
    case 'revenue':
      return <RevenueView />;
    case 'ai':
      return <AiView />;
    case 'health':
      return <HealthView />;
    case 'log':
      return <LogView />;
  }
}

const Icon = ({ path }: { path: string }) => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={path} />
  </svg>
);
