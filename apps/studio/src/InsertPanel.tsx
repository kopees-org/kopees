import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import type { Block, Theme } from '@kopees/core';
import { PLACEMENT_PRESETS, findInsertItems, INSERT_CATEGORIES, INSERT_ITEMS, type ElementPlacementPreset, type InsertCategory, type InsertItem } from './elementCatalog';
import { ElementIcon } from './ElementIcons';
import { BlockPicture, buildThemeBackground } from './PhonePreview';
import { offsetsOn, shapeBlock } from './shell/shapeTools';
import { VectorIcon } from './VectorIcons';

const IconMenu = lazy(() => import('./IconFields').then((m) => ({ default: m.IconMenu })));

const DRAG_FROM = 5;

/** Where a dragged card would land on the phone. */
interface Drop {
  placement: ElementPlacementPreset;
  /** For the page's flow: the element it goes before, or none for the end. */
  beforeId?: string;
  offsets?: { offsetX: number; offsetY: number };
  /** The line or area to show, in window pixels. */
  mark?: { left: number; top: number; width: number; height: number };
}

function dropAt(x: number, y: number, item: InsertItem): Drop | null {
  const screen = document.querySelector<HTMLElement>('.center-stage .phone-screen');
  const page = screen?.querySelector<HTMLElement>('.phone-body-content');
  if (!screen || !page) return null;
  const inside = (r: DOMRect) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  const all = screen.getBoundingClientRect();
  if (!inside(all)) return null;

  const paper = page.getBoundingClientRect();
  if (item.shape) {
    const scale = paper.width / page.offsetWidth;
    return { placement: 'body_top', offsets: offsetsOn(page, { x: (x - paper.left) / scale, y: (y - paper.top) / scale }, item.shape) };
  }
  for (const slot of ['header', 'footer'] as const) {
    const r = screen.querySelector(`[data-slot="${slot}"]`)?.getBoundingClientRect();
    if (r && inside(r)) return { placement: slot, mark: { left: r.left, top: r.top, width: r.width, height: r.height } };
  }
  const rows = [...page.querySelectorAll<HTMLElement>(':scope > .block-zone')].filter((el) => getComputedStyle(el).position !== 'absolute').map((el) => ({ id: el.dataset.dragId!, r: el.getBoundingClientRect() }));
  const next = rows.findIndex(({ r }) => y < (r.top + r.bottom) / 2);
  const before = rows[next];
  const after = next === -1 ? rows[rows.length - 1] : rows[next - 1];
  const line = before && after ? (after.r.bottom + before.r.top) / 2 : before ? before.r.top - 6 : after ? after.r.bottom + 6 : (paper.top + paper.bottom) / 2;
  return { placement: 'body_flow', beforeId: before?.id, mark: { left: paper.left + 12, top: line - 1, width: paper.width - 24, height: 2 } };
}

/** A small picture of what the card adds, in the flow's own colors. */
const Picture = React.memo(function Picture({ item, theme }: { item: InsertItem; theme: Theme }) {
  const block = useMemo(() => item.create(item.placement ?? 'body_flow'), [item]);
  // Empty space has no look of its own.
  if (item.id === 'spacer') return <ElementIcon kind="spacer" size={48} />;
  return <BlockPicture block={block} theme={theme} />;
});

/**
 * Everything that can be added, by category and with search. A click adds it, and a drag puts it
 * where it's dropped on the phone. It isn't a dialog: the phone stays usable next to it.
 */
