import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { builtInLike, type Block, type ColorMode, type VectorIconName } from '@kopees/core';
import type { IconLibraryId, IconRef } from '@kopees/core/icons';
import { PUBLIC_API_URL } from './apiConfig';
import { IconShape } from './IconShape';
import { IconChevronDown } from './icons';
import { useAnchoredPopover } from './shell/ColorPicker';
import { VECTOR_ICON_CATALOG, VectorIcon } from './VectorIcons';

/** Fields for choosing an icon. This file loads when one of them shows, and the list of 19,000 names when a menu opens. */

type IconList = typeof import('@kopees/core/icons');
let list: IconList | undefined;
let failed = false;
let loading = false;
const waiting = new Set<() => void>();
const tell = () => waiting.forEach((one) => one());

function loadList() {
  if (list || loading) return;
  loading = true;
  failed = false;
  import('@kopees/core/icons')
    .then((found) => void (list = found), () => void (failed = true))
    .finally(() => {
      loading = false;
      tell();
    });
}
const subscribe = (one: () => void) => {
  waiting.add(one);
  return () => void waiting.delete(one);
};
function useIconList(): IconList | undefined {
  useEffect(loadList, []);
  useSyncExternalStore(subscribe, () => failed);
  return useSyncExternalStore(subscribe, () => list);
}

// ---------------------------------------------------------------------------
// Drawings in the menu come straight from the libraries, and not through the API
// ---------------------------------------------------------------------------

const drawings = new Map<string, Promise<string | undefined>>();
function drawingOf(icons: IconList, ref: IconRef): Promise<string | undefined> {
  const url = icons.iconSourceUrl(ref);
  let drawing = drawings.get(url);
  if (!drawing) {
    drawing = fetch(url)
      .then(async (res) => (res.ok ? icons.iconSvg(ref.library, await res.text(), '#000000') : undefined))
      .then((svg) => svg && `url("data:image/svg+xml,${encodeURIComponent(svg)}") center / contain no-repeat`)
      .catch(() => {
        // Offline, for example. The next time it's in view, it tries again.
        drawings.delete(url);
        return undefined;
      });
    if (drawings.size > 3000) drawings.clear();
    drawings.set(url, drawing);
  }
  return drawing;
}

const Drawing = React.memo(function Drawing({ icons, library, style, name }: { icons: IconList } & IconRef) {
  const [mask, setMask] = useState<string>();
  useEffect(() => {
    let stopped = false;
    // Icons that only fly by while someone scrolls aren't loaded.
    const wait = setTimeout(() => void drawingOf(icons, { library, style, name }).then((found) => !stopped && setMask(found)), 90);
    return () => {
      stopped = true;
      clearTimeout(wait);
    };
  }, [icons, library, style, name]);
  return <span className="icon-drawing" style={mask ? { WebkitMask: mask, mask, background: 'currentColor' } : undefined} />;
});

// ---------------------------------------------------------------------------
// The menu
// ---------------------------------------------------------------------------

export type IconChoice = { kind: 'listed'; ref: IconRef; url: string; color: (hex: string) => string } | { kind: 'basic'; name: VectorIconName } | { kind: 'none' };

const BASIC = 'basic';
const COLUMNS = 7;
const CELL = 38;
const PLACE_KEY = 'kopees.iconPlace';

/** The library and style someone used last, so the next icon matches. */
function lastPlace(): { tab: string; styles: Record<string, string> } {
  try {
    const { tab, styles } = JSON.parse(localStorage.getItem(PLACE_KEY) ?? '') as { tab?: unknown; styles?: unknown };
    if (typeof tab === 'string' && styles && typeof styles === 'object') return { tab, styles: styles as Record<string, string> };
  } catch {
    // Nothing kept, or no storage.
  }
  return { tab: 'phosphor', styles: {} };
}

