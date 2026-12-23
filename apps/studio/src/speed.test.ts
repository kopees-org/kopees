import { describe, expect, it } from 'vitest';
import { layoutShift, pageOf, slowestInteraction } from './speed';

describe('Studio speed report', () => {
  it('names only our own pages, and nothing else from the address', () => {
    expect(pageOf('?page=settings&section=account')).toBe('settings');
    expect(pageOf('?page=olu@example.com')).toBe('start');
    expect(pageOf('?invite=secret')).toBe('start');
  });

  it('takes the worst burst of layout shifts', () => {
    const at = (startTime: number, value: number) => ({ startTime, value });
    expect(layoutShift([])).toBe(0);
    expect(layoutShift([at(0, 1), at(900, 2), at(1900, 4), at(2000, 1)])).toBe(5);
    // Jumps that never stop are cut after five seconds.
    expect(layoutShift(Array.from({ length: 12 }, (_, i) => at(i * 500, 1)))).toBe(10);
  });

  it('takes the slowest interaction, leaving out one for every 50', () => {
    expect(slowestInteraction([], 0)).toBeUndefined();
    expect(slowestInteraction([48, 300, 80], 3)).toBe(300);
    expect(slowestInteraction([48, 300, 80], 60)).toBe(80);
    expect(slowestInteraction([48], 500)).toBe(48);
  });
});
