import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FigSection } from './FigSection';

describe('FigSection', () => {
  it('renders an open disclosure with its actions and body', () => {
    const html = renderToStaticMarkup(
      <FigSection id="t" title="Position" actions={<button type="button">Reset</button>}>
        <p>body</p>
      </FigSection>,
    );
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('Reset');
    expect(html).toContain('<p>body</p>');
  });

  it('shows only the title and a labelled + when empty', () => {
    const html = renderToStaticMarkup(
      <FigSection id="t" title="Animation" empty addLabel="Add element animation">
        <p>body</p>
      </FigSection>,
    );
    expect(html).toContain('aria-label="Add element animation"');
    expect(html).not.toContain('<p>body</p>');
    expect(html).not.toContain('aria-expanded');
  });
});