export function InsertPanel({
  theme,

  category,
  onCategory,
  placement,
  onPlacement,
  onInsert,
  onClose,
}: {
  theme: Theme;
  category: InsertCategory;
  onCategory: (category: InsertCategory) => void;
  placement: ElementPlacementPreset;
  onPlacement: (placement: ElementPlacementPreset) => void;
  onInsert: (block: Block, placement: ElementPlacementPreset, beforeId?: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  /** The words the icon menu opened with. Undefined while it's closed. */
  const [icons, setIcons] = useState<string>();
  const [drag, setDrag] = useState<{ item: InsertItem; x: number; y: number; drop: Drop | null } | null>(null);
  const press = useRef<{ item: InsertItem; x: number; y: number; id: number; moved: boolean } | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const items = query.trim() ? findInsertItems(query) : INSERT_ITEMS.filter((i) => i.category === category);

  useEffect(() => search.current?.focus(), []);

  const add = (item: InsertItem, drop?: Drop) => {
    const to = drop?.placement ?? item.placement ?? placement;
    const block = item.shape ? shapeBlock(item.shape, drop?.offsets) : item.create(to);
    onInsert(block, to, drop?.beforeId);
  };

  return (
    <section
      className="insert-panel"
      aria-label="Insert"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        if (icons !== undefined) setIcons(undefined);
        else if (query) setQuery('');
        else onClose();
      }}
    >
      <div className="insert-side">
        <label className="left-search">
          <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="7" cy="7" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <input ref={search} type="search" value={query} placeholder="Search…" aria-label="Search elements" autoComplete="off" spellCheck={false} onChange={(e) => { setQuery(e.target.value); setIcons(undefined); }} />
        </label>
        <ul className="insert-cats" aria-label="Categories">
          {INSERT_CATEGORIES.map((c) => (
            <li key={c}>
              <button
                type="button"
                aria-current={!query && c === category ? 'true' : undefined}
                onClick={() => {
                  setQuery('');
                  setIcons(undefined);
                  onCategory(c);
                }}
              >
                <span className={`insert-cat-icon is-${c.toLowerCase()}`} aria-hidden="true">
                  <CategoryIcon category={c} />
                </span>
                {c}
                <svg className="insert-chevron" width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="m6 3.5 4.5 4.5L6 12.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="insert-main">
        <div className="insert-head">
          <h2>{icons !== undefined ? 'Icon libraries' : query.trim() ? 'Results' : category}</h2>
          <button type="button" className="icon-btn" aria-label="Close the insert panel" title="Close (Esc)" onClick={onClose}>
            <VectorIcon name="close" size={14} />
          </button>
        </div>
        {icons !== undefined ? (
          <Suspense fallback={<p className="left-empty">Loading icons…</p>}>
            <IconMenu
              label="Icons"
              startWith={icons}
              librariesOnly
              colorMode="dark"
              onPick={async (choice) => {
                const { withIcon } = await import('./IconFields');
                const block = INSERT_ITEMS.find((i) => i.id === 'icon-star')!.create(placement);
                if (block.type === 'icon') onInsert(withIcon(block, choice), placement);
              }}
            />
          </Suspense>
        ) : (
          <>
        {(category === 'Icons' || query.trim()) && (
          <button type="button" className="insert-libraries" onClick={() => setIcons(query.trim())}>
            {query.trim() ? `Search the icon libraries for “${query.trim()}”` : 'Browse 19,000 more icons'}
          </button>
        )}
        {items.length === 0 && <p className="left-empty">Nothing matches “{query}”.</p>}
        <ul className={`insert-grid${!query && category === 'Icons' ? ' is-small' : ''}`}>
          {items.map((item) => (
            <li key={item.id} className="insert-card">
              {/* Over the picture and not around it: that may have buttons of its own. */}
              <button
                type="button"
                className="insert-hit"
                aria-label={item.label}
                title="Click to add, or drag it onto the phone"
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  press.current = { item, x: e.clientX, y: e.clientY, id: e.pointerId, moved: false };
                }}
                onPointerMove={(e) => {
                  const p = press.current;
                  if (!p || p.id !== e.pointerId) return;
                  if (!p.moved) {
                    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_FROM) return;
                    p.moved = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }
                  setDrag({ item, x: e.clientX, y: e.clientY, drop: dropAt(e.clientX, e.clientY, item) });
                }}
                onPointerUp={(e) => {
                  if (!press.current?.moved) return;
                  const drop = dropAt(e.clientX, e.clientY, item);
                  setDrag(null);
                  if (drop) add(item, drop);
                }}
                onPointerCancel={() => {
                  press.current = null;
                  setDrag(null);
                }}
                onClick={() => {
                  // The click that ends a drag.
                  const dragged = press.current?.moved;
                  press.current = null;
                  if (!dragged) add(item);
                }}
              />
              <div className="insert-picture" style={{ background: buildThemeBackground(theme) }}>
                <Picture item={item} theme={theme} />
              </div>
              <span className="insert-name" aria-hidden="true">
                {item.label}
              </span>
            </li>
          ))}
        </ul>
          </>
        )}
        <label className="insert-where">
          <span>Click adds to</span>
          <select className="device-select" value={placement} onChange={(e) => onPlacement(e.target.value as ElementPlacementPreset)}>
            {PLACEMENT_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {drag?.drop?.mark && <div className={`insert-mark${drag.drop.mark.height > 2 ? ' is-area' : ''}`} style={drag.drop.mark} />}
      {drag && (
        <div className="insert-ghost" aria-hidden="true" style={{ transform: `translate(${drag.x}px, ${drag.y}px) translate(-50%, -50%)` }}>
          <Picture item={drag.item} theme={theme} />
        </div>
      )}
    </section>
  );
}

function CategoryIcon({ category }: { category: InsertCategory }) {
  const path = {
    Shapes: 'M8 2.5 13.5 12.5H2.5Z',
    Text: 'M3 3.5h10M8 3.5v9.5',
    Buttons: 'M4.5 5h7a3 3 0 0 1 0 6h-7a3 3 0 0 1 0-6Z',
    Icons: 'M8 2.5 9.6 6l3.9.4-2.9 2.6.8 3.8L8 10.9l-3.4 1.9.8-3.8L2.5 6.4 6.4 6Z',
    Media: 'M2.5 3.5h11v9h-11ZM3 11l3-3 2.5 2.5L10.5 8.5l2.5 2.5',
    Questions: 'M2.5 4.5h2M7 4.5h6.5M2.5 8h2M7 8h6.5M2.5 11.5h2M7 11.5h6.5',
    Social: 'M8 13S2.5 9.8 2.5 6.1A2.9 2.9 0 0 1 8 4.7a2.9 2.9 0 0 1 5.5 1.4C13.5 9.8 8 13 8 13Z',
    Utility: 'M2.5 5h7M12.5 5h1M2.5 11h1M6.5 11h7M11 3.5v3M5 9.5v3',
  }[category];
  return (
    <svg width="14" height="14" viewBox="0 0 16 16">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
