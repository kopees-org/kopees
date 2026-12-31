import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PAGES = /^\/(index|pricing|blog|blog\/[^/]+)\.html$/;

/** Lets the pages send their speed report to the API: nothing else may leave them. */
export const allowReports = (headers, apiUrl) => headers.replace("default-src 'self';", `default-src 'self'; connect-src 'self' ${new URL(apiUrl).origin};`);

/**
 * Adds the speed report (src/speed.ts) to the built pages. Off unless a build asks for it with
 * VITE_SPEED_REPORTS=1 and VITE_API_URL.
 * @param {Record<string, string | undefined>} env
 */
export function speedReports({ VITE_SPEED_REPORTS, VITE_API_URL }) {
  if (VITE_SPEED_REPORTS !== '1') return [];
  if (!VITE_API_URL) throw new Error('Speed reports need VITE_API_URL');
  let headers;
  return [
    {
      name: 'speed-reports',
      apply: 'build',
      configResolved(config) {
        headers = join(config.root, config.build.outDir, '_headers');
      },
      transformIndexHtml: {
        order: 'pre',
        handler: (html, { path }) => (PAGES.test(path) ? html.replace('</body>', '  <script type="module" src="/src/speed.ts"></script>\n  </body>') : html),
      },
      closeBundle() {
        writeFileSync(headers, allowReports(readFileSync(headers, 'utf8'), VITE_API_URL));
      },
    },
  ];
}
