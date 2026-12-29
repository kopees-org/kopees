import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEGAL_PAGES, forPlans, openFacts } from '../scripts/legal.mjs';

const read = (page: string) => readFileSync(new URL(`../${page}.html`, import.meta.url), 'utf8');

describe('the legal pages', () => {
  it.each(LEGAL_PAGES)('%s says nothing about paying until plans are sold', (page) => {
    const free = forPlans(read(page), false);
    expect(free).not.toMatch(/Stripe|\/pricing|refund|<!-- \/?(free|paid) -->/i);
  });

  it('says how paying works once plans are sold, and no longer that Kopees is free', () => {
    const terms = forPlans(read('terms'), true);
    for (const word of ['Renewal', 'Canceling', 'Refunds', 'Taxes', 'Price changes']) expect(terms).toContain(`<b>${word}.</b>`);
    expect(terms).not.toContain('free for now');
    expect(terms).not.toMatch(/<!-- \/?(free|paid) -->/);
    expect(forPlans(read('privacy'), true)).toContain('<td>Stripe</td>');
  });

  it('keeps an open fact about payments from holding up the free version', () => {
    const page = '<p>\n  <!-- paid -->\n  <mark>[refunds]</mark>\n  <!-- /paid -->\n  <!-- free -->\n  Free\n  <!-- /free -->\n</p>\n';
    expect(openFacts(forPlans(page, false))).toEqual([]);
    expect(forPlans(page, false)).toBe('<p>\n  Free\n</p>\n');
    expect(openFacts(forPlans(page, true))).toEqual(['[refunds]']);
  });
});
