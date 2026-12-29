import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LOOKALIKE_FONTS, usableFont, type FontStyle } from '@kopees/core';
import { addFace, cssFamily, useFontList } from './flowFonts';
import { IconCheck, IconChevronDown } from './icons';
import { useAnchoredPopover } from './shell/ColorPicker';

/** The letters that come with each phone: their name on iPhone, then on Android. The last words are only for the search. */
const PHONE_FONTS: ReadonlyArray<{ family: FontStyle; name: string; note: string; kind: Kind; words: string }> = [
  { family: 'system', name: 'SF Pro', note: 'Roboto', kind: 'sans', words: 'system standard san francisco' },
  { family: 'rounded', name: 'SF Pro Rounded', note: 'Roboto', kind: 'sans', words: 'system rounded' },
  { family: 'serif', name: 'New York', note: 'Noto Serif', kind: 'serif', words: 'system serif' },
  { family: 'condensed', name: 'Avenir Next Condensed', note: 'Roboto Condensed', kind: 'sans', words: 'system narrow' },
  { family: 'mono', name: 'SF Mono', note: 'Droid Sans Mono', kind: 'mono', words: 'system typewriter monospace' },
];
const LOOKALIKES = Object.entries(LOOKALIKE_FONTS).map(([name, family]) => ({ family, name, note: family }));

const known = (family: string) => PHONE_FONTS.find((f) => f.family === family) ?? LOOKALIKES.find((f) => f.family === family);
/** The name people know a font by. */
export const fontName = (family: string): string => known(family)?.name ?? family;

const KINDS = [
  ['all', 'All'],
  ['sans', 'Sans'],
  ['serif', 'Serif'],
  ['display', 'Display'],
  ['handwriting', 'Script'],
  ['mono', 'Mono'],
] as const;
type Kind = (typeof KINDS)[number][0];

const ROW = 30;
const ROOM = 300;
const WIDTH = 304;

type Row = { title: string } | { family: string | undefined; name: string; note?: string };

/** One font in its own letters. The small file for this loads when the row stays in view. */
const FontRow = React.memo(function FontRow({ family, name }: { family: string | undefined; name: string }) {
  const fonts = useFontList(true);
  const file = family === undefined ? undefined : fonts?.listedFontFile(family, 400);
  const look = `Kopees look ${family}`;
  useEffect(() => {
    if (!file) return;
    const wait = setTimeout(() => addFace(look, file.url.replace(/\.ttf$/, '.woff2')), 120);
    return () => clearTimeout(wait);
  }, [file?.url, look]);
  return <span className="font-row-name" style={family === undefined ? undefined : { fontFamily: file ? `${JSON.stringify(look)}, var(--font-body)` : cssFamily(family) }}>{name}</span>;
});

export interface FontPickerProps {
  id?: string;
  /** What screen readers call it, such as "Heading font". */
  label: string;
  /** Undefined when the text follows the theme. */
  value: string | undefined;
  /** The theme's font for this text. Leave it out where a font has to be chosen. */
  usual?: string;
  /** Fonts the flow already has, which come first. */
  inFlow: readonly string[];
  onPick: (family: string | undefined) => void;
}

/** A button with the font's name that opens a list of all fonts to search. */
export function FontPicker({ id, label, value, usual, inFlow, onPick }: FontPickerProps) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { triggerRef, popoverRef, pos } = useAnchoredPopover(open, close, { width: WIDTH, height: 400 });
  const shown = value ?? usual ?? 'system';
  return (
    <>
      <button
        id={id}
        ref={triggerRef}
        type="button"
        className={`font-trigger ${open ? 'is-open' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}, ${fontName(shown)}`}
        onClick={() => setOpen(!open)}
      >
        <span className="font-trigger-name" style={{ fontFamily: cssFamily(shown) }}>{fontName(shown)}</span>
        <span className="font-trigger-note">{value === undefined && usual !== undefined ? 'Theme' : known(shown)?.note}</span>
        <IconChevronDown size={12} />
      </button>
      {open &&
        createPortal(
          <div ref={popoverRef} className="cp-portal" style={{ top: pos.top, left: pos.left }}>
            <FontMenu
              label={label}
              value={value}
              usual={usual}
              inFlow={inFlow}
              onPick={(family) => {
                onPick(family);
                close();
                triggerRef.current?.focus();
              }}
            />
          </div>,
          document.body,
        )}
    </>
  );
}

