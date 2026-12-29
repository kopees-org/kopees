import type { AnswerMap } from '@kopees/core';

export interface PreviewRun {
  answers: AnswerMap;
  completed: boolean;
}

export interface PreviewRunStore {
  set: (run: PreviewRun | null) => void;
  get: () => PreviewRun | null;
  subscribe: (listener: () => void) => () => void;
}

/** Carries the preview's answers to the output panel without drawing the whole editor again. */
export function createPreviewRunStore(): PreviewRunStore {
  let current: PreviewRun | null = null;
  const listeners = new Set<() => void>();
  return {
    set(run) {
      if (run === current) return;
      current = run;
      for (const listener of listeners) listener();
    },
    get: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
