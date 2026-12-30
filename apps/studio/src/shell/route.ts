import type { StudioPage } from '@kopees/mcp';
import { toChart, type ChartId } from '../analytics';
import { toSettingsSection, type SettingsSection } from '../settingsSections';

/** Where someone is in Studio, as far as links and the Back button care. */
export interface Route {
  page: StudioPage;
  section?: SettingsSection;
  chart?: ChartId;
  /** The open campaign's placement. Without one, the list. */
  campaign?: string;
  /** The open audience: an id, or `EVERYONE_ELSE`. Without one, the first. */
  audience?: string;
  tab?: AudienceTab;
  /** The open flow's draft. Part of the address only in the editor. */
  flow?: string | null;
}

export const AUDIENCE_TABS = { flows: 'Flows', results: 'Results', settings: 'Settings' } as const;
export type AudienceTab = keyof typeof AUDIENCE_TABS;

export const PAGE_LABELS: Record<StudioPage, string> = {
  overview: 'Overview',
  home: 'Flows',
  studio: 'Editor',
  tests: 'Campaigns',
  analytics: 'Analytics',
  templates: 'Templates',
  integrations: 'Integrations',
  connect: 'Connect app',
  mcp: 'AI tools',
  keys: 'API keys',
  settings: 'Settings',
};

/** These numbers never change (DESIGN.md), so muscle memory survives. */
export const PAGE_SHORTCUTS: Partial<Record<StudioPage, string>> = {
  studio: 'alt+1',
  tests: 'alt+2',
  analytics: 'alt+3',
  integrations: 'alt+4',
  settings: 'alt+5',
};

/** Names in the address bar. The ids are older, and MCP tools use them. */
const PAGE_NAMES: Partial<Record<StudioPage, string>> = { home: 'flows', tests: 'campaigns' };

function toPage(value: string | null): StudioPage {
  const page = (Object.keys(PAGE_LABELS) as StudioPage[]).find((id) => id === value || PAGE_NAMES[id] === value);
  return page ?? 'overview';
}

export function parseRoute(search: string): Route {
  const params = new URLSearchParams(search);
  const page = toPage(params.get('page'));
  // API keys were a section of Settings.
  if (page === 'settings' && params.get('section') === 'keys') return { page: 'keys' };
  const campaign = page === 'tests' ? params.get('campaign') : null;
  const audience = params.get('audience');
  const tab = params.get('tab');
  return {
    page,
    ...(campaign ? { campaign, ...(audience ? { audience } : {}), ...(tab && Object.hasOwn(AUDIENCE_TABS, tab) ? { tab: tab as AudienceTab } : {}) } : {}),
    ...(page === 'settings' ? { section: toSettingsSection(params.get('section')) } : {}),
    ...(page === 'analytics' ? { chart: toChart(params.get('chart')) } : {}),
    ...(page === 'studio' ? { flow: params.get('flow') } : {}),
  };
}

export function routeParams(route: Route): URLSearchParams {
  const params = new URLSearchParams({ page: PAGE_NAMES[route.page] ?? route.page });
  if (route.page === 'settings' && route.section) params.set('section', route.section);
  if (route.page === 'analytics' && route.chart) params.set('chart', route.chart);
  if (route.page === 'tests' && route.campaign) {
    params.set('campaign', route.campaign);
    if (route.audience) params.set('audience', route.audience);
    if (route.tab) params.set('tab', route.tab);
  }
  if (route.page === 'studio' && route.flow) params.set('flow', route.flow);
  return params;
}

export const hrefOf = (route: Route): string => `?${routeParams(route).toString()}`;

/**
 * True when going from one address to another is a step people expect Back to undo. An address
 * without a flow means "the current one", so filling it in isn't a step. Neither is another tab.
 */
export function isNewStep(from: string, to: Route): boolean {
  const before = parseRoute(from);
  if (before.page === 'studio' && to.page === 'studio' && !before.flow) return false;
  return hrefOf({ ...before, tab: undefined }) !== hrefOf({ ...to, tab: undefined });
}

/** A step to other content, where the page's title should take the focus. Another audience keeps it on its link. */
export const isNewPlace = (from: Route, to: Route): boolean =>
  isNewStep(hrefOf({ ...from, audience: undefined }), { ...to, audience: undefined });

/** Clicks the browser should handle itself: open in a new tab or window, or download. */
export function isPlainClick(e: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}
