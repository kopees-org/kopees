import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FLOW_TEMPLATES } from '@kopees/mcp/templates';
import { STAGE_APPS } from './apps';

const picture = (name: string) => join(import.meta.dirname, '../public/screens', `${name}.webp`);

describe('security.txt', () => {
  it('has a date that isn’t over within a month', () => {
    const text = readFileSync(new URL('../public/.well-known/security.txt', import.meta.url), 'utf8');
    const expires = Date.parse(/^Expires: (.+)$/m.exec(text)?.[1] ?? '');
    expect(expires, 'Set a new Expires date, at most a year ahead').toBeGreaterThan(Date.now() + 30 * 86_400_000);
  });
});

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
