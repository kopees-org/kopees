import { afterEach, describe, expect, it, vi } from 'vitest';
import { editorSeenBefore, rememberEditor } from './editorChunk';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

describe('editor preload hint', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is off for a first visit and on after the editor has opened', () => {
    vi.stubGlobal('localStorage', memoryStorage());
    expect(editorSeenBefore()).toBe(false);
    rememberEditor();
    expect(editorSeenBefore()).toBe(true);
  });

  it('never throws when storage is blocked', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    expect(() => rememberEditor()).not.toThrow();
    expect(editorSeenBefore()).toBe(false);
  });
});
