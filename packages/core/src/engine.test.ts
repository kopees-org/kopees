import { describe, expect, it } from 'vitest';
import {
  DEMO_FLOW,
  FlowSchema,
  advanceSession,
  applyScreenDiffToMode,
  clearBlockModeOverride,
  clearScreenModeOverride,
  copyBlockModeOverrides,
  copyScreenModeOverrides,
  createFlowSession,
  deriveOppositeTheme,
  getBlockOverrideFields,
  getScreenOverrideFields,
  goBackSession,
  hasBlockModeOverrides,
  hasScreenModeOverrides,
  hashToBucket,
  inferThemeMode,
  interpolateCopy,
  optionLabelsOf,
  isScreenValid,
  resolveBlockForMode,
  resolveFlowForMode,
  resolveFlowTheme,
  resolveScreenForMode,
  chooseVariant,
  selectWeightedVariant,
  variantsForPlatform,
  updateFlowThemeForMode,
  validateFlowGraph,
  type Block,
  type Screen,
} from './index.js';

describe('@kopees/core', () => {
  it('validates the built-in DEMO_FLOW cleanly', () => {
    const parsed = FlowSchema.safeParse(DEMO_FLOW);
    expect(parsed.success).toBe(true);
  });

  it('rejects flows with broken transition targets', () => {
    const broken = {
      ...DEMO_FLOW,
      screens: [
        {
          ...DEMO_FLOW.screens[0]!,
          next: [{ target: 'non_existent_screen' }],
        },
      ],
    };
    const parsed = FlowSchema.safeParse(broken);
    expect(parsed.success).toBe(false);
  });

  it('routes conditionally based on quiz answers and supports going back', () => {
    let state = createFlowSession(DEMO_FLOW);
    expect(state.currentScreenId).toBe('welcome');

    state = advanceSession(DEMO_FLOW, state);
    expect(state.currentScreenId).toBe('goal_quiz');

    // Answer "calm" -> should branch to "calm_proof"
    state = { ...state, answers: { ...state.answers, goal: 'calm' } };
    state = advanceSession(DEMO_FLOW, state);
    expect(state.currentScreenId).toBe('calm_proof');

    // Go back -> returns to goal_quiz
    state = goBackSession(state);
    expect(state.currentScreenId).toBe('goal_quiz');

    // Answer "deep_work" -> skips calm_proof and goes to distractions_quiz
    state = { ...state, answers: { ...state.answers, goal: 'deep_work' } };
    state = advanceSession(DEMO_FLOW, state);
    expect(state.currentScreenId).toBe('distractions_quiz');
  });

  it('interpolates answers and attributes with fallbacks', () => {
    expect(
      interpolateCopy('Hello {{answers.name | friend}} from {{attr.source | organic}}!', {
        name: 'Arif',
      }),
    ).toBe('Hello Arif from organic!');

    expect(interpolateCopy('Plan for {{answers.goal | deep focus}}', {})).toBe(
      'Plan for deep focus',
    );
  });

  it.each(['__proto__', 'constructor', 'toString'])('keeps the answer key %s apart from other objects', (key) => {
    const flow = structuredClone(DEMO_FLOW);
    const quiz = flow.screens.flatMap((s) => s.blocks).find((b) => b.type === 'quiz_single');
    if (quiz?.type !== 'quiz_single') throw new Error('The demo flow has a quiz');
    quiz.answerKey = key;
    quiz.options[0]!.id = 'leaked';
    // Flows saved with such a key still load.
    const parsed = FlowSchema.parse(JSON.parse(JSON.stringify(flow)));
    const labels = optionLabelsOf(parsed);
    expect(Object.keys(labels)).toContain(key);
    for (const shared of [{}, Object, Object.prototype.toString]) expect('leaked' in shared).toBe(false);
    expect(validateFlowGraph(parsed).map((i) => i.code)).toEqual(['reserved_key']);
  });

  it('reads long and unusual texts quickly', () => {
    const start = performance.now();
    for (const part of [' ', '{{', '{{|', '{{a|', '}', '{{}', '{{a}', '{{|}}']) {
      interpolateCopy(`{{${part.repeat(50_000)}`, {});
      interpolateCopy(`{{a|${part.repeat(50_000)}}}`, {});
    }
    expect(performance.now() - start).toBeLessThan(1000);
    expect(interpolateCopy('{{  answers.name  |  my friend  }}!', {})).toBe('my friend!');
  });

  it('shows the words of a quiz option with .label, and its id without', () => {
    const labels = optionLabelsOf(DEMO_FLOW);
    const text = 'Plan: {{answers.goal.label | better focus}}';
    expect(interpolateCopy(text, { goal: 'deep_work' }, {}, labels)).toBe('Plan: Ship deep work faster');
    expect(interpolateCopy('{{answers.goal}}', { goal: 'deep_work' }, {}, labels)).toBe('deep_work');
    expect(interpolateCopy('{{answers.distractions.label}}', { distractions: ['chat', 'tabs'] }, {}, labels)).toBe(
      'Slack, email & group chats, Too many open tabs',
    );
    // No answer, an option that's gone, or a caller that doesn't know the labels.
    expect(interpolateCopy(text, {}, {}, labels)).toBe('Plan: better focus');
    expect(interpolateCopy(text, { goal: 'gone' }, {}, labels)).toBe('Plan: better focus');
    expect(interpolateCopy(text, { goal: 'deep_work' })).toBe('Plan: better focus');
  });

  it('validates required quiz screens before advancing', () => {
    const goalScreen = DEMO_FLOW.screens.find((s) => s.id === 'goal_quiz')!;
    expect(isScreenValid(goalScreen, {})).toBe(false);
    expect(isScreenValid(goalScreen, { goal: 'deep_work' })).toBe(true);
  });

  it('assigns deterministic A/B variants for the same user', () => {
    const variants = [
      { id: 'control', weight: 50 },
      { id: 'variant_b', weight: 50 },
    ];
    const first = selectWeightedVariant(variants, 'user_123', 'main_onboarding');
    const second = selectWeightedVariant(variants, 'user_123', 'main_onboarding');
    expect(first.id).toBe(second.id);
    expect(hashToBucket('user_123')).toBeGreaterThanOrEqual(0);
    expect(hashToBucket('user_123')).toBeLessThan(100);
  });

  it('uses a platform’s own split when it has one, and the shared split otherwise', () => {
    const variants = [
      { id: 'a', weight: 100, platformWeights: { ios: 25 } },
      { id: 'b', weight: 0, platformWeights: { ios: 75 } },
      { id: 'added_later', weight: 0 },
    ];
    const weights = (platform?: string) => variantsForPlatform(variants, platform).map((v) => v.weight);
    expect(weights('ios')).toEqual([25, 75, 0]);
    expect(weights('android')).toEqual([100, 0, 0]);
    expect(weights('web')).toEqual([100, 0, 0]);
    expect(weights()).toEqual([100, 0, 0]);
  });

  it('validates gradients, 3D/Lottie/device media, animations, and CTA layout', () => {
    const richFlow = {
      ...DEMO_FLOW,
      theme: {
        ...DEMO_FLOW.theme,
        backgroundFill: {
          kind: 'linear' as const,
          angle: 145,
          stops: [
            { id: 'a', color: '#2E7D4F', position: 0, opacity: 100 },
            { id: 'b', color: '#1E1E1E', position: 100, opacity: 100 },
          ],
        },
      },
      screens: [
        {
          id: 'media_step',
          name: 'Lottie Showcase',
          showProgress: true,
          showBack: false,
          skipAllowed: false,
          contentAlign: 'center' as const,
          animation: { transition: 'slide_up' as const, durationMs: 300, easing: 'spring' as const },
          ctaLabel: 'Continue',
          ctaStyle: {
            horizontalAlign: 'center' as const,
            offsetX: 0,
            offsetY: -8,
            widthMode: 'fixed' as const,
            widthPx: 260,
            heightPx: 54,
            opacity: 100,
            effect: 'drop_shadow' as const,
          },
          hideCta: false,
          blocks: [
            {
              id: 'b1',
              type: 'media_showcase' as const,
              media: {
                kind: 'lottie_asset' as const,
                assetKey: 'assets/lottie/welcome.json',
                loop: true,
                speed: 1.25,
                height: 160,
              },
              title: 'Smooth Native Lottie',
            },
          ],
          next: [{ target: '__complete__' }],
        },
      ],
      entryScreenId: 'media_step',
    };

    const parsed = FlowSchema.safeParse(richFlow);
    expect(parsed.success).toBe(true);
  });

  it('validates multi-block atomic composable screens with independent layouts', () => {
    const composableFlow = {
      ...DEMO_FLOW,
      entryScreenId: 'custom_screen',
      screens: [
        {
          id: 'custom_screen',
          name: 'Composable Screen',
          showProgress: true,
          showBack: false,
          skipAllowed: false,
          contentAlign: 'top' as const,
          contentGap: 12,
          animation: { transition: 'fade' as const, durationMs: 240, easing: 'ease_out' as const },
          ctaLabel: 'Continue',
          hideCta: false,
          blocks: [
            {
              id: 'b_badge',
              type: 'badge' as const,
              text: 'NEW',
              align: 'left' as const,
            },
            {
              id: 'b_head',
              type: 'heading' as const,
              text: 'Independent Heading',
              fontSize: 30,
              fontWeight: '800' as const,
              align: 'left' as const,
              lineHeight: 1.15,
              layout: {
                horizontalAlign: 'left' as const,
                verticalAlign: 'top' as const,
                offsetX: 6,
                offsetY: -4,
                widthMode: 'fill' as const,
                paddingX: 0,
                paddingY: 0,
                opacity: 100,
                effect: 'none' as const,
              },
            },
            {
              id: 'b_sub',
              type: 'subtext' as const,
              text: 'Independent subtext that can be moved and styled separately.',
              fontSize: 14,
              fontWeight: '400' as const,
              align: 'right' as const,
              lineHeight: 1.5,
            },
            {
              id: 'b_space',
              type: 'spacer' as const,
              heightPx: 20,
              showDivider: true,
            },
            {
              id: 'b_btn',
              type: 'button' as const,
              label: 'Skip for now',
              variant: 'ghost' as const,
              action: 'skip' as const,
            },
          ],
          next: [{ target: '__complete__' }],
        },
      ],
    };

    const parsed = FlowSchema.safeParse(composableFlow);
    expect(parsed.success).toBe(true);
  });

  it('resolves, diffs, resets, and copies Light Mode & Dark Mode values on flows, screens, and elements', () => {
    // 1. Flow-level theme resolution & independent mode updates
    expect(inferThemeMode(DEMO_FLOW.theme)).toBe('dark');
    const initialLightTheme = resolveFlowTheme(DEMO_FLOW, 'light');
    const initialDarkTheme = resolveFlowTheme(DEMO_FLOW, 'dark');
    expect(inferThemeMode(initialLightTheme)).toBe('light');
    expect(inferThemeMode(initialDarkTheme)).toBe('dark');

    const withUpdatedLight = updateFlowThemeForMode(DEMO_FLOW, 'light', (t) => ({
      ...t,
      background: '#FFFDF8',
      backgroundFill: { kind: 'solid', color: '#FFFDF8' },
      primary: '#111827',
    }));
    expect(resolveFlowTheme(withUpdatedLight, 'light').background).toBe('#FFFDF8');
    expect(resolveFlowTheme(withUpdatedLight, 'dark').background).toBe(initialDarkTheme.background);
    expect(FlowSchema.safeParse(withUpdatedLight).success).toBe(true);

    // Smart auto-derivation for legacy flows without explicit `themes`
    const legacyDarkOnly = { ...DEMO_FLOW, themes: undefined };
    const autoLight = resolveFlowTheme(legacyDarkOnly, 'light');
    expect(inferThemeMode(autoLight)).toBe('light');
    const derivedBackToDark = deriveOppositeTheme(autoLight, 'dark');
    expect(inferThemeMode(derivedBackToDark)).toBe('dark');

    // 2. Screen & Element per-mode editing via applyScreenDiffToMode
    const baseScreen = structuredClone(DEMO_FLOW.screens[0]!);
    // Give base heading a hardcoded white color so we can also test resetting to Theme in Light mode
    const headingIdx = baseScreen.blocks.findIndex((b) => b.type === 'heading');
    const mediaIdx = baseScreen.blocks.findIndex((b) => b.type === 'media');
    expect(headingIdx).toBeGreaterThanOrEqual(0);
    expect(mediaIdx).toBeGreaterThanOrEqual(0);
    const baseHeading = baseScreen.blocks[headingIdx]!;
    if (baseHeading.type === 'heading') {
      baseHeading.textColor = '#FFFFFF';
    }
    baseScreen.backgroundMedia = {
      media: { kind: 'illustration', name: 'focus_orbit', height: 180 },
      overlayOpacity: 55,
      blurPx: 4,
    };

    // Edit in Light Mode: custom screen fill, clear backgroundMedia, custom CTA colors,
    // reset heading textColor to Theme (undefined -> null override), swap media asset, nudge X
    const prevLight = resolveScreenForMode(baseScreen, 'light');
    const nextLight = structuredClone(prevLight);
    nextLight.backgroundFill = { kind: 'solid', color: '#FFFBF5' };
    nextLight.backgroundMedia = undefined;
    nextLight.ctaLabel = 'Continue in Daylight';
    nextLight.ctaStyle = {
      horizontalAlign: 'center',
      offsetX: 0,
      offsetY: 0,
      widthMode: 'fill',
      heightPx: 52,
      opacity: 100,
      effect: 'drop_shadow',
      backgroundColor: '#111827',
      textColor: '#FFFFFF',
    };
    const lightHeading = nextLight.blocks[headingIdx]!;
    if (lightHeading.type === 'heading') {
      lightHeading.textColor = undefined;
      lightHeading.layout = {
        horizontalAlign: 'center',
        verticalAlign: 'flow',
        offsetX: 12,
        offsetY: 0,
        widthMode: 'fill',
        paddingX: 0,
        paddingY: 0,
        opacity: 100,
        effect: 'none',
      };
    }
    const lightMedia = nextLight.blocks[mediaIdx]!;
    if (lightMedia.type === 'media') {
      lightMedia.media = { kind: 'icon3d', name: 'sparkle', size: 80 };
    }

    const screenWithLight = applyScreenDiffToMode(baseScreen, prevLight, nextLight, 'light');
    expect(FlowSchema.safeParse({ ...DEMO_FLOW, screens: [screenWithLight, ...DEMO_FLOW.screens.slice(1)] }).success).toBe(true);

    // Edit in Dark Mode independently
    const prevDark = resolveScreenForMode(screenWithLight, 'dark');
    const nextDark = structuredClone(prevDark);
    nextDark.backgroundFill = { kind: 'solid', color: '#090909' };
    nextDark.ctaStyle = {
      horizontalAlign: 'center',
      offsetX: 0,
      offsetY: 0,
      widthMode: 'fill',
      heightPx: 52,
      opacity: 100,
      effect: 'drop_shadow',
      backgroundColor: '#2E7D4F',
      textColor: '#FFFFFF',
    };
    const screenWithBoth = applyScreenDiffToMode(screenWithLight, prevDark, nextDark, 'dark');

    // Verify Light resolution
    const resolvedLight = resolveScreenForMode(screenWithBoth, 'light');
    expect(resolvedLight.backgroundFill).toEqual({ kind: 'solid', color: '#FFFBF5' });
    expect(resolvedLight.backgroundMedia).toBeUndefined();
    expect(resolvedLight.ctaLabel).toBe('Continue in Daylight');
    expect(resolvedLight.ctaStyle?.backgroundColor).toBe('#111827');
    const resLightHead = resolveBlockForMode(screenWithBoth.blocks[headingIdx]!, 'light');
    expect(resLightHead.type === 'heading' ? resLightHead.textColor : 'nope').toBeUndefined();
    expect(resLightHead.layout?.offsetX).toBe(12);
    const resLightMedia = resolveBlockForMode(screenWithBoth.blocks[mediaIdx]!, 'light');
    expect(resLightMedia.type === 'media' && resLightMedia.media.kind === 'icon3d' ? resLightMedia.media.name : '').toBe('sparkle');

    // Verify Dark resolution is completely isolated from Light edits!
    const resolvedDark = resolveScreenForMode(screenWithBoth, 'dark');
    expect(resolvedDark.backgroundFill).toEqual({ kind: 'solid', color: '#090909' });
    expect(resolvedDark.backgroundMedia?.overlayOpacity).toBe(55);
    expect(resolvedDark.ctaLabel).toBe('Get Started');
    expect(resolvedDark.ctaStyle?.backgroundColor).toBe('#2E7D4F');
    const resDarkHead = resolveBlockForMode(screenWithBoth.blocks[headingIdx]!, 'dark');
    expect(resDarkHead.type === 'heading' ? resDarkHead.textColor : '').toBe('#FFFFFF');
    expect(resDarkHead.layout?.offsetX ?? 0).toBe(0);
    const resDarkMedia = resolveBlockForMode(screenWithBoth.blocks[mediaIdx]!, 'dark');
    expect(resDarkMedia.type === 'media' && resDarkMedia.media.kind === 'icon3d' ? resDarkMedia.media.name : '').toBe('rocket');

    // Verify override inspection, copy & reset helpers
    expect(hasScreenModeOverrides(screenWithBoth, 'light')).toBe(true);
    expect(hasScreenModeOverrides(screenWithBoth, 'dark')).toBe(true);
    expect(getScreenOverrideFields(screenWithBoth, 'light', 'frame')).toContain('backgroundFill');
    expect(getScreenOverrideFields(screenWithBoth, 'light', 'cta')).toContain('ctaStyle.backgroundColor');
    expect(getBlockOverrideFields(screenWithBoth.blocks[headingIdx]!, 'light')).toContain('textColor');
    expect(getBlockOverrideFields(screenWithBoth.blocks[headingIdx]!, 'light')).toContain('layout.offsetX');
    expect(hasBlockModeOverrides(screenWithBoth.blocks[headingIdx]!, 'light')).toBe(true);

    // Copy heading Light overrides into Dark, then reset a single field
    const copiedBlock = copyBlockModeOverrides(screenWithBoth.blocks[headingIdx]!, 'light', 'dark');
    expect(hasBlockModeOverrides(copiedBlock, 'dark')).toBe(true);
    const clearedSingle = clearBlockModeOverride(copiedBlock, 'dark', 'layout.offsetX');
    expect(getBlockOverrideFields(clearedSingle, 'dark')).not.toContain('layout.offsetX');
    expect(getBlockOverrideFields(clearedSingle, 'dark')).toContain('textColor');

    // Copy & clear screen overrides
    const copiedScreen = copyScreenModeOverrides(screenWithBoth, 'light', 'dark', 'cta');
    expect(resolveScreenForMode(copiedScreen, 'dark').ctaLabel).toBe('Continue in Daylight');
    const clearedScreenCta = clearScreenModeOverride(copiedScreen, 'dark', 'cta');
    expect(resolveScreenForMode(clearedScreenCta, 'dark').ctaLabel).toBe('Get Started');

    // Full flow resolution helper
    const fullLightFlow = resolveFlowForMode({ ...withUpdatedLight, screens: [screenWithBoth, ...withUpdatedLight.screens.slice(1)] }, 'light');
    expect(FlowSchema.safeParse(fullLightFlow).success).toBe(true);
    expect(fullLightFlow.theme.background).toBe('#FFFDF8');
    expect(fullLightFlow.screens[0]?.ctaLabel).toBe('Continue in Daylight');
  });

  it('detects disconnected screens, unreachable duplicates, cycles, and missing completion paths in validateFlowGraph', () => {
    // Healthy built-in flow passes with 0 issues
    expect(validateFlowGraph(DEMO_FLOW)).toEqual([]);

    // Breaking welcome's outgoing string flags disconnected + unreachable + no completion path
    const broken = structuredClone(DEMO_FLOW);
    broken.screens[0]!.next = [];
    broken.screens[0]!.disconnected = true;
    const brokenIssues = validateFlowGraph(broken);
    expect(brokenIssues.some((i) => i.code === 'disconnected_screen' && i.screenId === 'welcome')).toBe(true);
    expect(brokenIssues.some((i) => i.code === 'unreachable_screen' && i.screenId === 'goal_quiz')).toBe(true);
    expect(brokenIssues.some((i) => i.code === 'no_completion_path')).toBe(true);

    // Duplicating a screen without connecting it flags unreachable + disconnected
    const withOrphan = structuredClone(DEMO_FLOW);
    const orphan: Screen = {
      ...structuredClone(DEMO_FLOW.screens[0]!),
      id: 'welcome_copy',
      name: 'Welcome Copy',
      next: [],
      disconnected: true,
    };
    withOrphan.screens.push(orphan);
    const orphanIssues = validateFlowGraph(withOrphan);
    expect(orphanIssues.some((i) => i.code === 'disconnected_screen' && i.screenId === 'welcome_copy')).toBe(true);
    expect(orphanIssues.some((i) => i.code === 'unreachable_screen' && i.screenId === 'welcome_copy')).toBe(true);

    // Splicing the duplicate between welcome -> welcome_copy -> goal_quiz restores 0 issues!
    withOrphan.screens[0]!.next = [{ target: 'welcome_copy' }];
    orphan.next = [{ target: 'goal_quiz' }];
    delete orphan.disconnected;
    expect(validateFlowGraph(withOrphan)).toEqual([]);

    // Cycle with no exit to __complete__ flags no_completion_path
    const cyclic = {
      ...DEMO_FLOW,
      entryScreenId: 'a',
      screens: [
        { ...structuredClone(DEMO_FLOW.screens[0]!), id: 'a', name: 'A', next: [{ target: 'b' }] },
        { ...structuredClone(DEMO_FLOW.screens[0]!), id: 'b', name: 'B', next: [{ target: 'a' }] },
      ],
    };
    const cyclicIssues = validateFlowGraph(cyclic);
    expect(cyclicIssues.some((i) => i.code === 'no_completion_path')).toBe(true);
  });

  it('validates icon, switch, upgraded button, screen region slots, and preserves structural slot across Light/Dark diffs', () => {
    const headerThemeIcon: Block = {
      id: 'hdr_theme_icon',
      type: 'icon',
      slot: 'header',
      icon: 'theme_auto',
      size: 18,
      containerSize: 34,
      variant: 'tinted',
      shape: 'circle',
      align: 'right',
      showLabel: false,
      action: 'toggle_theme',
    };
    const centerThemeSwitch: Block = {
      id: 'center_theme_switch',
      type: 'switch',
      slot: 'body',
      label: 'Dark Mode',
      subtitle: 'Switch appearance anytime',
      compact: false,
      action: 'toggle_theme',
      defaultChecked: false,
      align: 'center',
      layout: {
        horizontalAlign: 'center',
        verticalAlign: 'center',
        offsetX: 0,
        offsetY: 0,
        widthMode: 'fill',
        paddingX: 0,
        paddingY: 0,
        opacity: 100,
        effect: 'none',
      },
    };
    const footerSkipBtn: Block = {
      id: 'ftr_skip_btn',
      type: 'button',
      slot: 'footer',
      label: 'Skip for now',
      variant: 'ghost',
      size: 'md',
      icon: 'skip_forward',
      align: 'center',
      action: 'skip',
    };

    const baseScreen: Screen = {
      ...structuredClone(DEMO_FLOW.screens[0]!),
      blocks: [headerThemeIcon, centerThemeSwitch, footerSkipBtn],
    };

    const flowParsed = FlowSchema.safeParse({
      ...DEMO_FLOW,
      screens: [baseScreen, ...DEMO_FLOW.screens.slice(1)],
    });
    expect(flowParsed.success).toBe(true);

    // Edit icon color + move slot from header -> footer while editing Light Mode:
    // iconColor must be stored in modes.light, whereas slot is structural and updates base slot!
    const prevLight = resolveScreenForMode(baseScreen, 'light');
    const nextLight: Screen = {
      ...prevLight,
      blocks: prevLight.blocks.map((b) =>
        b.id === 'hdr_theme_icon' && b.type === 'icon'
          ? { ...b, slot: 'footer', iconColor: '#D97706' }
          : b,
      ),
    };

    const updated = applyScreenDiffToMode(baseScreen, prevLight, nextLight, 'light');
    const lightResolved = resolveScreenForMode(updated, 'light');
    const darkResolved = resolveScreenForMode(updated, 'dark');

    const lightIcon = lightResolved.blocks.find((b) => b.id === 'hdr_theme_icon');
    const darkIcon = darkResolved.blocks.find((b) => b.id === 'hdr_theme_icon');
    expect(lightIcon?.slot).toBe('footer');
    expect(darkIcon?.slot).toBe('footer');
    expect(lightIcon?.type === 'icon' ? lightIcon.iconColor : undefined).toBe('#D97706');
    expect(darkIcon?.type === 'icon' ? darkIcon.iconColor : undefined).toBeUndefined();
  });

  it('validates per-element and CTA animations and supports Light/Dark animation overrides', () => {
    const baseScreen = structuredClone(DEMO_FLOW.screens[0]!);
    const firstBlock = baseScreen.blocks[0]!;
    firstBlock.layout = {
      horizontalAlign: 'center',
      verticalAlign: 'flow',
      offsetX: 0,
      offsetY: 0,
      widthMode: 'fill',
      paddingX: 0,
      paddingY: 0,
      opacity: 100,
      effect: 'none',
      animation: {
        entrance: 'pop',
        durationMs: 420,
        delayMs: 80,
        easing: 'spring',
        loop: 'float',
        tapEffect: 'none',
      },
    };
    baseScreen.ctaStyle = {
      horizontalAlign: 'center',
      offsetX: 0,
      offsetY: 0,
      widthMode: 'fill',
      heightPx: 52,
      opacity: 100,
      effect: 'drop_shadow',
      animation: {
        entrance: 'slide_up',
        durationMs: 360,
        delayMs: 220,
        easing: 'ease_out',
        loop: 'pulse',
        tapEffect: 'bounce',
      },
    };

    const parsed = FlowSchema.safeParse({
      ...DEMO_FLOW,
      screens: [baseScreen, ...DEMO_FLOW.screens.slice(1)],
    });
    expect(parsed.success).toBe(true);

    // Light Mode override can customize element animation independently from Dark Mode
    const prevLight = resolveScreenForMode(baseScreen, 'light');
    const nextLight: Screen = {
      ...prevLight,
      blocks: prevLight.blocks.map((b, i) =>
        i === 0
          ? {
              ...b,
              layout: {
                ...b.layout!,
                animation: {
                  entrance: 'blur_in',
                  durationMs: 500,
                  delayMs: 0,
                  easing: 'ease_out',
                  loop: 'none',
                  tapEffect: 'none',
                },
              },
            }
          : b,
      ),
    };
    const diffed = applyScreenDiffToMode(baseScreen, prevLight, nextLight, 'light');
    expect(resolveScreenForMode(diffed, 'light').blocks[0]?.layout?.animation?.entrance).toBe('blur_in');
    expect(resolveScreenForMode(diffed, 'dark').blocks[0]?.layout?.animation?.entrance).toBe('pop');
    expect(resolveScreenForMode(diffed, 'dark').blocks[0]?.layout?.animation?.loop).toBe('float');
  });

  it('supports full-screen safe-area element and CTA offsets while defaulting older flows to 0', () => {
    const flow = structuredClone(DEMO_FLOW);
    const screen = flow.screens[0]!;
    // Legacy block without layout keeps stacked position defaults (0, 0)
    const legacyBlock = structuredClone(screen.blocks[0]!);
    delete legacyBlock.layout;
    // Repositioned block across full safe area (beyond old ±180px cap)
    const movedBlock = structuredClone(screen.blocks[1]!);
    movedBlock.layout = {
      horizontalAlign: 'center',
      verticalAlign: 'flow',
      offsetX: -260,
      offsetY: 520,
      widthMode: 'hug',
      paddingX: 0,
      paddingY: 0,
      opacity: 100,
      effect: 'none',
    };
    screen.blocks = [legacyBlock, movedBlock, ...screen.blocks.slice(2)];
    screen.ctaStyle = {
      horizontalAlign: 'center',
      offsetX: 120,
      offsetY: -360,
      widthMode: 'fill',
      heightPx: 52,
      opacity: 100,
      effect: 'drop_shadow',
    };

    const parsed = FlowSchema.safeParse(flow);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.screens[0]!.blocks[0]!.layout).toBeUndefined();
    expect(parsed.data.screens[0]!.blocks[1]!.layout?.offsetX).toBe(-260);
    expect(parsed.data.screens[0]!.blocks[1]!.layout?.offsetY).toBe(520);
    expect(parsed.data.screens[0]!.ctaStyle?.offsetY).toBe(-360);

    // Out-of-bounds offsets still reject
    const invalidFlow = structuredClone(flow);
    invalidFlow.screens[0]!.blocks[1]!.layout!.offsetY = 950;
    expect(FlowSchema.safeParse(invalidFlow).success).toBe(false);
  });
});

