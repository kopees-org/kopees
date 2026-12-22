import type { StudioPage } from '@kopees/mcp';
import { toChart, type ChartId } from '../analytics';
import { toSettingsSection, type SettingsSection } from '../settingsSections';

/** Where someone is in Studio, as far as links and the Back button care. */
export interface Route {
  page: StudioPage;
  section?: SettingsSection;
  chart?: ChartId;
  /** The open flow's draft. Part of the address only in the editor. */
  flow?: string | null;
}

export const PAGE_LABELS: Record<StudioPage, string> = {
  home: 'Flows',
  studio: 'Editor',
  tests: 'Campaigns',
  analytics: 'Analytics',
  templates: 'Templates',
  connect: 'Connect app',
  mcp: 'AI & MCP',
  settings: 'Settings',
};

/** These numbers never change (DESIGN.md), so muscle memory survives. */
export const PAGE_SHORTCUTS: Partial<Record<StudioPage, string>> = {
  studio: 'alt+1',
  tests: 'alt+2',
  analytics: 'alt+3',
  connect: 'alt+4',
  settings: 'alt+5',
};

/** Names in the address bar. The ids are older, and MCP tools use them. */
const PAGE_NAMES: Partial<Record<StudioPage, string>> = { home: 'flows', tests: 'campaigns' };

function toPage(value: string | null): StudioPage {
  const page = (Object.keys(PAGE_LABELS) as StudioPage[]).find((id) => id === value || PAGE_NAMES[id] === value);
  return page ?? 'home';
}

export function parseRoute(search: string): Route {
  const params = new URLSearchParams(search);
  const page = toPage(params.get('page'));
  return {
    page,
    ...(page === 'settings' ? { section: toSettingsSection(params.get('section')) } : {}),
    ...(page === 'analytics' ? { chart: toChart(params.get('chart')) } : {}),
    ...(page === 'studio' ? { flow: params.get('flow') } : {}),
  };
}

export function routeParams(route: Route): URLSearchParams {
  const params = new URLSearchParams({ page: PAGE_NAMES[route.page] ?? route.page });
  if (route.page === 'settings' && route.section) params.set('section', route.section);
  if (route.page === 'analytics' && route.chart) params.set('chart', route.chart);
  if (route.page === 'studio' && route.flow) params.set('flow', route.flow);
  return params;
}

export const hrefOf = (route: Route): string => `?${routeParams(route).toString()}`;

/**
 * True when going from one address to another is a step people expect Back to undo. An address
 * without a flow means "the current one", so filling it in isn't a step.
 */
export function isNewStep(from: string, to: Route): boolean {
  const before = parseRoute(from);
  if (before.page === 'studio' && to.page === 'studio' && !before.flow) return false;
  return hrefOf(before) !== hrefOf(to);
}

/** Clicks the browser should handle itself: open in a new tab or window, or download. */
export function isPlainClick(e: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}
