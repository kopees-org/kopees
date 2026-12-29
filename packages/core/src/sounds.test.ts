import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEMO_FLOW } from './demoFlow.js';
import { validateFlowGraph } from './engine.js';
import { FlowSchema, InteractionSchema } from './schema.js';
import { SOUND_NAMES, soundUrl, soundsOf } from './sounds.js';

describe('sounds', () => {
  it('has a file for every built-in one', () => {
    for (const name of SOUND_NAMES) {
      const file = new URL(`../sounds/${name}.m4a`, import.meta.url);
      expect(existsSync(file), name).toBe(true);
      // An MPEG-4 file says so at its start.
      expect(readFileSync(file).subarray(4, 8).toString()).toBe('ftyp');
      expect(soundUrl(name)).toMatch(new RegExp(`^https://.+/packages/core/sounds/${name}\\.m4a$`));
    }
  });
  it('plays https addresses, and nothing else', () => {
    expect(soundUrl('https://example.com/a.mp3')).toBe('https://example.com/a.mp3');
    for (const wrong of ['http://example.com/a.mp3', 'file:///a.mp3', '../a', 'data:audio/mp3,x', '']) expect(soundUrl(wrong)).toBeUndefined();
  });
  it('lists each one once', () => {
    const sounds = ['rain', 'pop', 'rain'].map((source, n) => InteractionSchema.parse({ id: `${n}`, sound: { source } }));
    expect(soundsOf(sounds).map((s) => s.source)).toEqual(['rain', 'pop']);
    expect(soundsOf(undefined)).toEqual([]);
  });
  it('is checked before publishing', () => {
    const issues = (source: string) => {
      const [first, ...rest] = DEMO_FLOW.screens;
      return validateFlowGraph(FlowSchema.parse({ ...DEMO_FLOW, screens: [{ ...first!, interactions: [{ id: 'a', on: 'open', sound: { source } }] }, ...rest] })).filter((i) => i.code === 'interaction');
    };
    expect(issues('rain')).toEqual([]);
    expect(issues('dubstep')[0]?.message).toContain('dubstep');
  });
});
