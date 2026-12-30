// The blog: Markdown files in `blog/` become pages, a feed and the sitemap. No generated files are kept.
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Marked } from 'marked';

const SITE = 'https://kopees.com';
const root = join(import.meta.dirname, '..');
const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const slugify = (text) => text.toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-');
const longDate = (date) => new Date(date).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });

const markdown = new Marked({
  renderer: {
    heading({ tokens, depth }) {
      const id = slugify(this.parser.parseInline(tokens, this.parser.textRenderer));
      return `<h${depth} id="${id}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
    },
  },
});

/** One Markdown file with `key: value` lines between two `---` lines on top. */
export function parsePost(slug, source) {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source);
  if (!match) throw new Error(`blog/${slug}.md needs a title and a description between two --- lines`);
  const fields = Object.fromEntries(match[1].split('\n').filter(Boolean).map((line) => {
    const at = line.indexOf(':');
    return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
  }));
  const { title, description, date, updated, card, color, screens } = fields;
  if (!title || !description) throw new Error(`blog/${slug}.md needs a title and a description`);
  for (const day of [date, updated]) {
    if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`blog/${slug}.md: write dates as 2027-01-31`);
  }
  const body = match[2].trim();
  return {
    slug, title, description, date, updated: updated || date, body, card, color, screens: screens?.split(' ') ?? [],
    minutes: Math.max(1, Math.round(body.split(/\s+/).length / 220)),
    html: markdown.parse(body).replaceAll('<table>', '<div class="wide" tabindex="0"><table>').replaceAll('</table>', '</table></div>'),
  };
}

/** Newest first. A post without a date is a draft: people see it with `npm run dev`, and never on the built site. */
export function readPosts({ drafts }) {
  return readdirSync(join(root, 'blog')).filter((file) => file.endsWith('.md'))
    .map((file) => parsePost(file.slice(0, -3), readFileSync(join(root, 'blog', file), 'utf8')))
    .filter((post) => drafts || post.date)
    .sort((a, b) => (b.date ?? '9999').localeCompare(a.date ?? '9999') || a.slug.localeCompare(b.slug));
}

/** The menu and the footer are the pricing page's, so there's one place to change them. */
function page({ path, title, description, image, type, head = '', main }) {
  const pricing = readFileSync(join(root, 'pricing.html'), 'utf8');
  const part = (tag) => pricing.slice(pricing.indexOf(`<${tag}`), pricing.indexOf(`</${tag}>`) + tag.length + 3);
  const header = part('header').replace(' aria-current="page"', '').replace('<a href="/blog">', '<a href="/blog" aria-current="page">');
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escape(title)}</title>
    <meta name="description" content="${escape(description)}" />
    <meta name="theme-color" content="#090909" />
    <meta name="color-scheme" content="dark" />
    <link rel="canonical" href="${SITE}${path}" />
    <link rel="alternate" type="application/rss+xml" title="Kopees blog" href="${SITE}/blog/feed.xml" />
    <meta property="og:type" content="${type}" />
    <meta property="og:url" content="${SITE}${path}" />
    <meta property="og:title" content="${escape(title)}" />
    <meta property="og:description" content="${escape(description)}" />
    <meta property="og:image" content="${SITE}${image}" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <link rel="stylesheet" href="/src/site.css" />
${head}  </head>
  <body>
    <a class="skip" href="#main">Skip to content</a>
    ${header}

${main}
    ${part('footer')}
  </body>
</html>
`;
}

const byline = (post) => (post.date
  ? `<time datetime="${post.date}">${longDate(post.date)}</time> · ${post.minutes} min read`
  : `Draft · ${post.minutes} min read`);

export const blogIndex = (posts) => page({
  path: '/blog',
  title: 'Blog: Kopees',
  description: 'Practical writing about mobile onboarding: store rules, bad connections, and finding out where people leave.',
  image: '/social.png',
  type: 'website',
  main: `    <main id="main" class="blog">
      <h1>Blog</h1>
      <p class="lead">What we learn about onboarding in mobile apps, and how to build it.</p>
      <ol class="posts">
${posts.map((post, i) => `        <li>
          <a href="/blog/${post.slug}">
            <img src="/social/${post.slug}.webp" alt="" width="1200" height="630"${i > 0 ? ' loading="lazy"' : ''} />
            <h2>${escape(post.title)}</h2>
          </a>
          <p>${escape(post.description)}</p>
          <p class="when">${byline(post)}</p>
        </li>`).join('\n')}
      </ol>
    </main>`,
});

export function blogPost(post) {
  const url = `${SITE}/blog/${post.slug}`;
  const facts = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.description,
    url,
    mainEntityOfPage: url,
    inLanguage: 'en',
    image: `${SITE}/social/${post.slug}.png`,
    ...(post.date && { datePublished: post.date, dateModified: post.updated }),
    author: { '@type': 'Organization', name: 'Team Kopees', url: SITE },
    publisher: { '@type': 'Organization', name: 'Kopees', url: SITE, logo: `${SITE}/apple-touch-icon.png` },
  };
  return page({
    path: `/blog/${post.slug}`,
    title: `${post.title} | Kopees`,
    description: post.description,
    image: `/social/${post.slug}.png`,
    type: 'article',
    // It's data, so the Content-Security-Policy lets it stand in the page.
    head: `    <script type="application/ld+json">${JSON.stringify(facts).replaceAll('<', '\\u003c')}</script>\n`,
    main: `    <main id="main" class="legal post">
      <p class="when"><a href="/blog">Blog</a> · ${byline(post)}</p>
      <h1>${escape(post.title)}</h1>
${post.html}
      <aside>
        <p><b>Kopees</b> lets you design your app’s onboarding in the browser and change it without an app update. It’s open source.</p>
        <p class="actions"><a class="pill" href="https://app.kopees.com/?signup=1">Start for free</a> <a class="pill dark" href="https://github.com/kopees-org/kopees">View the code</a></p>
      </aside>
    </main>`,
  });
}

export const blogFeed = (posts) => `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Kopees blog</title>
    <link>${SITE}/blog</link>
    <description>Practical writing about onboarding in mobile apps.</description>
    <language>en</language>
${posts.map((post) => `    <item>
      <title>${escape(post.title)}</title>
      <link>${SITE}/blog/${post.slug}</link>
      <guid>${SITE}/blog/${post.slug}</guid>
      <pubDate>${new Date(post.date).toUTCString()}</pubDate>
      <description>${escape(post.description)}</description>
    </item>`).join('\n')}
  </channel>
</rss>
`;

export const siteMap = (pages, posts) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...pages.map((path) => `  <url><loc>${SITE}${path}</loc></url>`),
    ...posts.map((post) => `  <url><loc>${SITE}/blog/${post.slug}</loc><lastmod>${post.updated}</lastmod></url>`)].join('\n')}
