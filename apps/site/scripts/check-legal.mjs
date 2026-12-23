// Stops a deploy while the legal pages still have facts to fill in.
import { readFileSync } from 'node:fs';

const left = ['privacy', 'terms', 'data-processing'].flatMap((page) => {
  const html = readFileSync(new URL(`../${page}.html`, import.meta.url), 'utf8');
  return [...html.matchAll(/<mark>(.*?)<\/mark>/g)].map((match) => `  ${page}.html: ${match[1]}`);
});
if (left.length > 0) {
  console.error(`Not deployed. These pages still have facts to fill in:\n${left.join('\n')}`);
  process.exit(1);
}
