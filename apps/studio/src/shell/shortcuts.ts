/**
 * Keyboard shortcuts for the editor shell (DESIGN.md → "Keyboard shortcuts").
 * Pure helpers, so they can be unit-tested without a DOM.
 */

/** A shortcut like `mod+k`, `shift+1`, `backspace`; `mod` is ⌘ on macOS and Ctrl elsewhere. */
export type ShortcutSpec = string;

export interface KeyLike {
  key: string;
  code?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

export const IS_MAC =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** True when the user is typing, so single-key shortcuts must not fire. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as HTMLElement).tagName !== 'string') return false;
  const el = target as HTMLElement;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  if (el.tagName !== 'INPUT') return false;
  const type = (el as HTMLInputElement).type;
  return !['checkbox', 'radio', 'button', 'submit', 'range', 'color'].includes(type);
}

/** The physical key a spec names, compared against `code` for digits so Shift+1 works on any layout. */
function keyMatches(part: string, e: KeyLike): boolean {
  if (/^[0-9]$/.test(part)) return e.code === `Digit${part}` || e.key === part;
  if (part === 'plus') return e.key === '+' || e.key === '=' || e.code === 'Equal';
  if (part === 'minus') return e.key === '-' || e.key === '_' || e.code === 'Minus';
  if (part === 'backslash') return e.key === '\\' || e.code === 'Backslash';
  if (part === 'enter') return e.key === 'Enter';
  if (part === 'escape') return e.key === 'Escape';
  if (part === 'backspace') return e.key === 'Backspace';
  if (part === 'delete') return e.key === 'Delete';
  if (part === '[') return e.key === '[' || e.code === 'BracketLeft';
  if (part === ']') return e.key === ']' || e.code === 'BracketRight';
  if (part === 'slash') return e.key === '/' || e.code === 'Slash';
  return e.key.toLowerCase() === part;
}

export function matchShortcut(e: KeyLike, spec: ShortcutSpec, isMac = IS_MAC): boolean {
  const parts = spec.toLowerCase().split('+');
  const key = parts[parts.length - 1]!;
  const wantMod = parts.includes('mod');
  const wantShift = parts.includes('shift');
  const wantAlt = parts.includes('alt');
  const mod = isMac ? e.metaKey : e.ctrlKey;
  const otherMod = isMac ? e.ctrlKey : e.metaKey;
  if (mod !== wantMod || otherMod || e.altKey !== wantAlt) return false;
  // Shift is implied by "+" on most layouts, so don't require it to be absent for `mod+plus`.
  if (wantShift !== e.shiftKey && key !== 'plus') return false;
  return keyMatches(key, e);
}

/** How a shortcut is shown to people: ⌘⇧Z on macOS, Ctrl+Shift+Z elsewhere. */
export function formatShortcut(spec: ShortcutSpec, isMac = IS_MAC): string {
  const names: Record<string, [string, string]> = {
    mod: ['⌘', 'Ctrl'],
    shift: ['⇧', 'Shift'],
    alt: ['⌥', 'Alt'],
    plus: ['+', '+'],
    minus: ['−', '−'],
    backslash: ['\\', '\\'],
    enter: ['↵', 'Enter'],
    escape: ['Esc', 'Esc'],
    backspace: ['⌫', 'Backspace'],
    delete: ['⌦', 'Delete'],
    slash: ['/', '/'],
  };
  const parts = spec.toLowerCase().split('+').map((p) => names[p]?.[isMac ? 0 : 1] ?? p.toUpperCase());
  return isMac ? parts.join('') : parts.join('+');
}

export interface Command {
  id: string;
  title: string;
  group: 'Navigate' | 'Edit' | 'View' | 'Screens' | 'Flow';
  shortcut?: ShortcutSpec;
  keywords?: string;
  disabled?: boolean;
  run: () => void;
}

/** Commands whose title or keywords contain every word of the query, best matches first. */
export function filterCommands(commands: Command[], query: string): Command[] {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const visible = commands.filter((c) => !c.disabled);
  if (words.length === 0) return visible;
  return visible
    .map((c) => {
      const title = c.title.toLowerCase();
      const hay = `${title} ${c.keywords ?? ''} ${c.group}`.toLowerCase();
      if (!words.every((w) => hay.includes(w))) return null;
      const score = (title.startsWith(words[0]!) ? 0 : 1) + (words.every((w) => title.includes(w)) ? 0 : 1);
      return { c, score };
    })
    .filter((x): x is { c: Command; score: number } => x !== null)
    .sort((a, b) => a.score - b.score)
    .map((x) => x.c);
}
