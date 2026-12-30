/** What a speed report calls a page. Never the address itself. Undefined for pages without a report. */
export function pageName(path: string): string | undefined {
  const clean = path.replace(/(\.html|\/)$/, '');
  if (clean === '' || clean === '/index') return 'website';
  if (clean === '/pricing' || clean === '/blog') return clean.slice(1);
  return clean.startsWith('/blog/') ? 'post' : undefined;
}
