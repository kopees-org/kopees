import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FLOW_TEMPLATES } from '@kopees/mcp/templates';
import { STAGE_APPS } from './apps';

const picture = (name: string) => join(import.meta.dirname, '../public/screens', `${name}.webp`);

describe('Landing page apps', () => {
  it('shows every template once', () => {
    expect(STAGE_APPS.map((a) => `tpl_${a.key}`).sort()).toEqual(FLOW_TEMPLATES.map((t) => t.flow.id).sort());
  });

  it.each(STAGE_APPS)('$name shows screens that exist and have a picture', ({ key, around }) => {
    const screens = FLOW_TEMPLATES.find((t) => t.flow.id === `tpl_${key}`)!.flow.screens.map((s) => s.id);
    for (const id of ['welcome', ...around]) {
      expect(screens).toContain(id);
      expect(existsSync(picture(`${key}-${id}`))).toBe(true);
    }
  });
});
