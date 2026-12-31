import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blogFeed, blogIndex, blogPost, parsePost, readPosts, siteMap, withoutBlogLinks } from '../scripts/blog.mjs';

const source = '---\ntitle: Rules: "A" & <B>\ndescription: What they say.\ndate: 2027-01-05\n---\n\n## What’s *new*?\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n';
const post = parsePost('rules', source);

describe('a blog post', () => {
  it('reads its facts, also with a colon in the title, and escapes them', () => {
    expect(post).toMatchObject({ title: 'Rules: "A" & <B>', date: '2027-01-05', updated: '2027-01-05' });
    const html = blogPost(post);
    expect(html).toContain('<h1>Rules: &quot;A&quot; &amp; &lt;B&gt;</h1>');
    expect(html).toContain('<link rel="canonical" href="https://kopees.com/blog/rules" />');
    expect(html).toContain('January 5, 2027');
    const facts = /<script type="application\/ld\+json">(.*?)<\/script>/.exec(html)![1]!;
    expect(JSON.parse(facts)).toMatchObject({ headline: 'Rules: "A" & <B>', datePublished: '2027-01-05' });
  });

  it('gives headings an address and lets wide tables scroll', () => {
    expect(post.html).toContain('<h2 id="whats-new">');
    expect(post.html).toContain('<div class="wide" tabindex="0"><table>');
  });

  it('is a draft without a date', () => {
    const draft = parsePost('rules', source.replace('2027-01-05', ''));
    expect(draft.date).toBeFalsy();
    expect(blogPost(draft)).not.toContain('datePublished');
  });

  it('refuses a missing title and a date it can’t sort', () => {
    expect(() => parsePost('x', 'No facts')).toThrow('x.md');
    expect(() => parsePost('x', source.replace('2027-01-05', 'Jan 5'))).toThrow('2027-01-31');
  });
});

it('lists published posts on the blog, in the feed and in the sitemap', () => {
  expect(blogIndex([post])).toContain('href="/blog/rules"');
  // The first picture is on the screen at once, so only the others wait.
  expect(blogIndex([post, post]).match(/rules\.webp"[^>]*>/g)!.map((img) => img.includes('lazy'))).toEqual([false, true]);
  expect(blogFeed([post])).toContain('<link>https://kopees.com/blog/rules</link>');
  expect(siteMap(['/'], [post])).toContain('<loc>https://kopees.com/blog/rules</loc><lastmod>2027-01-05</lastmod>');
});

it('leaves no link to a blog without posts', () => {
  expect(withoutBlogLinks('<nav>\n  <a href="/blog">Blog</a>\n  <a href="/pricing">Pricing</a>\n</nav>')).toBe('<nav>\n  <a href="/pricing">Pricing</a>\n</nav>');
});

describe.each(readPosts({ drafts: true }))('$slug', ({ slug, title, description, body }) => {
  it('has a picture, a fitting description and no long dashes', () => {
    // PNG for link previews in other apps, WebP for the blog itself.
    for (const type of ['png', 'webp']) expect(existsSync(new URL(`../public/social/${slug}.${type}`, import.meta.url))).toBe(true);
    expect(description.length).toBeLessThanOrEqual(160);
    expect(title + description + body).not.toMatch(/[–—]/);
  });

  it('only links to posts that are published', () => {
    const live = readPosts({ drafts: false }).map((p) => p.slug);
    for (const [, target] of body.matchAll(/\]\((?:https:\/\/kopees\.com)?\/blog\/([a-z0-9-]+)/g)) expect(live).toContain(target);
  });
});
