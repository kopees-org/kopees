import React, { useId, useState } from 'react';

const STORAGE_KEY = 'kopees.studio.collapsedSections';

function readCollapsed(): Set<string> {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []);
  } catch {
    return new Set();
  }
}

function writeCollapsed(id: string, collapsed: boolean): void {
  try {
    const set = readCollapsed();
    if (collapsed) set.add(id);
    else set.delete(id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...set]));
  } catch {
    // Not remembered; harmless.
  }
}

export interface FigSectionProps {
  /** Stable id used to remember whether the section is collapsed. */
  id: string;
  title: React.ReactNode;
  /** Header actions (Replay, Reset, +), shown while the section is open. */
  actions?: React.ReactNode;
  /**
   * When true, the section has nothing set yet: it shows only its title and a "+" until the user
   * adds it (DESIGN.md → Studio UX v2 → Shell → Style).
   */
  empty?: boolean;
  /** Accessible name for the "+" button of an empty section, e.g. "Add animation". */
  addLabel?: string;
  children: React.ReactNode;
}

/** A collapsible Inspector section. The open or closed state is remembered per browser. */
export function FigSection({ id, title, actions, empty = false, addLabel, children }: FigSectionProps) {
  const bodyId = useId();
  const [collapsed, setCollapsed] = useState<boolean>(() => readCollapsed().has(id));
  const [added, setAdded] = useState(false);
  const showEmpty = empty && !added;

  if (showEmpty) {
    return (
      <section className="fig-section is-empty">
        <div className="fig-section-head">
          <h2 className="fig-title">
            <span className="fig-title-text">{title}</span>
          </h2>
          <button
            type="button"
            className="fig-add-btn"
            aria-label={addLabel ?? 'Add'}
            title={addLabel ?? 'Add'}
            onClick={() => {
              setAdded(true);
              setCollapsed(false);
            }}
          >
            +
          </button>
        </div>
      </section>
    );
  }

  const toggle = () => {
    setCollapsed((c) => {
      writeCollapsed(id, !c);
      return !c;
    });
  };

  return (
    <section className={`fig-section${collapsed ? ' is-collapsed' : ''}`}>
      <div className="fig-section-head">
        <h2 className="fig-title">
          <button type="button" className="fig-toggle" aria-expanded={!collapsed} aria-controls={bodyId} onClick={toggle}>
            <svg className="fig-caret" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path d="M2.5 4l2.5 2.5L7.5 4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
            <span className="fig-title-text">{title}</span>
          </button>
        </h2>
        {!collapsed && actions}
      </div>
      <div id={bodyId} className="fig-section-body" hidden={collapsed}>
        {children}
      </div>
    </section>
  );
}
