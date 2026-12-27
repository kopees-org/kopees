import { ELEMENT_LAYER_LIMIT, elementLayer, type Block, type ElementLayout, type Screen } from '@kopees/core';

export type LayerMove = 'front' | 'forward' | 'backward' | 'back';

export const LAYER_MOVES: Array<{ move: LayerMove; label: string; shortcut: string }> = [
  { move: 'front', label: 'Bring to front', shortcut: ']' },
  { move: 'forward', label: 'Bring forward', shortcut: 'mod+]' },
  { move: 'backward', label: 'Send backward', shortcut: 'mod+[' },
  { move: 'back', label: 'Send to back', shortcut: '[' },
];

export const PLAIN_LAYOUT: ElementLayout = {
  horizontalAlign: 'center',
  verticalAlign: 'flow',
  offsetX: 0,
  offsetY: 0,
  widthMode: 'fill',
  paddingX: 0,
  paddingY: 0,
  opacity: 100,
  effect: 'none',
};

/** An element of one part of the screen. The main button (`id: null`) always stays at 0. */
interface Item {
  id: string | null;
  index: number;
  layer: number;
}

const inFront = (a: Item, b: Item) => a.layer > b.layer || (a.layer === b.layer && a.index > b.index);

/** The elements that share a part of the screen with this one, from back to front. */
function stackOf(screen: Pick<Screen, 'blocks' | 'hideCta'>, blockId: string): Item[] {
  const slotOf = (b: Block) => b.slot ?? 'body';
  const block = screen.blocks.find((b) => b.id === blockId);
  if (!block) return [];
  const items: Item[] = screen.blocks.flatMap((b, index) => (slotOf(b) === slotOf(block) ? [{ id: b.id, index, layer: elementLayer(b) }] : []));
  if (slotOf(block) === 'footer' && !screen.hideCta) items.push({ id: null, index: screen.blocks.length, layer: 0 });
  return items.sort((a, b) => (inFront(a, b) ? 1 : -1));
}

/** Whether there is anything in front of the element, and behind it. */
export function layerRoom(screen: Pick<Screen, 'blocks' | 'hideCta'>, blockId: string): { forward: boolean; backward: boolean } {
  const stack = stackOf(screen, blockId);
  const at = stack.findIndex((i) => i.id === blockId);
  return { forward: at >= 0 && at < stack.length - 1, backward: at > 0 };
}

/**
 * Moves an element in front of or behind the others in its part of the screen. Others keep their
 * layer unless there is no number left between them. Gives the same screen when nothing changes.
 */
export function moveLayer<S extends Pick<Screen, 'blocks' | 'hideCta'>>(screen: S, blockId: string, move: LayerMove): S {
  const stack = stackOf(screen, blockId);
  const from = stack.findIndex((i) => i.id === blockId);
  const to = { front: stack.length - 1, forward: from + 1, backward: from - 1, back: 0 }[move];
  if (from < 0 || to === from || to < 0 || to >= stack.length) return screen;

  const item = stack.splice(from, 1)[0]!;
  stack.splice(to, 0, item);
  const below = stack[to - 1];
  const above = stack[to + 1];

  if (!above) item.layer = below!.layer + 1;
  else if (!below) item.layer = above.layer - 1;
  else {
    const between = [below.layer + 1, below.layer, above.layer].find((layer) => {
      const placed = { ...item, layer };
      return inFront(placed, below) && inFront(above, placed);
    });
    if (between !== undefined) item.layer = between;
    else if (stack.slice(to).some((i) => i.id === null)) {
      // The main button can't move up, so the ones below move down.
      item.layer = above.layer - 1;
      for (let i = to - 1; i >= 0 && !inFront(stack[i + 1]!, stack[i]!); i--) stack[i]!.layer = stack[i + 1]!.layer - 1;
    } else {
      item.layer = below.layer + 1;
      for (let i = to + 1; i < stack.length && !inFront(stack[i]!, stack[i - 1]!); i++) stack[i]!.layer = stack[i - 1]!.layer + 1;
    }
  }

  if (stack.some((i) => Math.abs(i.layer) > ELEMENT_LAYER_LIMIT)) {
    // Out of numbers: count again from the main button, or from the back.
    const zero = Math.max(0, stack.findIndex((i) => i.id === null));
    stack.forEach((i, n) => (i.layer = n - zero));
  }

  const layers = new Map(stack.map((i) => [i.id, i.layer]));
  return {
    ...screen,
    blocks: screen.blocks.map((b) => {
      const layer = layers.get(b.id);
      return layer === undefined || layer === elementLayer(b) ? b : { ...b, layout: { ...(b.layout ?? PLAIN_LAYOUT), layer } };
    }),
  };
}
