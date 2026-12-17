import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BlockSchema, DEMO_FLOW, type Flow } from '@kopees/core';
import {
  AddElementModal,
  ELEMENT_QUICK_PRESETS,
  PLACEMENT_PRESETS,
  createBlockByKind,
  createPresetBlock,
} from './AddElementModal';
import { getDevicePreset } from './devices';
import { Inspector } from './Inspector';
import { PhonePreview } from './PhonePreview';

describe('@kopees/studio composable interactive controls & screen region slots', () => {
  it('creates valid BlockSchema blocks with accurate slot & layout for all 6 placement regions and quick presets', () => {
    for (const preset of PLACEMENT_PRESETS) {
      const iconBlock = createBlockByKind('icon', preset.id);
      const switchBlock = createBlockByKind('switch', preset.id);
      const btnBlock = createBlockByKind('button', preset.id);

      expect(BlockSchema.safeParse(iconBlock).success).toBe(true);
      expect(BlockSchema.safeParse(switchBlock).success).toBe(true);
      expect(BlockSchema.safeParse(btnBlock).success).toBe(true);

      expect(iconBlock.slot).toBe(preset.slot);
      expect(switchBlock.slot).toBe(preset.slot);
      expect(btnBlock.slot).toBe(preset.slot);

      if (preset.id === 'body_top') {
        expect(switchBlock.layout?.verticalAlign).toBe('top');
      } else if (preset.id === 'body_center') {
        expect(switchBlock.layout?.verticalAlign).toBe('center');
      } else if (preset.id === 'body_bottom') {
        expect(switchBlock.layout?.verticalAlign).toBe('bottom');
      } else if (preset.id === 'header') {
        expect(switchBlock.type === 'switch' ? switchBlock.compact : false).toBe(true);
      }
    }

    for (const qp of ELEMENT_QUICK_PRESETS) {
      const b = createPresetBlock(qp.id, qp.recommendedPlacement);
      expect(BlockSchema.safeParse(b).success).toBe(true);
    }
  });

  it('renders the placement region selector, Dummy Phone preview with highlighted target zone, quick controls, Icon Button, and Toggle Switch in AddElementModal', () => {
    const html = renderToStaticMarkup(
      <AddElementModal
        open={true}
        defaultPlacement="body_center"
        onClose={() => {}}
        onSelect={() => {}}
      />,
    );

    expect(html).toContain('Insert Region');
    expect(html).toContain('Placement Preview');
    expect(html).toContain('dummy-phone-bezel');
    expect(html).toContain('data-preview-zone="header"');
    expect(html).toContain('data-preview-zone="body_top"');
    expect(html).toContain('data-preview-zone="body_flow"');
    expect(html).toContain('data-preview-zone="body_center" aria-pressed="true"');
    expect(html).toContain('dummy-center-crosshair');
    expect(html).toContain('data-preview-zone="body_bottom"');
    expect(html).toContain('data-preview-zone="footer"');
    expect(html).toContain('Theme Toggle Icon');
    expect(html).toContain('Dark / Light Switch');
    expect(html).toContain('Skip Button');
    expect(html).toContain('Icon Button');
    expect(html).toContain('Toggle Switch');
  });

  it('renders header, body, and footer slot blocks into their respective PhonePreview DOM regions (even when hideCta is true)', () => {
    const headerIcon = createPresetBlock('theme_icon', 'header');
    const centerSwitch = createPresetBlock('theme_switch', 'body_center');
    const footerSkip = createPresetBlock('skip_button', 'footer');

    const flow: Flow = {
      ...structuredClone(DEMO_FLOW),
      screens: [
        {
          ...structuredClone(DEMO_FLOW.screens[0]!),
          hideCta: true,
          blocks: [headerIcon, centerSwitch, footerSkip],
        },
        ...DEMO_FLOW.screens.slice(1),
      ],
    };

    const html = renderToStaticMarkup(
      <PhonePreview
        flow={flow}
        device={getDevicePreset('iphone-16')}
        scale={0.7}
        selectedScreenId={flow.screens[0]!.id}
        interactive={true}
        resetSignal={0}
        colorMode="dark"
      />,
    );

    // Slice rendered HTML by data-slot markers to verify strict region placement
    const headerStart = html.indexOf('data-slot="header"');
    const bodyStart = html.indexOf('data-slot="body"');
    const footerStart = html.indexOf('data-slot="footer"');

    expect(headerStart).toBeGreaterThan(-1);
    expect(bodyStart).toBeGreaterThan(headerStart);
    expect(footerStart).toBeGreaterThan(bodyStart);

    const headerChunk = html.slice(headerStart, bodyStart);
    const bodyChunk = html.slice(bodyStart, footerStart);
    const footerChunk = html.slice(footerStart);

    expect(headerChunk).toContain('blk-icon-btn');
    expect(headerChunk).toContain('aria-label="Theme"');

    expect(bodyChunk).toContain('blk-switch-card');
    expect(bodyChunk).toContain('Dark Mode');

    expect(footerChunk).toContain('blk-action-btn');
    expect(footerChunk).toContain('Skip');
  });

  it('renders Screen Region switcher and Icon / Switch / Action Button editors in Inspector', () => {
    const headerIcon = createPresetBlock('theme_icon', 'header');
    const bodySwitch = createPresetBlock('theme_switch', 'body_flow');
    const footerBtn = createPresetBlock('skip_button', 'footer');
    const screen = {
      ...structuredClone(DEMO_FLOW.screens[0]!),
      blocks: [headerIcon, bodySwitch, footerBtn],
    };
    const flow: Flow = {
      ...structuredClone(DEMO_FLOW),
      screens: [screen, ...DEMO_FLOW.screens.slice(1)],
    };
    const noop = () => {};

    const iconInspector = renderToStaticMarkup(
      <Inspector
        flow={flow}
        screen={screen}
        tab="design"
        selection={{ kind: 'block', blockId: headerIcon.id }}
        colorMode="dark"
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
    expect(iconInspector).toContain('Screen Region');
    expect(iconInspector).toContain('Toggle Light / Dark Mode');
    expect(iconInspector).toContain('Icon Glyph');

    const switchInspector = renderToStaticMarkup(
      <Inspector
        flow={flow}
        screen={screen}
        tab="design"
        selection={{ kind: 'block', blockId: bodySwitch.id }}
        colorMode="dark"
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
    expect(switchInspector).toContain('Switch Behavior');
    expect(switchInspector).toContain('Compact Pill Style');

    const btnInspector = renderToStaticMarkup(
      <Inspector
        flow={flow}
        screen={screen}
        tab="design"
        selection={{ kind: 'block', blockId: footerBtn.id }}
        colorMode="dark"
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
    expect(btnInspector).toContain('Leading Icon');
    expect(btnInspector).toContain('Toggle Light / Dark Mode');
    expect(btnInspector).toContain('Skip Screen');
  });

  it('renders per-element animations in PhonePreview and contextual Element Animation controls + Auto-Stagger timeline in Inspector', () => {
    const mediaBlock = createBlockByKind('media', 'body_flow');
    mediaBlock.layout = {
      horizontalAlign: 'center',
      verticalAlign: 'flow',
      offsetX: 0,
      offsetY: 0,
      widthMode: 'fill',
      paddingX: 0,
      paddingY: 0,
      opacity: 100,
      effect: 'none',
      animation: {
        entrance: 'pop',
        durationMs: 460,
        delayMs: 80,
        easing: 'spring',
        loop: 'float',
        tapEffect: 'none',
      },
    };
    const actionBtn = createPresetBlock('skip_button', 'footer');
    actionBtn.layout = {
      horizontalAlign: 'center',
      verticalAlign: 'flow',
      offsetX: 0,
      offsetY: 0,
      widthMode: 'fill',
      paddingX: 0,
      paddingY: 0,
      opacity: 100,
      effect: 'none',
      animation: {
        entrance: 'slide_up',
        durationMs: 360,
        delayMs: 180,
        easing: 'ease_out',
        loop: 'pulse',
        tapEffect: 'bounce',
      },
    };

    const screen = {
      ...structuredClone(DEMO_FLOW.screens[0]!),
      hideCta: false,
      ctaStyle: {
        horizontalAlign: 'center' as const,
        offsetX: 0,
        offsetY: 0,
        widthMode: 'fill' as const,
        heightPx: 52,
        opacity: 100,
        effect: 'drop_shadow' as const,
        animation: {
          entrance: 'blur_in' as const,
          durationMs: 400,
          delayMs: 240,
          easing: 'ease_out' as const,
          loop: 'none' as const,
          tapEffect: 'glow' as const,
        },
      },
      blocks: [mediaBlock, actionBtn],
    };
    const flow: Flow = {
      ...structuredClone(DEMO_FLOW),
      screens: [screen, ...DEMO_FLOW.screens.slice(1)],
    };

    const previewHtml = renderToStaticMarkup(
      <PhonePreview
        flow={flow}
        device={getDevicePreset('iphone-16')}
        scale={0.7}
        selectedScreenId={screen.id}
        interactive={true}
        resetSignal={0}
        animationReplayKey={1}
        colorMode="dark"
      />,
    );

    expect(previewHtml).toContain('el-enter-pop');
    expect(previewHtml).toContain('el-loop-float');
    expect(previewHtml).toContain('el-enter-slide_up');
    expect(previewHtml).toContain('el-loop-pulse');
    expect(previewHtml).toContain('el-tap-bounce');
    expect(previewHtml).toContain('el-enter-blur_in');
    expect(previewHtml).toContain('el-tap-glow');
    expect(previewHtml).toContain('animation-delay:80ms');

    const noop = () => {};
    // Media block gets visual-relevant presets (Pop + Float, Blur Reveal)
    const mediaDesignHtml = renderToStaticMarkup(
      <Inspector
        flow={flow}
        screen={screen}
        tab="design"
        selection={{ kind: 'block', blockId: mediaBlock.id }}
        colorMode="dark"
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
        onReplayAnimations={noop}
      />,
    );
    expect(mediaDesignHtml).toContain('Element Animation');
    expect(mediaDesignHtml).toContain('Pop + Float');
    expect(mediaDesignHtml).toContain('Blur Reveal');
    expect(mediaDesignHtml).toContain('Replay');

    // Prototype tab shows both Selected Element Motion & Element Motion Timeline + Auto-Stagger
    const protoHtml = renderToStaticMarkup(
      <Inspector
        flow={flow}
        screen={screen}
        tab="prototype"
        selection={{ kind: 'block', blockId: actionBtn.id }}
        colorMode="dark"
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
        onReplayAnimations={noop}
      />,
    );
    expect(protoHtml).toContain('Element Animation');
    expect(protoHtml).toContain('Press Effect');
    expect(protoHtml).toContain('Element Motion Timeline');
    expect(protoHtml).toContain('Auto-Stagger');
    expect(protoHtml).toContain('pop · +80ms · float');
  });
});
