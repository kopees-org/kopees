import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as core from './index.js';
import { BlockSchema, FlowSchema } from './schema.js';

const page = readFileSync(new URL('../../../docs/BLOCKS.md', import.meta.url), 'utf8');
/** On every block, and described once at the top of the page. */
const SHARED = ['id', 'type', 'slot', 'layout', 'modes'];
/** Kept so that older flows still open. Not offered for new ones. */
const LEGACY = ['paywall_handoff'];

interface BlockShape {
  shape: Record<string, { value?: string }>;
}
const blocks = (BlockSchema as unknown as { options: BlockShape[] }).options.map(({ shape }) => ({
  type: String(shape.type?.value),
  fields: Object.keys(shape).filter((field) => !SHARED.includes(field)),
}));

/** The table under a block's heading. */
const section = (type: string) => page.split(`\n### ${type}\n`)[1]?.split(/\n##+ /)[0] ?? '';

describe('docs/BLOCKS.md', () => {
  it.each(blocks.filter((b) => !LEGACY.includes(b.type)))('describes $type with all its fields', ({ type, fields }) => {
    const table = section(type).split('\n').filter((line) => line.startsWith('|')).map((line) => line.split('|')[1]).join('\n');
    const described = [...table.matchAll(/`(\w+)`/g)].map((m) => m[1]);
    expect(described.sort()).toEqual([...fields].sort());
  });

  it('has examples that are valid', () => {
    const examples = [...page.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]!) as { screens?: unknown; interactions?: unknown; calculations?: unknown });
    expect(examples.length).toBeGreaterThan(1);
    for (const example of examples) {
      const schema = example.screens || example.calculations ? FlowSchema : example.interactions ? core.ScreenSchema : BlockSchema;
      // An example of a screen shows only the part it's about.
      const whole = example.interactions ? { id: 'one', name: 'One', blocks: [{ id: 'title', type: 'heading', text: 'Hi' }], ...example } : example.calculations ? { ...core.DEMO_FLOW, ...example } : example;
      expect(schema.safeParse(whole).error?.issues ?? []).toEqual([]);
    }
  });

  it('names every built-in picture and sound', () => {
    for (const name of [...core.Icon3DNameSchema.options, ...core.IllustrationNameSchema.options]) expect(page).toContain(`\`${name}\``);
    for (const name of core.SOUND_NAMES) expect(page).toContain(`\`${name}\``);
    expect(core.STICKER_NAMES).toContain('avocado');
  });
});
