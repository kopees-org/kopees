import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { PLANS } from '../../api/src/billing/plans';
import { PLAN_ROWS } from '../../studio/src/BillingSettings';

const html = readFileSync(new URL('../pricing.html', import.meta.url), 'utf8');

it('says what the plans cost and include, as the API enforces it', () => {
  for (const { name, price } of PLANS) {
    const card = html.slice(html.indexOf(`<h2>${name}</h2>`), html.indexOf('</article>', html.indexOf(`<h2>${name}</h2>`)));
    expect(card).toContain(`<b>$${price.month}</b>`);
    if (price.year > 0) expect(card).toContain(`or $${price.year} a year`);
  }
  for (const [label, value] of PLAN_ROWS) {
    expect(html).toContain(`<tr><th scope="row">${label}</th>${PLANS.map((p) => `<td>${value(p.limits)}</td>`).join('')}</tr>`);
  }
});
