import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { allowReports, speedReports } from '../scripts/speed.mjs';
import { pageName } from './pageName';

it('names the page in a speed report, never the address', () => {
  expect(['/', '/pricing', '/blog', '/blog/', '/blog/some-post', '/privacy', '/play.html'].map(pageName)).toEqual(['website', 'pricing', 'blog', 'blog', 'post', undefined, undefined]);
});

it('lets pages reach only the API, and only in builds with reports', () => {
  const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  expect(headers).not.toContain('connect-src');
  expect(allowReports(headers, 'https://api.example.com/')).toContain("connect-src 'self' https://api.example.com;");
  expect(speedReports({})).toEqual([]);
  expect(() => speedReports({ VITE_SPEED_REPORTS: '1' })).toThrow('VITE_API_URL');
});
