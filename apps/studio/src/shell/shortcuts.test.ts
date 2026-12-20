import { describe, expect, it } from 'vitest';
import { filterCommands, formatShortcut, isTypingTarget, matchShortcut, type Command, type KeyLike } from './shortcuts';

const key = (over: Partial<KeyLike>): KeyLike => ({ key: '', metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...over });

describe('matchShortcut', () => {
  it('maps mod to ⌘ on macOS and Ctrl elsewhere', () => {
    expect(matchShortcut(key({ key: 'k', metaKey: true }), 'mod+k', true)).toBe(true);
    expect(matchShortcut(key({ key: 'k', ctrlKey: true }), 'mod+k', true)).toBe(false);
    expect(matchShortcut(key({ key: 'k', ctrlKey: true }), 'mod+k', false)).toBe(true);
  });

  it('requires the exact modifiers', () => {
    expect(matchShortcut(key({ key: 'z', metaKey: true, shiftKey: true }), 'mod+z', true)).toBe(false);
    expect(matchShortcut(key({ key: 'Z', metaKey: true, shiftKey: true }), 'mod+shift+z', true)).toBe(true);
    expect(matchShortcut(key({ key: 'd' }), 'mod+d', true)).toBe(false);
  });

  it('matches Shift+digit by physical key and zoom keys on any layout', () => {
    expect(matchShortcut(key({ key: '!', code: 'Digit1', shiftKey: true }), 'shift+1', true)).toBe(true);
    expect(matchShortcut(key({ key: '=', code: 'Equal', metaKey: true }), 'mod+plus', true)).toBe(true);
    expect(matchShortcut(key({ key: '+', code: 'Equal', metaKey: true, shiftKey: true }), 'mod+plus', true)).toBe(true);
    expect(matchShortcut(key({ key: '\\', code: 'Backslash', metaKey: true }), 'mod+backslash', true)).toBe(true);
  });
});

describe('formatShortcut', () => {
  it('shows symbols on macOS and words elsewhere', () => {
    expect(formatShortcut('mod+shift+z', true)).toBe('⌘⇧Z');
    expect(formatShortcut('mod+shift+z', false)).toBe('Ctrl+Shift+Z');
    expect(formatShortcut('mod+plus', true)).toBe('⌘+');
  });
});

describe('isTypingTarget', () => {
  it('treats text fields as typing and buttons or checkboxes as not', () => {
    expect(isTypingTarget({ tagName: 'INPUT', type: 'text' } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: 'INPUT', type: 'checkbox' } as unknown as EventTarget)).toBe(false);
    expect(isTypingTarget({ tagName: 'TEXTAREA' } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: 'BUTTON' } as unknown as EventTarget)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe('filterCommands', () => {
  const cmd = (id: string, title: string, extra: Partial<Command> = {}): Command => ({ id, title, group: 'Edit', run: () => {}, ...extra });
  const commands = [
    cmd('dup', 'Duplicate selection', { keywords: 'copy clone' }),
    cmd('zoom', 'Zoom to 100%', { group: 'View' }),
    cmd('pub', 'Publish to apps', { disabled: true }),
    cmd('screen', 'Go to screen: Paywall', { group: 'Screens' }),
  ];

  it('matches every word against title, keywords and group, hiding disabled commands', () => {
    expect(filterCommands(commands, '').map((c) => c.id)).toEqual(['dup', 'zoom', 'screen']);
    expect(filterCommands(commands, 'copy').map((c) => c.id)).toEqual(['dup']);
    expect(filterCommands(commands, 'screen pay').map((c) => c.id)).toEqual(['screen']);
    expect(filterCommands(commands, 'publish')).toEqual([]);
  });

  it('ranks titles that start with the query first', () => {
    const list = [cmd('a', 'Show panels', { keywords: 'zoom' }), cmd('b', 'Zoom in')];
    expect(filterCommands(list, 'zoom').map((c) => c.id)).toEqual(['b', 'a']);
  });
});
