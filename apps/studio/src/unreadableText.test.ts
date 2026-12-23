import { describe, expect, it } from 'vitest';
import { DEMO_FLOW, FlowSchema, type Flow } from '@kopees/core';
import { FLOW_TEMPLATES } from '@kopees/mcp/templates';
import { findUnreadableText } from './unreadableText';

const changed = (change: (flow: Flow) => void): Flow => {
  const flow = structuredClone(DEMO_FLOW);
  change(flow);
  return FlowSchema.parse(flow);
};
const quiz = 'distractions_quiz';
const screen = (flow: Flow, id: string) => flow.screens.find((s) => s.id === id)!;

describe('findUnreadableText', () => {
  it('finds nothing in the demo flow and the templates', () => {
    for (const flow of [DEMO_FLOW, ...FLOW_TEMPLATES.map((t) => t.flow)]) expect(findUnreadableText(flow)).toEqual([]);
  });

  it('finds white text on a white theme, only in that mode', () => {
    const found = findUnreadableText(changed((f) => (f.themes!.light!.textPrimary = '#ffffff')));
    expect(new Set(found.map((t) => t.mode))).toEqual(new Set(['light']));
    // The question, and the answers on their cards.
    expect(found.filter((t) => t.screenId === quiz).map((t) => t.text)).toEqual(['What breaks your focus most often?', 'Social feeds & short videos']);
  });

  it('finds an element with its own color, and the button', () => {
    const found = findUnreadableText(
      changed((f) => {
        const s = screen(f, quiz);
        Object.assign(s.blocks[0]!, { textColor: '#000000' });
        s.ctaStyle = { ...s.ctaStyle!, backgroundColor: '#FFFFFF', textColor: '#FFFFFF' };
      }),
    );
    expect(found.map((t) => [t.mode, t.blockId, t.text])).toEqual([
      ['light', null, 'Continue'],
      ['dark', 'dist_title', 'What breaks your focus most often?'],
      ['dark', null, 'Continue'],
    ]);
  });

  it('leaves text on photos, and on gradients where it partly shows', () => {
    const photo = changed((f) => {
      const s = screen(f, quiz);
      Object.assign(s.blocks[0]!, { textColor: '#FFFFFF' });
      s.backgroundMedia = { media: { kind: 'image_url', url: 'https://example.com/a.jpg' }, overlayOpacity: 50, blurPx: 0 } as never;
    });
    expect(findUnreadableText(photo)).toEqual([]);
    const gradient = changed((f) => {
      const s = screen(f, quiz);
      Object.assign(s.blocks[0]!, { textColor: '#FFFFFF' });
      s.backgroundFill = { kind: 'linear', angle: 180, stops: [{ id: 'a', color: '#FFFFFF', position: 0, opacity: 100 }, { id: 'b', color: '#111111', position: 100, opacity: 100 }] };
    });
    expect(findUnreadableText(gradient).filter((t) => t.blockId === 'dist_title')).toEqual([]);
  });
});
