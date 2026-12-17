import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  DEMO_FLOW,
  applyScreenDiffToMode,
  resolveScreenForMode,
  type Flow,
} from '@kopees/core';
import { getDevicePreset } from './devices';
import { Inspector } from './Inspector';
import { PhonePreview } from './PhonePreview';

function buildFlowWithModeOverrides(): Flow {
  const baseScreen = structuredClone(DEMO_FLOW.screens[0]!);
  const headingIdx = baseScreen.blocks.findIndex((b) => b.type === 'heading');

  // Light Mode screen + element overrides
  const prevLight = resolveScreenForMode(baseScreen, 'light');
  const nextLight = structuredClone(prevLight);
  nextLight.backgroundFill = { kind: 'solid', color: '#FFFBF5' };
  nextLight.ctaLabel = 'Daylight Continue';
  nextLight.ctaStyle = {
    horizontalAlign: 'center',
    offsetX: 0,
    offsetY: 0,
    widthMode: 'fill',
    heightPx: 52,
    opacity: 100,
    effect: 'drop_shadow',
    backgroundColor: '#111827',
    textColor: '#FFFFFF',
  };
  const lightHeading = nextLight.blocks[headingIdx]!;
  if (lightHeading.type === 'heading') {
    lightHeading.text = 'Bright Morning Focus';
    lightHeading.textColor = '#0F172A';
  }
  const withLight = applyScreenDiffToMode(baseScreen, prevLight, nextLight, 'light');

  // Dark Mode screen + element overrides
  const prevDark = resolveScreenForMode(withLight, 'dark');
  const nextDark = structuredClone(prevDark);
  nextDark.backgroundFill = { kind: 'solid', color: '#090909' };
  nextDark.ctaLabel = 'Midnight Continue';
  const darkHeading = nextDark.blocks[headingIdx]!;
  if (darkHeading.type === 'heading') {
    darkHeading.text = 'Deep Night Focus';
    darkHeading.textColor = '#F8FAFC';
  }
  const withBoth = applyScreenDiffToMode(withLight, prevDark, nextDark, 'dark');

  return {
    ...DEMO_FLOW,
    screens: [withBoth, ...DEMO_FLOW.screens.slice(1)],
  };
}

describe('@kopees/studio Light Mode / Dark Mode editing UI', () => {
  it('renders distinct Light Mode and Dark Mode screen and element values in PhonePreview', () => {
    const flow = buildFlowWithModeOverrides();
    const device = getDevicePreset('iphone-16');

    const lightHtml = renderToStaticMarkup(
      <PhonePreview
        flow={flow}
        device={device}
        scale={0.64}
        colorMode="light"
        editModeScope="light"
        selectedScreenId={flow.entryScreenId}
        interactive={false}
        resetSignal={0}
      />,
    );

    expect(lightHtml).toContain('Bright Morning Focus');
    expect(lightHtml).toContain('Daylight Continue');
    expect(lightHtml).toContain('#FFFBF5');
    expect(lightHtml).not.toContain('Deep Night Focus');

    const darkHtml = renderToStaticMarkup(
      <PhonePreview
        flow={flow}
        device={device}
        scale={0.64}
        colorMode="dark"
        editModeScope="dark"
        selectedScreenId={flow.entryScreenId}
        interactive={false}
        resetSignal={0}
      />,
    );

    expect(darkHtml).toContain('Deep Night Focus');
    expect(darkHtml).toContain('Midnight Continue');
    expect(darkHtml).toContain('#090909');
    expect(darkHtml).not.toContain('Bright Morning Focus');
  });

  it('renders Inspector Light/Dark mode controls, override counts, Screen Canvas Fill, CTA colors, and Theme mode switcher', () => {
    const flow = buildFlowWithModeOverrides();
    const screen = flow.screens[0]!;
    const heading = screen.blocks.find((b) => b.type === 'heading')!;
    const noop = () => {};

    // Frame selection in Light Mode
    const frameLightHtml = renderToStaticMarkup(
      <Inspector
        flow={flow}
        screen={screen}
        tab="design"
        selection={{ kind: 'frame' }}
        colorMode="light"
        editModeScope="light"
        onChangeColorMode={noop}
        onChangeEditModeScope={noop}
        onSelectTarget={noop}
        onChangeTab={noop}
        onUpdateScreen={noop}
        onResetModeOverrides={noop}
        onCopyModeOverrides={noop}
        onUpdateTheme={noop}
        onAutoDeriveOppositeTheme={noop}
        onMoveBlock={noop}
        onDuplicateBlock={noop}
        onDeleteBlock={noop}
        onOpenAddElement={noop}
      />,
    );
    expect(frameLightHtml).toContain('Editing <strong>Light Mode</strong>');
    expect(frameLightHtml).toContain('Screen Canvas Fill');
    expect(frameLightHtml).toContain('#FFFBF5');
    expect(frameLightHtml).toContain('Copy Dark');

    // Heading element selection in Dark Mode
    const headingDarkHtml = renderToStaticMarkup(
      <Inspector
        flow={flow}
        screen={screen}
        tab="design"
        selection={{ kind: 'block', blockId: heading.id }}
        colorMode="dark"
        editModeScope="dark"
        onChangeColorMode={noop}
        onChangeEditModeScope={noop}
        onSelectTarget={noop}
        onChangeTab={noop}
        onUpdateScreen={noop}
        onResetModeOverrides={noop}
        onCopyModeOverrides={noop}
        onUpdateTheme={noop}
        onAutoDeriveOppositeTheme={noop}
        onMoveBlock={noop}
        onDuplicateBlock={noop}
        onDeleteBlock={noop}
        onOpenAddElement={noop}
      />,
    );
    expect(headingDarkHtml).toContain('Editing <strong>Dark Mode</strong>');
    expect(headingDarkHtml).toContain('Deep Night Focus');
    expect(headingDarkHtml).toContain('Copy Light');

    // Theme tab switcher
    const themeHtml = renderToStaticMarkup(
      <Inspector
        flow={flow}
        screen={screen}
        tab="theme"
        selection={{ kind: 'frame' }}
        colorMode="light"
        editModeScope="both"
        onChangeColorMode={noop}
        onChangeEditModeScope={noop}
        onSelectTarget={noop}
        onChangeTab={noop}
        onUpdateScreen={noop}
        onResetModeOverrides={noop}
        onCopyModeOverrides={noop}
        onUpdateTheme={noop}
        onAutoDeriveOppositeTheme={noop}
        onMoveBlock={noop}
        onDuplicateBlock={noop}
        onDeleteBlock={noop}
        onOpenAddElement={noop}
      />,
    );
    expect(themeHtml).toContain('Theme Appearance Mode');
    expect(themeHtml).toContain('Light Mode');
    expect(themeHtml).toContain('Dark Mode');
    expect(themeHtml).toContain('Auto from Dark');
  });
});