export function FontMenu({ label, value, usual, inFlow, onPick }: Omit<FontPickerProps, 'id'>) {
  const fonts = useFontList(true);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<Kind>('all');
  const [top, setTop] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const baseId = useId();

  const rows = useMemo<Row[]>(() => {
    const words = search.trim().toLowerCase();
    // From the start of a word, so "play" doesn't find every "Display".
    const fits = (name: string) => ` ${name.toLowerCase()}`.includes(` ${words}`);
    const row = (family: string): Row => ({ family, name: fontName(family), note: known(family)?.note });
    const isKind = (one: string | undefined) => kind === 'all' || one === kind;
    const phone = PHONE_FONTS.filter((f) => isKind(f.kind) && fits(`${f.name} ${f.note} ${f.words}`)).map((f) => row(f.family));
    // "Helvetica" and other names that aren't shown lead to the closest font too.
    const meant = words && usableFont(words);
    const familiar = LOOKALIKES.filter((f) => isKind(fonts?.listedFont(f.family)?.kind) && (fits(`${f.name} ${f.family}`) || f.family === meant));
    const used = kind === 'all' ? inFlow.filter((family) => fits(`${fontName(family)} ${family}`)).map(row) : [];
    const listed = (fonts?.LISTED_FONTS ?? []).filter((f) => isKind(f.kind) && fits(f.family));
    // A name that starts with the search goes before one that only has it somewhere.
    if (words) listed.sort((a, b) => Number(b.family.toLowerCase().startsWith(words)) - Number(a.family.toLowerCase().startsWith(words)));
    return [
      ...(usual !== undefined && !words && kind === 'all' ? [{ family: undefined, name: `Theme font (${fontName(usual)})` }] : []),
      ...(used.length > 0 ? [{ title: 'In this flow' }, ...used] : []),
      ...(phone.length > 0 ? [{ title: 'Phone fonts: iPhone, then Android' }, ...phone] : []),
      ...(familiar.length > 0 ? [{ title: 'Well known, with a free match' }, ...familiar] : []),
      ...(listed.length > 0 ? [{ title: `${listed.length.toLocaleString('en')} ${listed.length === 1 ? 'font' : 'fonts'}` }, ...listed.map((f) => row(f.family))] : []),
    ];
  }, [fonts, search, kind, inFlow, usual]);

  const [at, setAt] = useState(-1);
  const now = rows.findIndex((r) => 'name' in r && r.family === value);
  // Opens at the font the text has now. A search starts at its first result.
  const start = search ? rows.findIndex((r) => 'name' in r) : now;
  useLayoutEffect(() => {
    setAt(start);
    const scrollTo = Math.max(0, start * ROW - ROOM / 2);
    if (listRef.current) listRef.current.scrollTop = scrollTo;
    setTop(scrollTo);
    // Only when the list itself is another one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, kind, fonts]);

  const move = (by: 1 | -1) => {
    let next = at + by;
    while (rows[next] && 'title' in rows[next]!) next += by;
    if (!rows[next]) return;
    setAt(next);
    const view = listRef.current;
    if (!view) return;
    if (next * ROW < view.scrollTop + ROW) view.scrollTop = Math.max(0, (next - 1) * ROW);
    else if ((next + 1) * ROW > view.scrollTop + view.clientHeight) view.scrollTop = (next + 1) * ROW - view.clientHeight;
  };

  const first = Math.max(0, Math.floor(top / ROW) - 4);
  const inView = rows.slice(first, first + Math.ceil(ROOM / ROW) + 8);
  return (
    <div className="cp-popover font-menu" role="dialog" aria-label={label}>
      <input
        className="font-search"
        type="search"
        role="combobox"
        aria-label="Search fonts"
        aria-expanded="true"
        aria-controls={`${baseId}-list`}
        aria-activedescendant={at >= 0 ? `${baseId}-${at}` : undefined}
        autoComplete="off"
        spellCheck={false}
        autoFocus
        placeholder="Search fonts…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            move(e.key === 'ArrowDown' ? 1 : -1);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            const row = rows[at];
            if (row && 'name' in row) onPick(row.family);
          }
        }}
      />
      <div className="font-kinds" role="group" aria-label="Kind of font">
        {KINDS.map(([key, name]) => (
          <button key={key} type="button" aria-pressed={kind === key} onClick={() => setKind(key)}>{name}</button>
        ))}
      </div>
      <div ref={listRef} id={`${baseId}-list`} className="font-list" role="listbox" aria-label="Fonts" style={{ height: ROOM }} onScroll={(e) => setTop(e.currentTarget.scrollTop)}>
        <div role="presentation" style={{ height: rows.length * ROW, position: 'relative' }}>
          {inView.map((row, i) => {
            const index = first + i;
            const place = { top: index * ROW, height: ROW };
            if ('title' in row) return <div key={`t${index}`} role="presentation" className="font-list-title" style={place}>{row.title}</div>;
            return (
              <div
                key={`${index}-${row.family}`}
                id={`${baseId}-${index}`}
                role="option"
                aria-selected={index === now}
                className={`font-row ${index === at ? 'is-at' : ''}`}
                style={place}
                onPointerMove={() => at !== index && setAt(index)}
                onClick={() => onPick(row.family)}
              >
                <FontRow family={row.family} name={row.name} />
                {row.note && <span className="font-trigger-note">{row.note}</span>}
                {index === now && <IconCheck size={12} />}
              </div>
            );
          })}
        </div>
        {rows.length === 0 && <p className="font-none">{fonts ? 'No font has this name.' : 'Loading fonts…'}</p>}
      </div>
    </div>
  );
}