</urlset>
`;

export const withoutBlogLinks = (html) => html.replace(/^\s*<a href="\/blog">[^<]*<\/a>\n/gm, '');

const published = readPosts({ drafts: false });
const file = (path) => resolve(root, `${path}.html`);
/** The pages to build. There is no blog, and no link to it, until a post has a date. */
export const blogInputs = published.length > 0 ? ['blog', ...published.map((post) => `blog/${post.slug}`)] : [];

/** Serves the pages while developing, and hands them to the build as if they were files. */
export function blog(pages) {
  const html = (path, posts) => {
    if (path === 'blog') return blogIndex(posts);
    const post = posts.find(({ slug }) => path === `blog/${slug}`);
    return post && blogPost(post);
  };
  const built = new Map(blogInputs.map((path) => [file(path), path]));
  return [
    {
      name: 'blog-dev',
      apply: 'serve',
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          try {
            const path = (req.url ?? '').split('?')[0].replace(/^\/|\/$|\.html$/g, '');
            const found = html(path, readPosts({ drafts: true }));
            if (!found) return next();
            res.setHeader('Content-Type', 'text/html');
            res.end(await server.transformIndexHtml(`/${path}.html`, found));
          } catch (error) {
            next(error);
          }
        });
      },
    },
    {
      name: 'blog-build',
      apply: 'build',
      enforce: 'pre',
      resolveId: (id) => (built.has(id) ? id : undefined),
      load: (id) => (built.has(id) ? html(built.get(id), published) : undefined),
      transformIndexHtml: (page) => (published.length > 0 ? page : withoutBlogLinks(page)),
      generateBundle() {
        const emit = (fileName, source) => this.emitFile({ type: 'asset', fileName, source });
        if (published.length > 0) emit('blog/feed.xml', blogFeed(published));
        emit('sitemap.xml', siteMap(['/', ...pages.map((name) => `/${name}`), ...(published.length > 0 ? ['/blog'] : [])], published));
        emit('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
      },
    },
  ];
}
