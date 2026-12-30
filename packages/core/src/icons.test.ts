import { describe, expect, it } from 'vitest';
import { FlowSchema, IconBlockSchema, VectorIconNameSchema, builtInLike, resolveBlockForMode, type Block } from './index.js';
import { ICON_LIBRARIES, findIcons, iconPath, iconSourceUrl, iconSvg, listedIcon, readIconAddress } from './iconList.js';

const address = 'https://api.example.com/v1/icons/phosphor@2.1.1/bold/heart/shape.png';

describe('iconUrl', () => {
  it('leaves older icons and buttons as they were', () => {
    const block = IconBlockSchema.parse({ id: 'i', type: 'icon', icon: 'bell' });
    expect(block).not.toHaveProperty('iconUrl');
    expect(block.icon).toBe('bell');
  });

  it('can differ between light and dark mode', () => {
    const flow = FlowSchema.parse({
      id: 'f', placement: 'p', name: 'F', entryScreenId: 'one',
      screens: [{ id: 'one', name: 'One', blocks: [{ id: 'b', type: 'button', label: 'Go', icon: 'heart', iconUrl: address, modes: { dark: { iconUrl: null } } }] }],
    });
    const shown = (mode: 'light' | 'dark') => (resolveBlockForMode(flow.screens[0]!.blocks[0]!, mode) as Block & { iconUrl?: string }).iconUrl;
    expect(shown('light')).toBe(address);
    expect(shown('dark')).toBeUndefined();
  });
});

describe('the icon list', () => {
  it('has every library in every style', () => {
    for (const library of ICON_LIBRARIES) for (const style of library.styles) expect(findIcons({ library: library.id, style: style.id }).length).toBeGreaterThan(1000);
  });

  it('opens with well-known icons', () => {
    for (const library of ICON_LIBRARIES) expect(findIcons({ library: library.id })[0]).toMatch(/^(heart|favorite)$/);
  });

  it.each(['heart', 'bell', 'home', 'user', 'lock', 'workout', 'sleep', 'streak'])('finds "%s" in every library', (query) => {
    for (const library of ICON_LIBRARIES) expect(findIcons({ library: library.id, query }).length).toBeGreaterThan(0);
  });

  it('puts the closest name first', () => {
    expect(findIcons({ library: 'phosphor', query: 'heart' })[0]).toBe('heart');
    expect(findIcons({ library: 'material', query: 'heart' })[0]).toBe('favorite');
    expect(findIcons({ library: 'lucide', query: 'arrow right' })[0]).toBe('arrow-right');
    expect(findIcons({ library: 'lucide', query: 'zzzz' })).toEqual([]);
    // The icons a word names come first, and others that fit follow.
    const workout = findIcons({ library: 'phosphor', query: 'workout' });
    expect(workout[0]).toBe('barbell');
    expect(workout).toContain('person-simple-run');
  });

  it('knows which Tabler icons are filled', () => {
    expect(listedIcon({ library: 'tabler', style: 'filled', name: 'heart' })).toBeDefined();
    expect(listedIcon({ library: 'tabler', style: 'filled', name: 'heart-code' })).toBeUndefined();
    expect(listedIcon({ library: 'tabler', style: 'outline', name: 'heart-code' })).toBeDefined();
  });
});

describe('icon addresses', () => {
  it('can be read back', () => {
    for (const { id, styles } of ICON_LIBRARIES) {
      for (const { id: style } of styles) {
        const ref = { library: id, style, name: findIcons({ library: id, style })[0]! };
        expect(readIconAddress(`https://api.example.com${iconPath(ref)}`)).toMatchObject(ref);
        expect(readIconAddress(iconPath(ref, '#22c55e'))).toMatchObject({ ...ref, color: '22C55E' });
      }
    }
    expect(iconPath({ library: 'lucide', style: 'line', name: 'heart' }, '#abc')).toMatch(/\/AABBCC\.png$/);
  });

  it.each([
    '/v1/icons/phosphor@2.1.1/bold/../../x/shape.png',
    '/v1/icons/phosphor@latest/bold/heart/shape.png',
    '/v1/icons/unknown@1.0.0/bold/heart/shape.png',
    '/v1/icons/phosphor@2.1.1/wide/heart/shape.png',
    '/v1/icons/phosphor@2.1.1/bold/heart/red.png',
    'https://example.com/heart.png',
  ])('refuses %s', (url) => expect(readIconAddress(url)).toBeUndefined());

  it('keeps getting an old version of a library', () => {
    expect(iconSourceUrl({ library: 'lucide', style: 'line', name: 'heart', version: '1.0.0' })).toBe('https://cdn.jsdelivr.net/npm/lucide-static@1.0.0/icons/heart.svg');
    expect(iconSourceUrl({ library: 'material', style: 'rounded-fill', name: 'home' })).toMatch(/\/rounded\/home-fill\.svg$/);
    expect(iconSourceUrl({ library: 'hugeicons', style: 'rounded', name: 'notification-01' })).toMatch(/\/dist\/esm\/Notification01Icon\.js$/);
  });
});

describe('icon drawings', () => {
  it('reads an SVG file', () => {
    const svg = iconSvg('tabler', '<svg width="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" class="x">\n  <path d="M1 2" />\n</svg>', '#FF0000');
    expect(svg).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#FF0000"><path d="M1 2"/></svg>');
  });

  it("reads Hugeicons' files", () => {
    const svg = iconSvg('hugeicons', 'const A = [\n  ["path", { d: "M2 8", stroke: "currentColor", strokeWidth: "1.5", key: "0" }]\n];', '#000000');
    expect(svg).toContain('<path d="M2 8" stroke="#000000" stroke-width="1.5"/>');
  });

  it('drops everything that is not a shape', () => {
    const svg = iconSvg('lucide', '<svg viewBox="0 0 24 24" onload="x()"><script>x()</script><image href="https://example.com/a.png"/><path d="M1 2" onclick="x()" fill="url(#a)"/></svg>', '#000000');
    expect(svg).not.toMatch(/script|image|onload|onclick|url|x\(\)/);
    expect(iconSvg('lucide', 'Not found', '#000000')).toBeUndefined();
  });
});

describe('the built-in icon for older apps', () => {
  it.each([['heart-straight', 'heart'], ['notifications_active', 'bell'], ['house', 'home'], ['arrow-right-01', 'arrow_right'], ['x', 'close'], ['barbell', undefined]])('%s is like %s', (name, icon) => {
    expect(builtInLike(name)).toBe(icon);
    if (icon) expect(VectorIconNameSchema.options).toContain(icon);
  });
});