describe('motion in media', () => {
  const parse = (media: object) => {
    const flow = { ...DEMO_FLOW, entryScreenId: 'a', screens: [{ id: 'a', name: 'A', blocks: [{ id: 'm', type: 'media', media }] }] };
    const result = FlowSchema.safeParse(flow);
    const block = result.data?.screens[0]!.blocks[0]!;
    return block?.type === 'media' ? block.media : undefined;
  };
  const picture = { kind: 'image_url', url: 'https://x.test/a.png' };

  it('is optional, so older flows stay as they were', () => {
    expect(parse(picture)).not.toHaveProperty('video');
    expect(parse({ kind: 'lottie_url', url: 'https://x.test/a.json' })).not.toHaveProperty('stillUrl');
  });

  it('keeps a video and a still picture', () => {
    expect(parse({ ...picture, video: { url: 'https://x.test/a.mp4' } })).toMatchObject({ video: { url: 'https://x.test/a.mp4', loop: true } });
    expect(parse({ kind: 'lottie_asset', assetKey: 'a', stillUrl: 'https://x.test/a.png' })).toMatchObject({ stillUrl: 'https://x.test/a.png' });
    expect(parse({ ...picture, video: { url: 'a.mp4' } })).toBeUndefined();
  });
});

describe('chooseVariant', () => {
  const config = {
    placement: 'main',
    variants: ['a', 'b', 'c'].map((id) => ({ id, weight: id === 'a' ? 100 : 0, flow: DEMO_FLOW })),
  };
  const ids = (c: Parameters<typeof chooseVariant>[0], platform?: string) =>
    Array.from({ length: 300 }, (_, i) => chooseVariant(c, `u${i}`, platform)).map((r) => `${r.variant.id}/${r.campaignId}`);

  it('without campaigns, matches the placement split exactly', () => {
    expect(new Set(ids(config))).toEqual(new Set(['a/null']));
  });

  it('uses the first campaign for the person, and shuffles anew in each', () => {
    const shares = { b: 50, c: 50 };
    const two = { ...config, campaigns: [{ id: 'x', audience: 'ios' as const, shares }, { id: 'y', audience: 'all' as const, shares }] };
    const [ios, android] = [ids(two, 'ios'), ids(two, 'android')];
    expect(new Set(ios)).toEqual(new Set(['b/x', 'c/x']));
    expect(new Set(android)).toEqual(new Set(['b/y', 'c/y']));
    const same = ios.filter((v, i) => v[0] === android[i]![0]).length;
    expect(same).toBeGreaterThan(100);
    expect(same).toBeLessThan(200);
  });

  it('skips a campaign whose flows are gone', () => {
    expect(new Set(ids({ ...config, campaigns: [{ id: 'x', audience: 'all', shares: { gone: 100 } }] }))).toEqual(new Set(['a/null']));
  });
});
