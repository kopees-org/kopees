import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FlowSchema,
  advanceSession,
  createFlowSession,
  inferThemeMode,
  resolveFlowForMode,
  validateFlowGraph,
  type AnswerMap,
  type Flow,
} from '@kopees/core';
import { ART_DRAFTS } from './artTemplates.js';
import { FLOW_TEMPLATES, FLOW_TEMPLATE_KEYS } from './templates.js';

/** Our own pictures, in packages/mcp/art. */
const OUR_ART = /"https:\/\/cdn\.jsdelivr\.net\/gh\/kopees-org\/kopees@main\/packages\/mcp\/art\/([\w-]+\.(?:jpg|webp|png))"/g;
const artOf = (flow: Flow) => new Set([...JSON.stringify(flow).matchAll(OUR_ART)].map((m) => m[1]!));
const ART_FOLDER = join(import.meta.dirname, '../art');
/** Templates led by one picture or by type, instead of stickers. */
const ART_KEYS = new Set<string>(ART_DRAFTS.map((d) => d.key));

/** The only other hosted files a template may use. */
const FREE_PHOTO = /"https:\/\/images\.unsplash\.com\/photo-[\w-]+\?[\w=&]+"/;

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Every screen someone sees with these answers. */
function walk(flow: Flow, answers: AnswerMap): string[] {
  let session = { ...createFlowSession(flow), answers };
  const seen: string[] = [];
  while (!session.completed && seen.length <= flow.screens.length) {
    seen.push(session.currentScreenId);
    session = advanceSession(flow, session);
  }
  expect(session.completed, `${flow.name} never ends`).toBe(true);
  return seen;
}

