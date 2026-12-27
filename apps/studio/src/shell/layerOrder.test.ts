import { describe, expect, it } from 'vitest';
import { elementLayer, type Block } from '@kopees/core';
import { layerRoom, moveLayer, PLAIN_LAYOUT, type LayerMove } from './layerOrder';

const block = (id: string, layout?: Partial<NonNullable<Block['layout']>>, slot?: Block['slot']): Block =>
  ({ id, type: 'badge', text: id, align: 'center', slot, ...(layout ? { layout: { ...PLAIN_LAYOUT, ...layout } } : {}) }) as Block;

/** Ids from back to front, the main button as `cta`. */
function order(screen: { blocks: Block[]; hideCta: boolean }, slot = 'body'): string[] {
  const all = screen.blocks.map((b, i) => ({ id: b.id, layer: elementLayer(b), i, slot: b.slot ?? 'body' })).filter((b) => b.slot === slot);
  if (slot === 'footer' && !screen.hideCta) all.push({ id: 'cta', layer: 0, i: 99, slot });
  return all.sort((a, b) => a.layer - b.layer || a.i - b.i).map((b) => b.id);
}

describe('layer order', () => {
  const screen = { hideCta: false, blocks: [block('a'), block('b'), block('c', { offsetX: 4 }), block('d', { verticalAlign: 'top' })] };

  it('moves one step or all the way', () => {
    expect(order(moveLayer(screen, 'a', 'front'))).toEqual(['b', 'c', 'd', 'a']);
    expect(order(moveLayer(screen, 'a', 'forward'))).toEqual(['b', 'a', 'c', 'd']);
    expect(order(moveLayer(screen, 'd', 'backward'))).toEqual(['a', 'b', 'd', 'c']);
    expect(order(moveLayer(screen, 'd', 'back'))).toEqual(['d', 'a', 'b', 'c']);
  });

  it('changes nothing at the ends, and knows it', () => {
    expect(moveLayer(screen, 'd', 'front')).toBe(screen);
    expect(moveLayer(screen, 'a', 'back')).toBe(screen);
    expect(layerRoom(screen, 'a')).toEqual({ forward: true, backward: false });
    expect(layerRoom(screen, 'd')).toEqual({ forward: false, backward: true });
  });

  it('leaves the others alone when there is room', () => {
    const next = moveLayer(screen, 'd', 'back');
    expect(next.blocks.slice(0, 3)).toEqual(screen.blocks.slice(0, 3));
  });

  it('keeps the main button at 0', () => {
    const footer = { hideCta: false, blocks: [block('a', undefined, 'footer'), block('b', undefined, 'footer')] };
    expect(order(moveLayer(footer, 'a', 'forward'), 'footer')).toEqual(['b', 'a', 'cta']);
    expect(order(moveLayer(footer, 'b', 'forward'), 'footer')).toEqual(['a', 'cta', 'b']);
  });

  it('is right after any row of moves', () => {
    const moves: LayerMove[] = ['front', 'forward', 'backward', 'back'];
    let seed = 7;
    const pick = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (const slot of ['body', 'footer'] as const) {
      let s = { hideCta: false, blocks: [block('a', undefined, slot), block('b', { layer: 1000 }, slot), block('c', { offsetY: 2 }, slot), block('d', { layer: -1000 }, slot), block('e', undefined, slot)] };
      for (let i = 0; i < 400; i++) {
        const was = order(s, slot);
        const id = 'abcde'[pick(5)]!;
        const move = moves[pick(4)]!;
        const from = was.indexOf(id);
        const to = Math.max(0, Math.min(was.length - 1, { front: was.length - 1, forward: from + 1, backward: from - 1, back: 0 }[move]));
        const want = was.filter((x) => x !== id);
        want.splice(to, 0, id);
        s = moveLayer(s, id, move);
        expect(order(s, slot)).toEqual(want);
        expect(s.blocks.every((b) => Math.abs(elementLayer(b)) <= 1000)).toBe(true);
      }
    }
  });
});
