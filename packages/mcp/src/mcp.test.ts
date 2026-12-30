import { readFileSync } from 'node:fs';
import { MCP_SERVER_VERSION } from './version.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { DEMO_FLOW, advanceSession, createFlowSession } from '@kopees/core';
import {
  InMemoryWorkspaceAdapter,
  MCP_TOOL_CATALOG,
  createKopeesMcpServer,
  executeMcpTool,
} from './index.js';
import { FLOW_TEMPLATE_KEYS } from './templates.js';

describe('@kopees/mcp safe action engine', () => {
  it('reports the version from package.json (scripts/sync-sdk-version.mjs keeps them equal)', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
    expect(MCP_SERVER_VERSION).toBe(pkg.version);
  });

  it('exposes 48 well-typed tools across all Kopees domains', () => {
    expect(MCP_TOOL_CATALOG.length).toBe(48);
    const names = new Set(MCP_TOOL_CATALOG.map((t) => t.name));
    expect(names.size).toBe(MCP_TOOL_CATALOG.length);
  });

  it('supports full screen, layer, design, theme, prototype, sticky note, and code workflows with undo/redo', async () => {
    const adapter = new InMemoryWorkspaceAdapter();

    // 1. Read flow overview
    const overview = await executeMcpTool('get_flow_overview', {}, adapter);
    expect(overview.ok).toBe(true);

    // 2. Apply Theme Preset + Update Tokens + Set Radial Gradient
    const presetRes = await executeMcpTool('apply_theme_preset', { preset: 'spotlight' }, adapter);
    expect(presetRes.ok).toBe(true);
    expect(presetRes.flow?.theme.accent).toBe('#0099FF');

    const tokenRes = await executeMcpTool(
      'update_theme_tokens',
      { radius: 22, cardEffect: 'glass', primary: '#FFFFFF' },
      adapter,
    );
    expect(tokenRes.ok).toBe(true);
    expect(tokenRes.flow?.theme.radius).toBe(22);

    const fillRes = await executeMcpTool(
      'set_theme_background_fill',
      {
        fill: {
          kind: 'linear',
          angle: 145,
          stops: [
            { id: 'a', color: '#111111', position: 0, opacity: 100 },
            { id: 'b', color: '#1E1B4B', position: 100, opacity: 100 },
          ],
        },
      },
      adapter,
    );
    expect(fillRes.ok).toBe(true);
    expect(fillRes.flow?.theme.backgroundFill?.kind).toBe('linear');

    // 3. Add, Update, Duplicate, Reorder & Remove Screen
    const addScreen = await executeMcpTool(
      'add_screen',
      { template: 'comparison', id: 'cmp_custom', name: 'Impact Comparison' },
      adapter,
    );
    expect(addScreen.ok).toBe(true);
    expect(addScreen.flow?.screens.some((s) => s.id === 'cmp_custom')).toBe(true);

    const updateScreen = await executeMcpTool(
      'update_screen',
      { screenId: 'cmp_custom', ctaLabel: 'Unlock Pro →', contentGap: 16 },
      adapter,
    );
    expect(updateScreen.ok).toBe(true);
    expect(updateScreen.flow?.screens.find((s) => s.id === 'cmp_custom')?.ctaLabel).toBe('Unlock Pro →');

    // 4. Add, Update, Layout, Reorder, Duplicate & Remove Composable Elements
    const addEl = await executeMcpTool(
      'add_element',
      {
        screenId: 'cmp_custom',
        kind: 'badge',
        insertAtIndex: 0,
        props: { id: 'agent_badge', text: 'VERIFIED BY MCP', align: 'center' },
      },
      adapter,
    );
    expect(addEl.ok).toBe(true);

    const updateEl = await executeMcpTool(
      'update_element',
      {
        screenId: 'cmp_custom',
        blockId: 'agent_badge',
        updates: { text: 'UPDATED BADGE', textColor: '#FFFFFF', bgColor: '#0099FF' },
      },
      adapter,
    );
    expect(updateEl.ok).toBe(true);

    const layoutEl = await executeMcpTool(
      'update_element_layout',
      {
        screenId: 'cmp_custom',
        blockId: 'agent_badge',
        layout: { verticalAlign: 'top', offsetX: -220, offsetY: 360, opacity: 95 },
      },
      adapter,
    );
    expect(layoutEl.ok).toBe(true);

    const resetLayoutEl = await executeMcpTool(
      'update_element_layout',
      {
        screenId: 'cmp_custom',
        blockId: 'agent_badge',
        resetPosition: true,
      },
      adapter,
    );
    expect(resetLayoutEl.ok).toBe(true);

    const dupEl = await executeMcpTool(
      'duplicate_layer',
      { screenId: 'cmp_custom', blockId: 'agent_badge' },
      adapter,
    );
    expect(dupEl.ok).toBe(true);

    const remEl = await executeMcpTool(
      'remove_layer',
      { screenId: 'cmp_custom', blockId: 'agent_badge' },
      adapter,
    );
    expect(remEl.ok).toBe(true);

    // 5. Prototype Branching, Animation & Deterministic Simulation
    const animRes = await executeMcpTool(
      'set_screen_animation',
      {
        screenId: 'cmp_custom',
        animation: { transition: 'scale', durationMs: 300, easing: 'spring' },
      },
      adapter,
    );
    expect(animRes.ok).toBe(true);

    const transRes = await executeMcpTool(
      'set_screen_transitions',
      {
        screenId: 'goal_quiz',
        transitions: [
          { when: { key: 'goal', op: 'eq', value: 'calm' }, target: 'cmp_custom' },
          { target: '__complete__' },
        ],
      },
      adapter,
    );
    expect(transRes.ok).toBe(true);

    const simRes = await executeMcpTool(
      'simulate_prototype_flow',
      { answers: { goal: 'calm', name: 'Nadia' } },
      adapter,
    );
    expect(simRes.ok).toBe(true);
    const simData = simRes.data as { completed: boolean; path: string[] };
    expect(simData.completed).toBe(true);
    expect(simData.path).toContain('cmp_custom');

    // 6. Sticky Notes & Flow Map Auto-Layout
    const addNote = await executeMcpTool(
      'add_sticky_note',
      { text: 'Review copy contrast on light devices', color: 'yellow' },
      adapter,
    );
    expect(addNote.ok).toBe(true);
    const noteId = (addNote.data as { note: { id: string } }).note.id;

    const updNote = await executeMcpTool(
      'update_sticky_note',
      { noteId, color: 'green', text: 'Contrast verified!' },
      adapter,
    );
    expect(updNote.ok).toBe(true);

    const remNote = await executeMcpTool('remove_sticky_note', { noteId }, adapter);
    expect(remNote.ok).toBe(true);

    const autoLayout = await executeMcpTool('auto_layout_flow_map', {}, adapter);
    expect(autoLayout.ok).toBe(true);

    // 7. Code Generation & Studio UI View
    const codeRes = await executeMcpTool('generate_sdk_code', { format: 'both' }, adapter);
    expect(codeRes.ok).toBe(true);
    expect((codeRes.data as { reactNativeCode: string }).reactNativeCode).toContain('<OnboardingFlow');

    const viewRes = await executeMcpTool(
      'set_studio_view',
      { canvasView: 'map', inspectorTab: 'prototype', platform: 'android' },
      adapter,
    );
    expect(viewRes.ok).toBe(true);
    expect(viewRes.studioState?.canvasView).toBe('map');

    // 8. Undo / Redo & Dangling Transition Cleanup on Remove Screen
    const remScreen = await executeMcpTool('remove_screen', { screenId: 'cmp_custom' }, adapter);
    expect(remScreen.ok).toBe(true);
    expect((remScreen.data as { cleanedTransitions: number }).cleanedTransitions).toBe(1);

    const undoRes = await executeMcpTool('undo_last_change', {}, adapter);
    expect(undoRes.ok).toBe(true);
    expect(undoRes.flow?.screens.some((s) => s.id === 'cmp_custom')).toBe(true);

    const redoRes = await executeMcpTool('redo_last_change', {}, adapter);
    expect(redoRes.ok).toBe(true);
    expect(redoRes.flow?.screens.some((s) => s.id === 'cmp_custom')).toBe(false);
  });

  it('enforces all agent safety guardrails (last screen, last layer, unsafe URLs, unconfirmed OTA publish)', async () => {
    const adapter = new InMemoryWorkspaceAdapter();

    // Load 1-screen blank flow
    const loaded = await executeMcpTool('load_flow_template', { template: 'blank' }, adapter);
    expect(loaded.ok).toBe(true);
    const onlyScreenId = loaded.flow!.screens[0]!.id;

    // 1. Refuse deleting last screen
    const delLastScreen = await executeMcpTool('remove_screen', { screenId: onlyScreenId }, adapter);
    expect(delLastScreen.ok).toBe(false);
    expect(delLastScreen.error).toContain('last remaining screen');

    // 2. Refuse deleting last layer
    const screen = loaded.flow!.screens[0]!;
    for (const block of screen.blocks.slice(1)) {
      const r = await executeMcpTool('remove_layer', { screenId: onlyScreenId, blockId: block.id }, adapter);
      expect(r.ok).toBe(true);
    }
    const delLastLayer = await executeMcpTool(
      'remove_layer',
      { screenId: onlyScreenId, blockId: screen.blocks[0]!.id },
      adapter,
    );
    expect(delLastLayer.ok).toBe(false);
    expect(delLastLayer.error).toContain('last remaining block layer');

    // 3. Refuse dangerous javascript: URL in media element
    const unsafeMedia = await executeMcpTool(
      'add_element',
      {
        screenId: onlyScreenId,
        kind: 'media',
        props: {
          media: {
            kind: 'image_url',
            url: 'javascript:alert(1)',
          },
        },
      },
      adapter,
    );
    expect(unsafeMedia.ok).toBe(false);
    expect(unsafeMedia.error).toContain('Blocked unsafe URL protocol');

    // 4. Refuse unconfirmed OTA publish, allow confirmed OTA publish
    const unconfirmed = await executeMcpTool('publish_flow_ota', { confirm: false }, adapter);
    expect(unconfirmed.ok).toBe(false);
    expect(unconfirmed.error).toContain('confirm: true');

    const confirmed = await executeMcpTool('publish_flow_ota', { confirm: true }, adapter);
    expect(confirmed.ok).toBe(true);
    expect((confirmed.data as { publishedVersion: number }).publishedVersion).toBeGreaterThanOrEqual(2);
  });

  it('speaks full MCP protocol over InMemoryTransport (tools, resources, prompts)', async () => {
    const adapter = new InMemoryWorkspaceAdapter();
    const server = createKopeesMcpServer({ adapter, actorName: 'vitest-mcp-client' });
    const client = new Client({ name: 'vitest-client', version: '1.0.0' });

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    try {
      const tools = await client.listTools();
      expect(tools.tools.length).toBe(48);
      expect(tools.tools.some((t) => t.name === 'apply_theme_preset')).toBe(true);

      const callRes = await client.callTool({
        name: 'apply_theme_preset',
        arguments: { preset: 'emerald_aurora' },
      });
      expect(callRes.isError).toBeFalsy();
      const firstContent = (callRes.content as Array<{ type: string; text: string }>)[0]!;
      expect(firstContent.text).toContain('Emerald Aurora');

      const resources = await client.listResources();
      expect(resources.resources.length).toBe(10);

      const flowRes = await client.readResource({ uri: 'kopees://flow/current' });
      const text = (flowRes.contents[0] as { text: string }).text;
      expect(JSON.parse(text).theme.primary).toBe('#34A863');

      const prompts = await client.listPrompts();
      expect(prompts.prompts.length).toBe(4);

      const promptRes = await client.getPrompt({
        name: 'create-onboarding-flow',
        arguments: { appDescription: 'AI habit coach for runners' },
      });
      expect(promptRes.messages[0]?.content).toBeTruthy();
    } finally {
      await client.close();
      await server.close();
    }
  });

  it('supports Light Mode and Dark Mode editing via MCP tools and enforces URL safety inside mode overrides', async () => {
    const adapter = new InMemoryWorkspaceAdapter();

    // Update Light theme independently of Dark theme
    const lightThemeRes = await executeMcpTool(
      'update_theme_tokens',
      { colorMode: 'light', background: '#FFFDF7', primary: '#111827' },
      adapter,
    );
    expect(lightThemeRes.ok).toBe(true);
    expect(lightThemeRes.flow?.themes?.light?.background).toBe('#FFFDF7');
    expect(lightThemeRes.flow?.themes?.dark?.background).toBe('#1E2220');

    // Update screen backgroundFill and ctaLabel specifically in Light Mode
    const lightScreenRes = await executeMcpTool(
      'update_screen',
      {
        screenId: 'welcome',
        colorMode: 'light',
        ctaLabel: 'Start in Light Mode',
        backgroundFill: { kind: 'solid', color: '#F8FAFC' },
      },
      adapter,
    );
    expect(lightScreenRes.ok).toBe(true);
    const welcome = lightScreenRes.flow?.screens.find((s) => s.id === 'welcome');
    expect(welcome?.ctaLabel).toBe('Get Started');
    expect(welcome?.modes?.light?.ctaLabel).toBe('Start in Light Mode');
    expect(welcome?.modes?.light?.backgroundFill).toEqual({ kind: 'solid', color: '#F8FAFC' });

    // Update element textColor in Dark Mode without affecting Light Mode
    const darkElRes = await executeMcpTool(
      'update_element',
      {
        screenId: 'welcome',
        blockId: 'welcome_title',
        colorMode: 'dark',
        updates: { textColor: '#F8FAFC' },
      },
      adapter,
    );
    expect(darkElRes.ok).toBe(true);
    const titleBlock = darkElRes.flow?.screens
      .find((s) => s.id === 'welcome')
      ?.blocks.find((b) => b.id === 'welcome_title');
    expect(titleBlock?.modes?.dark && 'textColor' in titleBlock.modes.dark ? titleBlock.modes.dark.textColor : '').toBe('#F8FAFC');
    expect(titleBlock?.modes?.light).toBeUndefined();

    // Reject unsafe javascript: URL inside Light Mode override
    const unsafeModeRes = await executeMcpTool(
      'update_element',
      {
        screenId: 'welcome',
        blockId: 'welcome_media',
        colorMode: 'light',
        updates: {
          media: { kind: 'image_url', url: 'javascript:alert(1)' },
        },
      },
      adapter,
    );
    expect(unsafeModeRes.ok).toBe(false);
    expect(unsafeModeRes.error).toContain('Blocked unsafe URL protocol');
  });

  it('supports adding header icon, toggle switch, upgraded button with slots via MCP and blocks unsafe open_url', async () => {
    const adapter = new InMemoryWorkspaceAdapter();

    // Add a Theme Toggle Icon directly into the Header slot
    const iconRes = await executeMcpTool(
      'add_element',
      {
        screenId: 'welcome',
        kind: 'icon',
        props: {
          slot: 'header',
          icon: 'theme_auto',
          action: 'toggle_theme',
          align: 'right',
        },
      },
      adapter,
    );
    expect(iconRes.ok).toBe(true);
    const iconId = (iconRes.data as { block: { id: string; slot?: string } }).block.id;
    expect((iconRes.data as { block: { slot?: string } }).block.slot).toBe('header');

    // Add a Toggle Switch into the body slot
    const switchRes = await executeMcpTool(
      'add_element',
      {
        screenId: 'welcome',
        kind: 'switch',
        props: {
          slot: 'body',
          label: 'Dark Mode',
          action: 'toggle_theme',
        },
      },
      adapter,
    );
    expect(switchRes.ok).toBe(true);

    // list_layers reports each block's slot
    const layersRes = await executeMcpTool('list_layers', { screenId: 'welcome' }, adapter);
    expect(layersRes.ok).toBe(true);
    const layers = (layersRes.data as { layers: Array<{ id: string; slot?: string }> }).layers;
    expect(layers.find((l) => l.id === iconId)?.slot).toBe('header');

    // Block unsafe javascript: URL on icon open_url action
    const unsafeIcon = await executeMcpTool(
      'add_element',
      {
        screenId: 'welcome',
        kind: 'icon',
        props: {
          slot: 'footer',
          icon: 'globe',
          action: 'open_url',
          url: 'javascript:alert(1)',
        },
      },
      adapter,
    );
    expect(unsafeIcon.ok).toBe(false);
    expect(unsafeIcon.error).toContain('Blocked unsafe URL protocol');

    // Configure per-element animation via update_element_layout
    const animRes = await executeMcpTool(
      'update_element_layout',
      {
        screenId: 'welcome',
        blockId: iconId,
        layout: {
          animation: {
            entrance: 'pop',
            durationMs: 420,
            delayMs: 100,
            easing: 'spring',
            loop: 'wiggle',
            tapEffect: 'bounce',
          },
        },
      },
      adapter,
    );
    expect(animRes.ok).toBe(true);
    const updatedLayout = (animRes.data as { layout: { animation?: { entrance: string; loop: string; tapEffect: string } } }).layout;
    expect(updatedLayout.animation?.entrance).toBe('pop');
    expect(updatedLayout.animation?.loop).toBe('wiggle');
    expect(updatedLayout.animation?.tapEffect).toBe('bounce');
  });

  it('loads every listed flow template into the open flow, without moving it to another placement', async () => {
    for (const key of FLOW_TEMPLATE_KEYS) {
      const adapter = new InMemoryWorkspaceAdapter();
      const before = (await adapter.getSnapshot()).flow;
      const res = await executeMcpTool('load_flow_template', { template: key }, adapter);
      expect(res.ok, key).toBe(true);
      expect(res.flow?.id).toBe(`tpl_${key}`);
      expect(res.flow?.placement).toBe(before.placement);
    }
  });

  it('sets stickers, a pattern, text color and lettering, and clears them again', async () => {
    const adapter = new InMemoryWorkspaceAdapter();
    const screenId = (await adapter.getSnapshot()).flow.screens[0]!.id;
    const look = {
      inkColor: '#1E2A0A',
      decor: { pattern: 'sunburst', patternColor: '#FFFFFF', motion: 'fall', items: [{ id: 'a', sticker: 'avocado', x: 20, y: 10, size: 80 }] },
    };
    const set = await executeMcpTool('update_screen', { screenId, ...look }, adapter);
    expect(set.ok).toBe(true);
    expect(set.flow?.screens[0]).toMatchObject(look);
    const cleared = await executeMcpTool('update_screen', { screenId, inkColor: null, decor: null }, adapter);
    expect(cleared.flow?.screens[0]?.decor).toBeUndefined();
    expect(cleared.flow?.screens[0]?.inkColor).toBeUndefined();
    expect((await executeMcpTool('update_theme_tokens', { font: 'serif' }, adapter)).flow?.theme.font).toBe('serif');
    expect((await executeMcpTool('update_screen', { screenId, decor: { pattern: 'plaid' } }, adapter)).ok).toBe(false);
  });

  it('will not publish a template with sample reviews', async () => {
    const adapter = new InMemoryWorkspaceAdapter();
    await executeMcpTool('load_flow_template', { template: 'nutrition' }, adapter);
    const res = await executeMcpTool('publish_flow_ota', { confirm: true }, adapter);
    expect(res.ok).toBe(false);
    expect(JSON.stringify(res)).toMatch(/made-up reviews/);
  });

  it('still accepts the old theme and template names', async () => {
    const adapter = new InMemoryWorkspaceAdapter();
    for (const [old, now] of [['framer_dark', 'midnight'], ['framer_spotlight', 'spotlight']]) {
      const res = await executeMcpTool('apply_theme_preset', { preset: old }, adapter);
      expect(res.data).toMatchObject({ preset: now });
    }
    for (const template of ['demo', 'blank', 'saas_sprint', 'wellness_ai', 'creator_pro']) {
      expect((await executeMcpTool('load_flow_template', { template }, adapter)).ok, template).toBe(true);
    }
  });

  it('makes the sun of a picture set after a tap, in both color modes', async () => {
    const adapter = new InMemoryWorkspaceAdapter();
    await executeMcpTool('load_flow_template', { template: 'hiking' }, adapter);
    const flow = structuredClone((await adapter.getSnapshot()).flow);
    // As in flows made before the picture had parts.
    const [welcome] = flow.screens;
    delete welcome!.interactions;
    delete welcome!.backgroundMedia!.layers;
    delete welcome!.modes!.dark!.backgroundMedia!.layers;
    await executeMcpTool('import_flow_json', { flow }, adapter);

    const details = await executeMcpTool('get_screen_details', { screenId: 'welcome' }, adapter);
    expect(details.data).toMatchObject({ backgroundParts: [{ id: 'sky' }, { id: 'sun' }, { id: 'hills' }] });
    const sunset = { on: 'tap', tapId: 'welcome_2', steps: [{ kind: 'layer', id: 'sun', y: 24, durationMs: 3000 }], then: 'next' };
    const result = await executeMcpTool('set_screen_interactions', { screenId: 'welcome', interactions: [sunset] }, adapter);
    expect(result.error).toBeUndefined();
    expect(result.data).toMatchObject({ interactions: [{ id: 'interaction_1', totalMs: 3000, then: 'next' }] });
    const changed = result.flow!.screens[0]!;
    expect(changed.backgroundMedia!.layers!.map((l) => l.id)).toEqual(['sky', 'sun', 'hills']);
    expect(changed.modes!.dark!.backgroundMedia!.layers![1]!.url).toContain('night');

    const wrong = await executeMcpTool('set_screen_interactions', { screenId: 'welcome', interactions: [{ ...sunset, tapId: 'nope' }] }, adapter);
    expect(wrong.ok).toBe(false);
    expect(wrong.error).toContain('nope');
    const cleared = await executeMcpTool('set_screen_interactions', { screenId: 'welcome', interactions: [] }, adapter);
    expect(cleared.flow!.screens[0]!.interactions).toBeUndefined();
  });

  it('refuses unsafe addresses in background layers', async () => {
    const adapter = new InMemoryWorkspaceAdapter();
    const media = { kind: 'image_url', url: 'https://example.com/a.jpg', alt: '' };
    const result = await executeMcpTool('update_screen', { screenId: 'welcome', backgroundMedia: { media, layers: [{ id: 'a', url: 'javascript:alert(1)' }] } }, adapter);
    expect(result.ok).toBe(false);
  });

  it('finds fonts and sets them for the flow or one text', async () => {
    const adapter = new InMemoryWorkspaceAdapter();
    const found = await executeMcpTool('find_fonts', { query: 'playfair', kind: 'display' }, adapter);
    expect(JSON.stringify(found.data)).toContain('"family":"Playfair Display"');

    const themed = await executeMcpTool('update_theme_tokens', { headingFont: 'playfair display', bodyFont: 'Inter' }, adapter);
    expect(themed.ok).toBe(true);
    for (const theme of [themed.flow?.theme, themed.flow?.themes?.light, themed.flow?.themes?.dark]) {
      if (theme) expect(theme).toMatchObject({ headingFont: 'Playfair Display', bodyFont: 'Inter' });
    }
    expect(themed.flow?.fonts?.map((f) => `${f.family} ${f.weight}`)).toEqual(expect.arrayContaining(['Playfair Display 700', 'Inter 400', 'Inter 600']));

    const styled = await executeMcpTool('update_element', { screenId: 'welcome', blockId: 'welcome_title', updates: { textStyle: { family: 'bebas neue', case: 'upper' } } }, adapter);
    expect(styled.flow?.screens[0]?.blocks.find((b) => b.id === 'welcome_title')).toMatchObject({ textStyle: { family: 'Bebas Neue', case: 'upper' } });

    const unknown = await executeMcpTool('update_element', { screenId: 'welcome', blockId: 'welcome_title', updates: { textStyle: { family: 'Not A Font' } } }, adapter);
    expect(unknown.ok).toBe(false);
    expect(unknown.error).toContain('find_fonts');

    // Names people know lead to a font that flows can use.
    const times = await executeMcpTool('find_fonts', { query: 'Times New Roman' }, adapter);
    expect(JSON.stringify(times.data)).toContain('"family":"Tinos"');
    const known = await executeMcpTool('update_theme_tokens', { headingFont: 'Times New Roman', bodyFont: 'SF Pro' }, adapter);
    expect(known.flow?.theme.headingFont).toBe('Tinos');
    expect(known.flow?.theme).not.toHaveProperty('bodyFont');

    const back = await executeMcpTool('update_theme_tokens', { headingFont: 'system', bodyFont: 'system' }, adapter);
    expect(back.flow?.theme).not.toHaveProperty('headingFont');
    expect(back.flow?.fonts?.map((f) => f.family)).toEqual(['Bebas Neue']);
  });
});