describe('flow templates', () => {
  it('has sixteen, each with its own key, name and placement', () => {
    expect(FLOW_TEMPLATES.map((t) => t.key)).toEqual([...FLOW_TEMPLATE_KEYS]);
    for (const pick of [(t: (typeof FLOW_TEMPLATES)[number]) => t.key, (t: (typeof FLOW_TEMPLATES)[number]) => t.appName, (t: (typeof FLOW_TEMPLATES)[number]) => t.flow.placement]) {
      expect(new Set(FLOW_TEMPLATES.map(pick)).size).toBe(16);
    }
  });

  it('has photos in some, a chevron in some, and keeps most stickers still', () => {
    const withPhotos = FLOW_TEMPLATES.filter((t) => FREE_PHOTO.test(JSON.stringify(t.flow)));
    expect(withPhotos.length).toBeGreaterThanOrEqual(5);
    expect(withPhotos.length).toBeLessThan(12);
    expect(new Set(FLOW_TEMPLATES.map((t) => t.flow.theme.backStyle))).toEqual(new Set(['round', 'chevron', undefined]));
    const motions = FLOW_TEMPLATES.flatMap((t) => t.flow.screens.flatMap((s) => (s.decor?.items ?? []).map((item) => item.motion ?? s.decor!.motion)));
    expect(motions.filter((m) => m === 'still').length).toBeGreaterThan(motions.filter((m) => m === 'float').length * 2);
  });

  it('has every picture it uses, and uses every picture it has', () => {
    const used = new Set(FLOW_TEMPLATES.flatMap((t) => [...artOf(t.flow)]));
    for (const file of used) expect(existsSync(join(ART_FOLDER, file)), file).toBe(true);
    const files = readdirSync(ART_FOLDER).filter((f) => /\.(jpg|webp|png)$/.test(f));
    expect([...used].sort()).toEqual(files.filter((f) => f.endsWith('.webp')).sort());
    // The JPEG and PNG ones stay for flows made before the pictures were WebP.
    for (const file of files) expect(files).toContain(file.replace(/(jpg|png)$/, 'webp'));
  });

  describe.each(FLOW_TEMPLATES.map((t) => [t.appName, t] as const))('%s', (_name, { key, flow }) => {
    it('is valid and connected, in light and dark', () => {
      expect(FlowSchema.safeParse(flow).success).toBe(true);
      // Sample reviews are the one thing to replace before a template can go live.
      const problems = validateFlowGraph(flow);
      expect(problems.filter((p) => p.code !== 'sample_reviews')).toEqual([]);
      const reviews = flow.screens.flatMap((s) => s.blocks).filter((b) => b.type === 'social_proof');
      expect(problems.length).toBe(reviews.length);
      for (const mode of ['light', 'dark'] as const) expect(inferThemeMode(resolveFlowForMode(flow, mode).theme)).toBe(mode);
    });

    it('is easy to read in light and dark', () => {
      for (const theme of [flow.themes!.light!, flow.themes!.dark!]) {
        const fill = theme.backgroundFill!;
        const backgrounds = fill.kind === 'solid' ? [fill.color] : fill.stops.map((s) => s.color);
        for (const under of [...backgrounds, theme.surface, theme.surfaceActive]) {
          for (const ink of [theme.textPrimary, theme.textSecondary, theme.accent]) {
            expect(contrast(ink, under), `${ink} on ${under}`).toBeGreaterThanOrEqual(4.5);
          }
        }
        expect(contrast(theme.primaryText, theme.primary), 'button').toBeGreaterThanOrEqual(4.5);
      }
      for (const mode of ['light', 'dark'] as const) {
        for (const screen of resolveFlowForMode(flow, mode).screens) {
          const at = `${screen.id} in ${mode}`;
          const fill = screen.backgroundFill;
          const behind = JSON.stringify(screen.backgroundMedia ?? null);
          if (screen.backgroundMedia && !behind.includes('unsplash')) {
            // Our own pictures come in a day and a night version. The color until then is like the picture.
            expect(behind, at).toMatch(OUR_ART);
            expect(behind.includes('-night.webp'), at).toBe(mode === 'dark');
          } else if (screen.backgroundMedia) {
            // White words, a dark color until the photo is there, and enough shade behind them.
            expect(screen.inkColor, at).toBe('#FFFFFF');
            expect(screen.backgroundMedia.overlayOpacity, at).toBeGreaterThanOrEqual(45);
            // A dark button would get lost on the dark photo.
            const button = screen.ctaStyle?.backgroundColor;
            expect(contrast(button!, '#1A1A1A'), `${at}: button`).toBeGreaterThanOrEqual(4.5);
          }
          if (fill?.kind === 'solid') {
            const unders = [fill.color, ...(screen.decor?.pattern && screen.decor.pattern !== 'none' ? [screen.decor.patternColor ?? fill.color] : [])];
            for (const under of unders) expect(contrast(screen.inkColor!, under), `${at}: ${screen.inkColor} on ${under}`).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    });

    it('ends for every answer, and shows every screen to someone', () => {
      const seen = new Set(walk(flow, {}));
      for (const block of flow.screens.flatMap((s) => s.blocks)) {
        if (block.type === 'quiz_single') for (const o of block.options) walk(flow, { [block.answerKey]: o.id }).forEach((id) => seen.add(id));
      }
      expect([...seen].sort()).toEqual(flow.screens.map((s) => s.id).sort());
    });

    it('only uses answers it asks for, always with a fallback', () => {
      const keys = new Map(flow.screens.flatMap((s) => s.blocks).flatMap((b) => ('answerKey' in b && b.answerKey ? [[b.answerKey, b.type] as const] : [])));
      for (const [, path, fallback] of JSON.stringify(flow).matchAll(/\{\{\s*([^}|]+?)\s*(?:\|\s*([^}]*?)\s*)?\}\}/g)) {
        const key = path!.replace('answers.', '').replace('.label', '');
        expect(keys.has(key), path).toBe(true);
        expect(path!.endsWith('.label'), `${path} shows an id`).toBe(keys.get(key)!.startsWith('quiz_'));
        expect(fallback, path).toBeTruthy();
      }
    });

    it('hosts nothing but free photos, and has no paywall or invented proof', () => {
      const json = JSON.stringify(flow).replace(new RegExp(FREE_PHOTO, 'g'), 'PHOTO').replace(OUR_ART, 'ART');
      expect(json).not.toMatch(/https?:|lottie|paywall|free trial|subscri/i);
      expect(json).not.toMatch(/\d+(\.\d+)?\s?[%x×]|\d[\d,]*\+|\d+(,\d{3})+/i);
      for (const block of flow.screens.flatMap((s) => s.blocks)) {
        if (block.type !== 'social_proof') continue;
        expect(block.sample).toBe(true);
        for (const t of block.testimonials) expect(t.author).toMatch(/^Sample: /);
      }
    });

    it('has moving stickers or slides, and more than one background', () => {
      if (ART_KEYS.has(key)) {
        // A strong picture on several screens, or big color.
        const strong = flow.screens.filter((s) => s.backgroundMedia || s.backgroundFill?.kind === 'solid');
        expect(strong.length).toBeGreaterThanOrEqual(2);
        expect(strong.length).toBeLessThan(flow.screens.length);
        return;
      }
      expect(flow.screens.some((s) => s.decor && s.decor.items.length > 2)).toBe(true);
      expect(flow.screens.flatMap((s) => s.blocks).some((b) => (b.type === 'feature_list' || b.type === 'social_proof') && ['carousel', 'marquee', 'columns'].includes(b.display ?? 'list'))).toBe(true);
      expect(new Set(flow.screens.map((s) => (s.backgroundFill?.kind === 'solid' ? s.backgroundFill.color : 'theme'))).size).toBeGreaterThanOrEqual(3);
    });
  });
});
