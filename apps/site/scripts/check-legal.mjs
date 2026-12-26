// Stops a deploy when the built site has an unfinished legal page, or a link to one.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { LEGAL_PAGES, openFacts } from './legal.mjs';

const dist = new URL('../dist/', import.meta.url);
const problems = readdirSync(dist).filter((file) => file.endsWith('.html')).flatMap((file) => {
  const html = readFileSync(new URL(file, dist), 'utf8');
  const dead = LEGAL_PAGES.filter((page) => html.includes(`href="/${page}"`) && !existsSync(new URL(`${page}.html`, dist)));
  return [...openFacts(html).map((fact) => `  ${file}: ${fact}`), ...dead.map((page) => `  ${file} links to /${page}, which isn't there`)];
});
if (problems.length > 0) {
  console.error(`Not deployed:\n${problems.join('\n')}`);
  process.exit(1);
}
const missing = LEGAL_PAGES.filter((page) => !existsSync(new URL(`${page}.html`, dist)));
if (missing.length > 0) console.log(`Left out, because they still have facts to fill in: ${missing.join(', ')}`);
