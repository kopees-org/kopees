import { memo, type ReactNode } from 'react';
import { lexer, type Token, type Tokens } from 'marked';

/**
 * An agent's reply, which is written in Markdown. It's drawn as elements, never as HTML: a reply can
 * repeat text from an attached file, so HTML in it stays text and pictures are links.
 */
export const ReplyText = memo(function ReplyText({ text, streaming = false }: { text: string; streaming?: boolean }) {
  return <div className="agent-msg agent-reply">{draw(lexer(streaming ? closeOpenMarks(text) : text, { gfm: true, breaks: true }))}</div>;
});

/** Hides marks that are still being written, so `**Sun` is bold at once and doesn't show its stars first. */
export function closeOpenMarks(text: string): string {
  const fences = text.match(/^ {0,3}```/gm)?.length ?? 0;
  if (fences % 2 === 1) return `${text}\n\`\`\``;
  const start = text.lastIndexOf('\n') + 1;
  // A list item or link that has only its first marks says nothing yet.
  let line = text.slice(start).replace(/^\s*(?:[-*+]|\d+[.)]|#+)?\s*\*{0,2}$/, '').replace(/\[([^\]]*)(?:\](?:\([^)]*)?)?$/, '$1');
  if ((line.match(/`/g)?.length ?? 0) % 2 === 1) line = line.endsWith('`') ? line.slice(0, -1) : `${line}\``;
  else if ((line.match(/\*\*/g)?.length ?? 0) % 2 === 1) line = /\*\*\s*$/.test(line) ? line.replace(/\*\*\s*$/, '') : `${line.replace(/\*$/, '').trimEnd()}**`;
  return text.slice(0, start) + line;
}

/** Only addresses that open a page or an email. */
function safeHref(href: string): string | undefined {
  try {
    return ['https:', 'http:', 'mailto:'].includes(new URL(href).protocol) ? href : undefined;
  } catch {
    return undefined;
  }
}

const link = (href: string, content: ReactNode, key: number) =>
  safeHref(href) ? (
    <a key={key} href={safeHref(href)} target="_blank" rel="noopener noreferrer">
      {content}
    </a>
  ) : (
    <span key={key}>{content}</span>
  );

/** The parser leaves `&amp;` and the like in text as they are; a browser would read them. */
const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': '\u00a0' };
const plain = (text: string) => text.replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (found) => ENTITIES[found] ?? found);

function draw(tokens: Token[] | undefined): ReactNode[] {
  return (tokens ?? []).map((each, key) => {
    const token = each as Tokens.Generic;
    const inside = () => (token.tokens ? draw(token.tokens) : plain(token.text ?? token.raw));
    switch (token.type) {
      case 'space':
      case 'def':
        return null;
      case 'paragraph':
        return <p key={key}>{inside()}</p>;
      case 'heading':
        // Not a real heading: the panel's own headings stay the page's outline.
        return (
          <p key={key} className="agent-reply-title">
            {inside()}
          </p>
        );
      case 'list': {
        const { ordered, start, items } = token as Tokens.List;
        const rows = items.map((item, i) => (
          <li key={i}>
            {item.task && (item.checked ? '☑ ' : '☐ ')}
            {draw(item.tokens.filter((t) => t.type !== 'checkbox'))}
          </li>
        ));
        return ordered ? (
          <ol key={key} start={Number(start) || 1}>
            {rows}
          </ol>
        ) : (
          <ul key={key}>{rows}</ul>
        );
      }
      case 'blockquote':
        return <blockquote key={key}>{inside()}</blockquote>;
      case 'code':
        return (
          <pre key={key} tabIndex={0}>
            <code>{token.text}</code>
          </pre>
        );
      case 'hr':
        return <hr key={key} />;
      case 'table': {
        const { header, rows } = token as Tokens.Table;
        return (
          <div key={key} className="agent-reply-table" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  {header.map((cell, i) => (
                    <th key={i}>{draw(cell.tokens)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, r) => (
                  <tr key={r}>
                    {row.map((cell, i) => (
                      <td key={i}>{draw(cell.tokens)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      case 'strong':
        return <strong key={key}>{inside()}</strong>;
      case 'em':
        return <em key={key}>{inside()}</em>;
      case 'del':
        return <del key={key}>{inside()}</del>;
      case 'codespan':
        return <code key={key}>{token.text}</code>;
      case 'br':
        return <br key={key} />;
      case 'link':
        return link(token.href, inside(), key);
      case 'image':
        return link(token.href, token.text || 'Picture', key);
      case 'escape':
        return token.text;
      case 'text':
        return <span key={key}>{inside()}</span>;
      default:
        return <span key={key}>{token.raw}</span>;
    }
  });
}
