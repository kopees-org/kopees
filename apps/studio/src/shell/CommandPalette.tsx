import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { filterCommands, formatShortcut, type Command } from './shortcuts';

export interface CommandPaletteProps {
  open: boolean;
  commands: Command[];
  onClose: () => void;
}

/**
 * ⌘K command palette: every Studio action, page and screen, searchable by keyboard.
 * A combobox (input) controlling a listbox, per the WAI-ARIA pattern.
 */
export function CommandPalette({ open, commands, onClose }: CommandPaletteProps) {
  // Mount fresh on every open, so search text and the highlighted row never carry over.
  return open ? <PaletteDialog commands={commands} onClose={onClose} /> : null;
}

function PaletteDialog({ commands, onClose }: Omit<CommandPaletteProps, 'open'>) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);
  const ids = useId();

  const results = useMemo(() => filterCommands(commands, query), [commands, query]);

  useEffect(() => {
    restoreFocus.current = document.activeElement as HTMLElement | null;
    return () => restoreFocus.current?.focus?.();
  }, []);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const run = (command: Command | undefined) => {
    if (!command) return;
    onClose();
    // Let the palette close (and focus return) before the command opens its own UI.
    requestAnimationFrame(() => command.run());
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (results.length ? (i + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (results.length ? (i - 1 + results.length) % results.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // Fast typists can press Enter before React re-renders the list: filter the live value.
      const live = inputRef.current?.value ?? query;
      run(live === query ? results[active] : filterCommands(commands, live)[0]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  let lastGroup = '';

  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <div className="palette-search">
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="7" cy="7" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            autoFocus
            className="palette-input"
            placeholder="Search commands and screens…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            role="combobox"
            aria-expanded="true"
            aria-controls={`${ids}-list`}
            aria-activedescendant={results[active] ? `${ids}-${results[active]!.id}` : undefined}
            aria-autocomplete="list"
            spellCheck={false}
            autoComplete="off"
          />
          <kbd className="palette-esc">Esc</kbd>
        </div>

        <ul ref={listRef} id={`${ids}-list`} className="palette-list" role="listbox" aria-label="Commands">
          {results.length === 0 && <li className="palette-empty">No matching commands</li>}
          {results.map((command, index) => {
            // Group headings only when browsing; search results are ranked across groups.
            const showGroup = !query.trim() && command.group !== lastGroup;
            lastGroup = command.group;
            return (
              <React.Fragment key={command.id}>
                {showGroup && (
                  <li className="palette-group" role="presentation">
                    {command.group}
                  </li>
                )}
                <li
                  id={`${ids}-${command.id}`}
                  data-index={index}
                  role="option"
                  aria-selected={index === active}
                  className="palette-item"
                  onMouseMove={() => setActive(index)}
                  onClick={() => run(command)}
                >
                  <span className="palette-title">{command.title}</span>
                  {command.shortcut && <kbd className="palette-kbd">{formatShortcut(command.shortcut)}</kbd>}
                </li>
              </React.Fragment>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
