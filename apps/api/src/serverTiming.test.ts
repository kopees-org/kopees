import { describe, expect, it } from 'vitest';
import { ServerTiming, parseServerTiming } from './serverTiming.js';

describe('ServerTiming', () => {
  it('measures named steps and writes a standard header', async () => {
    let t = 0;
    const timing = new ServerTiming(() => t);
    await timing.measure('auth', () => {
      t += 3.25;
    });
    timing.add('kv', 1);
    timing.add('edge', 0, 'DAC');
    const res = timing.apply(new Response('ok'));
    expect(res.headers.get('Server-Timing')).toBe('auth;dur=3.3, kv;dur=1.0, edge;dur=0.0;desc="DAC"');
    expect(parseServerTiming(res.headers.get('Server-Timing'))).toEqual({ auth: 3.3, kv: 1, edge: 0 });
  });

  it('copies responses whose headers are immutable', () => {
    const frozen = Response.redirect('https://example.com/', 302);
    const res = new ServerTiming().apply(frozen);
    expect(res).toBe(frozen); // nothing recorded: unchanged
    const timing = new ServerTiming();
    timing.add('do', 5);
    const out = timing.apply(frozen);
    expect(out.status).toBe(302);
    expect(out.headers.get('Server-Timing')).toBe('do;dur=5.0');
  });

  it('strips unsafe characters from names and descriptions', () => {
    const timing = new ServerTiming();
    timing.add('a b;c', 1, 'x"y');
    expect(timing.apply(new Response('')).headers.get('Server-Timing')).toBe('abc;dur=1.0;desc="xy"');
  });
});
