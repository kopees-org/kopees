// The legal pages, and which of them still have facts to fill in (<mark>).
import { readFileSync } from 'node:fs';

export const LEGAL_PAGES = ['privacy', 'terms', 'data-processing'];

export const openFacts = (html) => [...html.matchAll(/<mark>(.*?)<\/mark>/g)].map((match) => match[1]);

const isReady = (page) => openFacts(readFileSync(new URL(`../${page}.html`, import.meta.url), 'utf8')).length === 0;

/** They link to each other, so they go live together. */
export const legalReady = () => LEGAL_PAGES.every(isReady);

export const withoutLegalLinks = (html) => html.replace(/^\s*<a href="\/(?:privacy|terms|data-processing)">[^<]*<\/a>\n/gm, '');