export interface IconMenuProps {
  label: string;
  /** The address of the icon now, if it's from a library. */
  value?: string;
  /** The built-in icon now. */
  basic?: VectorIconName;
  /** Leave out the built-in icons, which can't be pictures. */
  librariesOnly?: boolean;
  /** Offers to have no icon. */
  canClear?: boolean;
  startWith?: string;
  colorMode: ColorMode;
  onPick: (choice: IconChoice) => void;
}

export function IconMenu({ label, value, basic, librariesOnly = false, canClear = false, startWith = '', colorMode, onPick }: IconMenuProps) {
  const icons = useIconList();
  const [place, setPlace] = useState(() => {
    const last = lastPlace();
    const now = readAddress(value);
    if (now) return { tab: now.library, styles: { ...last.styles, [now.library]: now.style } };
    return librariesOnly && last.tab === BASIC ? { ...last, tab: 'phosphor' } : last;
  });
  const [search, setSearch] = useState(startWith);
  const [at, setAt] = useState(-1);
  const [top, setTop] = useState(0);
  const [room, setRoom] = useState(266);
  const gridRef = useRef<HTMLDivElement>(null);
  const id = useId();

  const library = icons?.iconLibrary(place.tab);
  const onBasic = place.tab === BASIC && !librariesOnly;
  const style = library?.styles.find((s) => s.id === place.styles[library.id])?.id ?? library?.styles[0]!.id ?? '';
  const names = useMemo<string[]>(() => {
    if (onBasic) {
      const words = search.trim().toLowerCase();
      return VECTOR_ICON_CATALOG.filter((i) => `${i.label} ${i.name.replace(/_/g, ' ')}`.toLowerCase().includes(words)).map((i) => i.name);
    }
    return icons && library ? icons.findIcons({ library: library.id, style, query: search }) : [];
  }, [icons, library, style, search, onBasic]);

  const chosen = readAddress(value);
  const now = onBasic ? (value ? -1 : names.indexOf(basic ?? '')) : chosen && chosen.library === library?.id && chosen.style === style ? names.indexOf(chosen.name) : -1;

  useLayoutEffect(() => {
    const start = search ? (names.length > 0 ? 0 : -1) : now;
    const scrollTo = Math.max(0, Math.floor(start / COLUMNS) * CELL - room / 2);
    setAt(start);
    setTop(scrollTo);
    if (gridRef.current) gridRef.current.scrollTop = scrollTo;
    // Only when the icons themselves are others.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [names]);

  useLayoutEffect(() => {
    const view = gridRef.current;
    if (!view) return;
    const watch = new ResizeObserver(() => setRoom(view.clientHeight));
    watch.observe(view);
    return () => watch.disconnect();
  }, []);

  const go = (next: typeof place) => {
    setPlace(next);
    try {
      localStorage.setItem(PLACE_KEY, JSON.stringify(next));
    } catch {
      // No storage: the menu opens at the first library next time.
    }
  };
  const pick = (name: string | undefined) => {
    if (name === undefined) return;
    if (onBasic) return onPick({ kind: 'basic', name: name as VectorIconName });
    if (!icons || !library) return;
    const ref = { library: library.id, style, name };
    onPick({ kind: 'listed', ref, url: PUBLIC_API_URL + icons.iconPath(ref), color: (hex) => PUBLIC_API_URL + icons.iconPath(ref, hex) });
  };
  const move = (by: number) => {
    const next = at < 0 ? 0 : at + by;
    if (next < 0 || next >= names.length) return;
    setAt(next);
    const view = gridRef.current;
    if (!view) return;
    const y = Math.floor(next / COLUMNS) * CELL;
    if (y < view.scrollTop) view.scrollTop = y;
    else if (y + CELL > view.scrollTop + room) view.scrollTop = y + CELL - room;
  };
  const titleOf = (name: string) => (onBasic ? (VECTOR_ICON_CATALOG.find((i) => i.name === name)?.label ?? name) : titled(name));

  const first = Math.max(0, Math.floor(top / CELL) - 2) * COLUMNS;
  const inView = names.slice(first, first + (Math.ceil(room / CELL) + 5) * COLUMNS);
  return (
    <div className="icon-menu">
      <input
        className="font-search"
        type="search"
        role="combobox"
        aria-label="Search icons"
        aria-expanded="true"
        aria-controls={`${id}-grid`}
        aria-activedescendant={at >= 0 ? `${id}-${at}` : undefined}
        autoComplete="off"
        spellCheck={false}
        autoFocus
        placeholder="Search, such as “heart” or “workout”…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        onKeyDown={(e) => {
          const { selectionStart, value: text } = e.currentTarget;
          // Left and right move in the text first, and between icons once the cursor is at its end.
          const sideways = selectionStart === text.length;
          const by = e.key === 'ArrowDown' ? COLUMNS : e.key === 'ArrowUp' ? -COLUMNS : sideways && e.key === 'ArrowRight' ? 1 : sideways && e.key === 'ArrowLeft' && at > 0 ? -1 : 0;
          if (by) {
            e.preventDefault();
            move(by);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            pick(names[at]);
          }
        }}
      />
      <div className="icon-libraries" role="group" aria-label="Library">
        {[...(icons?.ICON_LIBRARIES ?? []).map((l) => [l.id, l.name] as const), ...(librariesOnly ? [] : [[BASIC, 'Basic'] as const])].map(([key, name]) => (
          <button key={key} type="button" aria-pressed={onBasic ? key === BASIC : key === library?.id} onClick={() => go({ ...place, tab: key })}>{name}</button>
        ))}
      </div>
      {library && !onBasic && library.styles.length > 1 && (
        <div className="icon-styles" role="group" aria-label="Style">
          {library.styles.map((s) => (
            <button key={s.id} type="button" aria-pressed={s.id === style} aria-label={s.name} title={s.name} onClick={() => go({ ...place, styles: { ...place.styles, [library.id]: s.id } })}>
              <Drawing icons={icons!} library={library.id} style={s.id} name={library.id === 'material' ? 'favorite' : 'heart'} />
              <span>{s.name.replace(', filled', ' fill')}</span>
            </button>
          ))}
        </div>
      )}
      <div ref={gridRef} id={`${id}-grid`} className="icon-grid" role="listbox" aria-label={label} onScroll={(e) => setTop(e.currentTarget.scrollTop)}>
        <div role="presentation" style={{ position: 'relative', height: Math.ceil(names.length / COLUMNS) * CELL }}>
          {inView.map((name, i) => {
            const index = first + i;
            return (
              <div
                key={name}
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === now}
                aria-label={titleOf(name)}
                title={titleOf(name)}
                className={`icon-cell ${index === at ? 'is-at' : ''}`}
                style={{ top: Math.floor(index / COLUMNS) * CELL, left: `${((index % COLUMNS) * 100) / COLUMNS}%`, width: `${100 / COLUMNS}%`, height: CELL }}
                onPointerMove={() => at !== index && setAt(index)}
                onClick={() => pick(name)}
              >
                {onBasic ? <VectorIcon name={name as VectorIconName} size={19} colorMode={colorMode} /> : <Drawing icons={icons!} library={library!.id} style={style} name={name} />}
              </div>
            );
          })}
        </div>
        {names.length === 0 && (
          <p className="font-none">
            {icons || onBasic ? 'No icon fits. Try another word or library.' : failed ? 'The icons couldn’t be loaded. Check your connection.' : 'Loading icons…'}
          </p>
        )}
      </div>
      <div className="icon-foot">
        <span className="icon-foot-name">{at >= 0 && names[at] !== undefined ? titleOf(names[at]!) : `${names.length.toLocaleString('en')} icons`}</span>
        {canClear && <button type="button" className="ghost-sm-btn" onClick={() => onPick({ kind: 'none' })}>No icon</button>}
        {library && !onBasic && (
          <a href={library.url} target="_blank" rel="noreferrer">{library.name}, {library.license}</a>
        )}
      </div>
    </div>
  );
}

