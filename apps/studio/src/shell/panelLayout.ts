/**
 * Side panel widths and the left panel's tab, remembered per browser (DESIGN.md → Studio UX v2 → Shell).
 * Pure helpers plus guarded localStorage access, so storage failures never break the editor.
 */

export type PanelSide = 'left' | 'right';
export type LeftTab = 'screens' | 'layers' | 'assets';

export const PANEL_LIMITS: Record<PanelSide, { min: number; max: number; initial: number }> = {
  left: { min: 200, max: 420, initial: 248 },
  right: { min: 260, max: 460, initial: 288 },
};

const WIDTH_KEY: Record<PanelSide, string> = {
  left: 'kopees.studio.leftPanelWidth',
  right: 'kopees.studio.rightPanelWidth',
};
const TAB_KEY = 'kopees.studio.leftTab';
const GRID_KEY = 'kopees.studio.grid';
const OUTPUT_KEY = 'kopees.studio.output';
const LEFT_TABS: LeftTab[] = ['screens', 'layers', 'assets'];

export function clampPanelWidth(side: PanelSide, width: number): number {
  const { min, max, initial } = PANEL_LIMITS[side];
  if (!Number.isFinite(width)) return initial;
  return Math.round(Math.min(max, Math.max(min, width)));
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadPanelWidth(side: PanelSide): number {
  const raw = storage()?.getItem(WIDTH_KEY[side]);
  return raw == null ? PANEL_LIMITS[side].initial : clampPanelWidth(side, Number(raw));
}

export function savePanelWidth(side: PanelSide, width: number): void {
  try {
    storage()?.setItem(WIDTH_KEY[side], String(clampPanelWidth(side, width)));
  } catch {
    // Private mode or a full quota: the width just isn't remembered.
  }
}

export function loadLeftTab(): LeftTab {
  const raw = storage()?.getItem(TAB_KEY);
  return LEFT_TABS.includes(raw as LeftTab) ? (raw as LeftTab) : 'screens';
}

export function saveLeftTab(tab: LeftTab): void {
  try {
    storage()?.setItem(TAB_KEY, tab);
  } catch {
    // Not remembered; harmless.
  }
}

/** The grid shown while an element moves. On until someone turns it off. */
export function loadShowGrid(): boolean {
  return storage()?.getItem(GRID_KEY) !== 'off';
}

export function saveShowGrid(show: boolean): void {
  try {
    storage()?.setItem(GRID_KEY, show ? 'on' : 'off');
  } catch {
    // Not remembered; harmless.
  }
}

/** The Output panel stays open or closed between visits. */
export function loadOutputOpen(): boolean {
  return storage()?.getItem(OUTPUT_KEY) === 'open';
}

export function saveOutputOpen(open: boolean): void {
  try {
    storage()?.setItem(OUTPUT_KEY, open ? 'open' : 'closed');
  } catch {
    // Not remembered; harmless.
  }
}

/** Case-insensitive match of every word in the query, so "goal quiz" finds "Primary Goal Quiz". */
export function matchesQuery(text: string, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = text.toLowerCase();
  return words.every((w) => haystack.includes(w));
}
