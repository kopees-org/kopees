import { lazy, Suspense, useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { LOOKALIKE_FONTS, type FontStyle } from '@kopees/core';
import type { FONT_KINDS } from '@kopees/core/fonts';
import { cssFamily } from './flowFonts';
import { IconChevronDown } from './icons';
import { useAnchoredPopover } from './shell/ColorPicker';

type FontKind = (typeof FONT_KINDS)[number];

// Its code loads when the menu opens for the first time.
const FontMenu = lazy(() => import('./FontMenu').then((m) => ({ default: m.FontMenu })));

/** The letters that come with each phone: their name on iPhone, then on Android. The last words are only for the search. */
export const PHONE_FONTS: ReadonlyArray<{ family: FontStyle; name: string; note: string; kind: FontKind; words: string }> = [
  { family: 'system', name: 'SF Pro', note: 'Roboto', kind: 'sans', words: 'system standard san francisco' },
  { family: 'rounded', name: 'SF Pro Rounded', note: 'Roboto', kind: 'sans', words: 'system rounded' },
  { family: 'serif', name: 'New York', note: 'Noto Serif', kind: 'serif', words: 'system serif' },
  { family: 'condensed', name: 'Avenir Next Condensed', note: 'Roboto Condensed', kind: 'sans', words: 'system narrow' },
  { family: 'mono', name: 'SF Mono', note: 'Droid Sans Mono', kind: 'mono', words: 'system typewriter monospace' },
];
export const LOOKALIKES = Object.entries(LOOKALIKE_FONTS).map(([name, family]) => ({ family, name, note: family }));

export const known = (family: string) => PHONE_FONTS.find((f) => f.family === family) ?? LOOKALIKES.find((f) => f.family === family);
/** The name people know a font by. */
export const fontName = (family: string): string => known(family)?.name ?? family;

const WIDTH = 304;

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
            <Suspense fallback={null}>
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
            </Suspense>
          </div>,
          document.body,
        )}
    </>
  );
}
