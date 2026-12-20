import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SHELL_PAGE_LABELS, StudioMenu } from './StudioMenu';

const render = (live: Record<string, boolean>) =>
  renderToStaticMarkup(
    <StudioMenu page="connect" onNavigate={() => {}} live={live} studioTheme="dark" onToggleTheme={() => {}} />,
  );

describe('Studio menu', () => {
  it('names the current page on a closed menu button', () => {
    const html = render({});
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain(`current page ${SHELL_PAGE_LABELS.connect}`);
    expect(html).not.toContain('role="menu"');
  });

  it('renders without a palette entry when no palette handler is given', () => {
    expect(render({})).not.toContain('Quick actions');
  });

  it('shows a live dot only when a page has a live signal', () => {
    expect(render({}).includes('live-dot')).toBe(false);
    expect(render({ connect: true }).includes('live-dot')).toBe(true);
  });
});
