import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { resolveFlowForMode, type Block } from '@kopees/core';
import { FLOW_TEMPLATES } from '@kopees/mcp/templates';
import { getDevicePreset } from './devices';
import { Inspector } from './Inspector';
import { PhonePreview } from './PhonePreview';

const noop = () => undefined;
const flowOf = (key: string) => FLOW_TEMPLATES.find((t) => t.key === key)!.flow;

function inspect(key: string, find: (block: Block) => boolean): string {
  const flow = flowOf(key);
  const screen = flow.screens.find((s) => s.blocks.some(find))!;
  return renderToStaticMarkup(
    <Inspector
      flow={flow}
      screen={screen}
      tab="design"
      selection={{ kind: 'block', blockId: screen.blocks.find(find)!.id }}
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
}

describe('templates in the Studio', () => {
  it.each(FLOW_TEMPLATES.map((t) => [t.appName, t.flow] as const))('previews every screen of %s in light and dark', (_name, flow) => {
    for (const mode of ['light', 'dark'] as const) {
      for (const screen of flow.screens) {
        const html = renderToStaticMarkup(
          <PhonePreview flow={resolveFlowForMode(flow, mode)} device={getDevicePreset('iphone-16')} scale={0.5} selectedScreenId={screen.id} interactive resetSignal={0} colorMode={mode} />,
        );
        expect(html.length, `${screen.id} ${mode}`).toBeGreaterThan(500);
        expect(html).not.toMatch(/undefined|NaN|\{\{/);
      }
    }
  });

  it('lets people change a number picker', () => {
    const html = inspect('nutrition', (b) => b.type === 'text_input' && b.picker?.style === 'tall_ruler');
    for (const words of ['Tall ruler', 'Ready-made pickers', 'cm']) expect(html).toContain(words);
  });

  it('says that sample reviews have to be replaced', () => {
    expect(inspect('nutrition', (b) => b.type === 'social_proof')).toMatch(/made.up|sample/i);
  });
});

describe('Card photos', () => {
  it('can be chosen or typed', () => {
    const html = inspect('nutrition', (b) => b.type === 'feature_list' && b.display === 'grid');
    expect(html).toContain('aria-label="Choose Photo for Snap a meal"');
    expect(html).toContain('aria-label="Photo for Snap a meal: address"');
  });
});