describe('set_flow_calculations', () => {
  const score = { key: 'score', formula: 'goal * 10', decimals: 0, points: { goal: { calm: 1, study: 3 } } };
  const start = () => new InMemoryWorkspaceAdapter(structuredClone(DEMO_FLOW));

  it('saves results that rules can branch on, and removes them', async () => {
    const adapter = start();
    expect((await executeMcpTool('set_flow_calculations', { calculations: [score] }, adapter)).ok).toBe(true);
    expect((await executeMcpTool('set_screen_transitions', { screenId: 'goal_quiz', transitions: [{ when: { key: 'calc.score', atLeast: 20 }, target: '__complete__' }] }, adapter)).ok).toBe(true);
    const { flow } = await adapter.getSnapshot();
    expect(flow.calculations).toMatchObject([score]);
    expect(advanceSession(flow, { ...createFlowSession(flow), currentScreenId: 'goal_quiz', answers: { goal: 'study' } })).toMatchObject({ completed: true, answers: { 'calc.score': 30 } });
    const removed = await executeMcpTool('set_flow_calculations', { calculations: [] }, adapter);
    expect(removed.ok).toBe(false);
  });

  it('refuses a formula that cannot work, and says why', async () => {
    const adapter = start();
    const wrong = await executeMcpTool('set_flow_calculations', { calculations: [{ key: 'x', formula: 'goal + nobody +' }] }, adapter);
    expect(wrong.ok).toBe(false);
    expect(JSON.stringify(wrong)).toMatch(/stops too early/);
    expect((await adapter.getSnapshot()).flow.calculations).toBeUndefined();
  });
});

