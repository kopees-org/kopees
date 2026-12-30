import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CanvasViewBar } from './CanvasViewBar';
import { matchShortcut } from './shortcuts';
import { PAGE_SHORTCUTS } from './route';

const render = (canvasView: 'single' | 'map', colorMode: 'light' | 'dark' = 'dark') =>
  renderToStaticMarkup(
    <CanvasViewBar
      canvasView={canvasView}
      onCanvasViewChange={() => {}}
      colorMode={colorMode}
      onColorModeChange={() => {}}
      showGrid
      onShowGridChange={() => {}}
      zoom={0.64}
      zoomMin={0.45}
      zoomMax={1}
      onZoomBy={() => {}}
      onZoomReset={() => {}}
    />,
  );

describe('Canvas view bar', () => {
  it('is a labelled toolbar with the current layout pressed', () => {
    const html = render('single');
    expect(html).toContain('role="toolbar"');
    expect(html).toMatch(/aria-pressed="true"[^>]*title="Device/);
    expect(html).toContain('64%, reset zoom to fit');
    expect(html).toMatch(/aria-label="Grid while moving elements" aria-pressed="true"/);
    expect(render('map')).not.toContain('Grid while moving elements');
  });

  it('hides zoom on the flow map, which has its own', () => {
    expect(render('map')).not.toContain('Zoom in');
  });

  it('offers the other colour mode', () => {
    expect(render('single', 'dark')).toContain('Preview light mode');
    expect(render('single', 'light')).toContain('Preview dark mode');
  });
});

describe('Mode shortcuts', () => {
  const alt = (code: string) => ({ key: '¡', code, metaKey: false, ctrlKey: false, shiftKey: false, altKey: true });

  it('keeps the fixed ⌥ numbers: Editor 1, Integrations 4', () => {
    expect(PAGE_SHORTCUTS.studio).toBe('alt+1');
    expect(PAGE_SHORTCUTS.integrations).toBe('alt+4');
  });

  it('matches ⌥1 by physical key even when macOS types a symbol', () => {
    expect(matchShortcut(alt('Digit1'), 'alt+1', true)).toBe(true);
    expect(matchShortcut(alt('Digit4'), 'alt+1', true)).toBe(false);
  });
});
