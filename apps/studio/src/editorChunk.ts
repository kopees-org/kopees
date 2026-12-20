/**
 * Loading the editor chunk (App.tsx, about 85 kB gzip).
 *
 * The sign-in screen shouldn't pay for the editor, but a signed-in user shouldn't wait for
 * the session check and then for the editor in turn. So:
 * - main.tsx starts the download at once only in a browser that has opened the editor
 *   before (`rememberEditor`), which is nearly always a signed-in user;
 * - AuthGate starts it as soon as it knows the editor is next (session found, or key mode).
 */
const SEEN_KEY = 'kopees.studio.editorSeen';

let pending: Promise<typeof import('./App')> | null = null;

/** The editor module; a failed download is retried on the next call. */
export function loadEditor(): Promise<typeof import('./App')> {
  pending ??= import('./App').catch((err: unknown) => {
    pending = null;
    throw err;
  });
  return pending;
}

/** Starts the download in the background; errors surface later through LazyBoundary. */
export function preloadEditor(): void {
  loadEditor().catch(() => {});
}

/** Called when the editor opens, so the next visit starts its download right away. */
export function rememberEditor(): void {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Storage blocked: the next visit just loads the editor after the session check.
  }
}

export function editorSeenBefore(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}
