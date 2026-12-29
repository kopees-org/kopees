import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ReplyText, closeOpenMarks } from './ReplyText';

const html = (text: string, streaming = false) => renderToStaticMarkup(<ReplyText text={text} streaming={streaming} />);

describe("an agent's reply", () => {
  it('shows a list with bold words instead of Markdown marks', () => {
    const shown = html('I can get close in two ways:\n- **Sunset on Welcome:** I add a sun.\n- **Sunset screen:** I add `one` screen.\n\nWhich one?');
    expect(shown).toContain('<strong>');
    expect(shown.match(/<li>/g)).toHaveLength(2);
    expect(shown).toContain('<code>one</code>');
    expect(shown).not.toMatch(/\*\*|`|- /);
  });

  it('shows headings, numbered lists, tables, quotes and code', () => {
    const shown = html('## Changes\n\n3. Three\n4. Four\n\n> Quoted\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n```json\n{"a": "<b>"}\n```');
    for (const part of ['agent-reply-title', '<ol start="3">', '<blockquote>', '<th>', '<td>', '{&quot;a&quot;: &quot;&lt;b&gt;&quot;}']) expect(shown).toContain(part);
  });

  it('never runs or loads what a reply contains', () => {
    const shown = html('<img src=x onerror=alert(1)> <script>alert(1)</script>\n\n[bad](javascript:alert(1)) [data](data:text/html,x) ![pic](https://example.com/a.png?q=secret)');
    expect(shown).not.toMatch(/<img|<script|href="(javascript|data)/);
    expect(shown).toContain('&lt;script&gt;');
    expect(shown).toContain('href="https://example.com/a.png?q=secret" target="_blank" rel="noopener noreferrer"');
  });

  it('reads characters like &, < and quotes as they were written', () => {
    expect(html("Tom & Jerry's \"5 < 6\"")).toContain('Tom &amp; Jerry&#x27;s &quot;5 &lt; 6&quot;');
  });

  it('shows no loose marks while a reply is still arriving', () => {
    const whole = 'Two ways:\n- **Sunset on Welcome:** see `sun` and [the guide](https://example.com/guide).\n- **Second:** *soon*';
    for (let end = 1; end <= whole.length; end++) {
      const words = html(whole.slice(0, end), true).replace(/<[^>]*>/g, '');
      expect(words, whole.slice(0, end)).not.toMatch(/\*\*|`|\]\(|\[/);
    }
    expect(closeOpenMarks('```js\nconst a')).toBe('```js\nconst a\n```');
  });
});