const titled = (name: string) => name.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** What an icon's address says, without the list. */
function readAddress(url: string | undefined): (IconRef & { color?: string }) | undefined {
  const [, library, style, name, color] = /\/v1\/icons\/([a-z]+)@[0-9.]+\/([a-z-]+)\/([a-z0-9_-]+)\/(shape|[0-9A-F]{6})\.png$/.exec(url ?? '') ?? [];
  return library && style && name ? { library: library as IconLibraryId, style, name, ...(color !== 'shape' && { color: `#${color}` }) } : undefined;
}

const LIBRARY_NAMES: Record<string, string> = { phosphor: 'Phosphor', material: 'Material', hugeicons: 'Hugeicons', tabler: 'Tabler', lucide: 'Lucide' };

/** A button that shows the icon and opens the menu under it. */
export function IconField({ id, name, picture, onPick, ...menu }: Omit<IconMenuProps, 'startWith'> & { id?: string; name: string; picture: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { triggerRef, popoverRef, pos } = useAnchoredPopover(open, close, { width: 348, height: 440 });
  return (
    <>
      <button id={id} ref={triggerRef} type="button" className={`font-trigger icon-trigger ${open ? 'is-open' : ''}`} aria-haspopup="dialog" aria-expanded={open} aria-label={`${menu.label}, ${name}`} onClick={() => setOpen(!open)}>
        {picture}
        <span className="font-trigger-name">{name}</span>
        {menu.value && readAddress(menu.value) && <span className="font-trigger-note">{LIBRARY_NAMES[readAddress(menu.value)!.library]}</span>}
        <IconChevronDown size={12} />
      </button>
      {open &&
        createPortal(
          <div ref={popoverRef} className="cp-portal" style={{ top: pos.top, left: pos.left }}>
            <div className="cp-popover icon-popover" role="dialog" aria-label={menu.label}>
              <IconMenu
                {...menu}
                onPick={(choice) => {
                  onPick(choice);
                  close();
                  triggerRef.current?.focus();
                }}
              />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

/** An icon element with an icon from the menu. Apps from before `iconUrl` show the built-in one most like it. */
export function withIcon<T extends Extract<Block, { type: 'icon' | 'button' }>>(block: T, choice: IconChoice): T {
  const { iconUrl: _url, icon: _icon, ...rest } = block;
  if (choice.kind === 'basic') return { ...rest, icon: choice.name } as T;
  if (choice.kind === 'none') return rest as T;
  // A button can do without an icon, and an icon element can't.
  const like = builtInLike(choice.ref.name) ?? (block.type === 'icon' ? 'sparkles' : undefined);
  return { ...rest, ...(like && { icon: like }), iconUrl: choice.url } as T;
}

/** The icon of an icon element or a button. */
export function BlockIconField({ id, block, colorMode, onChange }: { id?: string; block: Extract<Block, { type: 'icon' | 'button' }>; colorMode: ColorMode; onChange: (choice: IconChoice) => void }) {
  const chosen = readAddress(block.iconUrl);
  const name = chosen ? titled(chosen.name) : block.iconUrl ? 'Own picture' : (VECTOR_ICON_CATALOG.find((i) => i.name === block.icon)?.label ?? 'None');
  return (
    <IconField
      id={id}
      label="Icon"
      name={name}
      value={block.iconUrl}
      basic={block.icon}
      canClear={block.type === 'button'}
      colorMode={colorMode}
      picture={<IconShape url={block.iconUrl} name={block.icon} size={16} colorMode={colorMode} />}
      onPick={onChange}
    />
  );
}

/** For stickers: an icon as a finished picture. Its color is part of the picture. */
export function PictureIconField({ value, color, onChange }: { value: string | undefined; color: string; onChange: (url: string) => void }) {
  const chosen = readAddress(value);
  return (
    <IconField
      label="Icon from a library"
      name={chosen ? titled(chosen.name) : 'Icon from a library'}
      value={chosen && value}
      librariesOnly
      colorMode="dark"
      picture={chosen ? <img src={value} alt="" width={16} height={16} /> : <VectorIcon name="sparkles" size={14} />}
      onPick={(choice) => choice.kind === 'listed' && onChange(choice.color(chosen?.color ?? color))}
    />
  );
}
