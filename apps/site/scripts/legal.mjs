// The legal pages, and which of them still have facts to fill in (<mark>).
import { readFileSync } from 'node:fs';

export const LEGAL_PAGES = ['privacy', 'terms', 'data-processing'];

export const openFacts = (html) => [...html.matchAll(/<mark>(.*?)<\/mark>/g)].map((match) => match[1]);

/**
 * Text that only holds once plans are sold is between `<!-- paid -->` and `<!-- /paid -->`, and what
 * it replaces between `<!-- free -->` and `<!-- /free -->`. Keeps one of the two.
 */
export const forPlans = (html, sold) => {
  const [keep, drop] = sold ? ['paid', 'free'] : ['free', 'paid'];
  return html
    .replace(new RegExp(`^[ \\t]*<!-- ${drop} -->[\\s\\S]*?<!-- /${drop} -->\\n`, 'gm'), '')
    .replace(new RegExp(`^[ \\t]*<!-- /?${keep} -->\\n`, 'gm'), '');
};

const isReady = (page, sold) => openFacts(forPlans(readFileSync(new URL(`../${page}.html`, import.meta.url), 'utf8'), sold)).length === 0;

/** They link to each other, so they go live together. */
export const legalReady = (sold) => LEGAL_PAGES.every((page) => isReady(page, sold));

export const withoutLegalLinks = (html) => html.replace(/^\s*<a href="\/(?:privacy|terms|data-processing)">[^<]*<\/a>\n/gm, '');