describe('find_icons', () => {
  it('gives addresses that icon and button elements can use', async () => {
    const adapter = new InMemoryWorkspaceAdapter(structuredClone(DEMO_FLOW));
    const found = await executeMcpTool('find_icons', { query: 'heart', library: 'tabler', style: 'filled', color: '#ff3366', limit: 3 }, adapter, { apiUrl: 'https://api.example.com/' });
    const [heart] = (found.data as { icons: { name: string; icon: string; iconUrl: string; pictureUrl: string }[] }).icons;
    expect(heart).toMatchObject({ name: 'heart', icon: 'heart' });
    expect(heart!.iconUrl).toMatch(/^https:\/\/api\.example\.com\/v1\/icons\/tabler@[\d.]+\/filled\/heart\/shape\.png$/);
    expect(heart!.pictureUrl).toMatch(/\/filled\/heart\/FF3366\.png$/);

    const screen = DEMO_FLOW.screens[0]!;
    const { icon, iconUrl } = heart!;
    const buttonOf = async () => (await adapter.getSnapshot()).flow.screens[0]!.blocks.find((b) => b.id === 'go');
    const withButton = { ...screen, blocks: [...screen.blocks, { id: 'go', type: 'button' as const, label: 'Go', icon, iconUrl }] };
    const start = structuredClone({ ...DEMO_FLOW, screens: [withButton, ...DEMO_FLOW.screens.slice(1)] });
    expect((await executeMcpTool('import_flow_json', { flow: start }, adapter)).ok).toBe(true);
    expect(await buttonOf()).toMatchObject({ icon, iconUrl });
    const unsafe = structuredClone(start);
    Object.assign(unsafe.screens[0]!.blocks.at(-1)!, { iconUrl: 'ftp://example.com/x.png' });
    expect((await executeMcpTool('import_flow_json', { flow: unsafe }, adapter)).ok).toBe(false);
    expect(await buttonOf()).toMatchObject({ icon, iconUrl });
  });

  it('says which styles there are', async () => {
    const wrong = await executeMcpTool('find_icons', { library: 'lucide', style: 'bold' }, new InMemoryWorkspaceAdapter(structuredClone(DEMO_FLOW)));
    expect(wrong.ok).toBe(false);
    expect(JSON.stringify(wrong)).toMatch(/It has: line/);
  });
});
