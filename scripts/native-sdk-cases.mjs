/** Test cases for the native SDKs, with the answers `@kopees/core` gives. Used by native-sdk-data.mjs. */
import * as core from '../packages/core/dist/index.js';
import { upcomingImages } from '../packages/react-native/dist/images.js';

/** Object keys in order, so two languages write the same text for the same value. */
const stable = (value) =>
  JSON.stringify(value, (_key, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));

/** FNV-1a over UTF-16, as in `hashToBucket`: short enough to keep thousands of answers in a file. */
function print(value) {
  const text = stable(value);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16);
}

/** The same "random" numbers on every run. */
function dice(seed) {
  let state = seed;
  return (below) => {
    state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x9e3779b9;
    return ((state ^ (state >>> 13)) >>> 0) % below;
  };
}

const ODD = [null, true, false, 0, -1, 1, 2.5, 99999, '', ' ', 'x', '#FFF', '#12345', '#zzzzzz', '#11223344', 'https://example.com/a.png', 'https://', 'not a url', [], {}, [1], { kind: 'solid' }, 'x'.repeat(5000)];

/** Every place in a value, as a list of keys. */
function places(value, path = []) {
  if (!value || typeof value !== 'object') return [path];
  return [path, ...Object.entries(value).flatMap(([key, child]) => places(child, [...path, Array.isArray(value) ? Number(key) : key]))];
}

function change(flow, path, value) {
  const copy = structuredClone(flow);
  const last = path.at(-1);
  const parent = path.slice(0, -1).reduce((at, key) => at[key], copy);
  if (value !== undefined) parent[last] = value;
  else if (Array.isArray(parent)) parent.splice(last, 1);
  else delete parent[last];
  return copy;
}

const checked = (flow) => {
  const result = core.FlowSchema.safeParse(flow);
  return result.success ? print(result.data) : null;
};

/** `result` is the print of the parsed flow, or null when it isn't valid. */
export function flowCases(flows) {
  const roll = dice(20261224);
  return flows.map(({ key, flow }) => {
    const all = places(flow).filter((path) => path.length > 0);
    const broken = Array.from({ length: 220 }, (_, i) => {
      const path = all[roll(all.length)];
      // A third are left out, a third get an unknown key, and the rest an odd value.
      if (i % 3 === 0) return { path, result: checked(change(flow, path, undefined)) };
      const value = ODD[roll(ODD.length)];
      const at = i % 3 === 1 && typeof path.at(-1) === 'string' ? [...path.slice(0, -1), 'unheard_of'] : path;
      return { path: at, value, result: checked(change(flow, at, value)) };
    });
    const parsed = core.FlowSchema.parse(flow);
    return {
      key,
      // Old flows, and the one for tests only, aren't in flows.json.
      ...(key.startsWith('v1-') || key === 'motion' || key === 'letters' || key === 'interactive' || key === 'icons' ? { flow } : {}),
      result: print(parsed),
      modes: Object.fromEntries(['light', 'dark'].map((mode) => [mode, print(core.resolveFlowForMode(parsed, mode))])),
      // Without its own themes, a flow gets a counterpart made from its one theme.
      derived: Object.fromEntries(['light', 'dark'].map((mode) => [mode, print(core.resolveFlowTheme({ ...parsed, themes: undefined }, mode))])),
      images: parsed.screens.map((s) => upcomingImages(parsed, s.id, 'dark', 'https://app.example.com/').sort()),
      broken,
    };
  });
}

/** Answers a person could give on a screen, by turns. */
function answersFor(screen, roll) {
  const answers = {};
  for (const block of screen.blocks) {
    if (block.type === 'quiz_single' && roll(5) > 0) answers[block.answerKey] = block.options[roll(block.options.length)].id;
    if (block.type === 'quiz_multi') answers[block.answerKey] = block.options.filter(() => roll(2)).map((o) => o.id);
    if (block.type === 'text_input' && roll(3) > 0) answers[block.answerKey] = block.picker ? block.picker.min + roll(20) : ['Sam', '', '  '][roll(3)];
    if (block.type === 'switch') answers[block.answerKey ?? block.id] = roll(2) === 1;
  }
  return answers;
}

const near = (value) => JSON.parse(JSON.stringify(value, (_key, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v)));

export function logicCases(flows) {
  const roll = dice(7);
  const parsed = flows.map(({ key, flow }) => ({ key, flow: core.FlowSchema.parse(flow) }));

  const sessions = parsed.flatMap(({ key, flow }) =>
    [0, 1, 2].map(() => {
      let state = core.createFlowSession(flow, { plan: 'pro' });
      const steps = [];
      while (!state.completed && steps.length < 90) {
        const screen = core.getScreenById(flow, state.currentScreenId);
        const answers = answersFor(screen, roll);
        state = { ...state, answers: { ...state.answers, ...answers } };
        const valid = core.isScreenValid(screen, state.answers);
        const back = roll(6) === 0;
        state = back ? core.goBackSession(state) : core.advanceSession(flow, state);
        steps.push({ answers, valid, back, at: state.currentScreenId, completed: state.completed, progress: core.getFlowProgress(flow, state), all: print(state.answers) });
      }
      return { key, steps };
    }),
  );

  const answers = { name: 'Sam', empty: '', goal: 'focus', many: ['a', 'b'], none: [], age: 31, tall: 1.5, tiny: 0.00000123, small: 0.00001, big: 1e21, yes: true };
  const attributes = { utm: 'ads', count: 3, on: false, name: 'attr' };
  const labels = { goal: { focus: 'Deep focus' }, many: { a: 'First', b: 'Second' } };
  const copy = [
    'Hi {{answers.name}}', 'Hi {{ answers.name | friend }}!', '{{answers.missing | friend}}', '{{answers.missing}}', '{{answers.empty|you}}', '{{answers.goal.label | better focus}}',
    '{{answers.many.label}}', '{{answers.many}}', '{{answers.none | nothing}}', '{{answers.none.label | nothing}}', '{{answers.age}} and {{answers.tall}}', '{{answers.tiny}} {{answers.small}} {{answers.big}}',
    '{{attr.utm}} {{attr.count}} {{attr.on}}', '{{name}} {{utm}} {{nope | x}}', '{{answers.yes}}', 'No tokens', '{{}}', '{{ }}', '{{a|b|c}}', '{{answers.name', '{{\n answers.name \n}}', '💚 {{answers.name}} 💚', '$1 {{answers.name | $&}}',
  ].map((text) => ({ text, result: core.interpolateCopy(text, answers, attributes, labels) }));

  const conditions = ['exists', 'eq', 'neq', 'contains'].flatMap((op) =>
    [['name', 'Sam'], ['name', 'S'], ['name', undefined], ['empty', ''], ['many', 'a'], ['many', 'z'], ['none', 'a'], ['age', 31], ['age', '31'], ['yes', true], ['missing', undefined], ['missing', 'x'], ['attr.utm', 'ads'], ['attr.count', 3], ['attr.on', false]].map(([key, value]) => {
      const condition = { key, op, ...(value === undefined ? {} : { value }) };
      return { condition, result: core.evaluateCondition(condition, answers, attributes) };
    }),
  );

  const base = { style: 'ruler', min: 0, max: 100, step: 1, initial: 50, unit: 'kg', altUnit: 'none' };
  const pickers = [
    base, { ...base, min: 120, max: 220, initial: 172, unit: 'cm', altUnit: 'ft_in' }, { ...base, min: 40, max: 160, step: 0.1, initial: 70.35, altUnit: 'lb' }, { ...base, min: 90, max: 10 },
    { ...base, max: 1000000, step: 1000, initial: 42000, unit: '' }, { ...base, max: 5000, stickers: ['avocado', '🔥', 'star'] }, { ...base, min: -5, max: 5, step: 0.25, initial: 0.1 },
  ].map((picker) => ({
    picker,
    steps: core.pickerSteps(picker),
    values: [undefined, picker.min, picker.max, picker.initial + picker.step * 3.4, -1e6, 1e9, 'text'].map((answer) => {
      const value = core.pickerValue(picker, answer);
      return { ...(answer === undefined ? {} : { answer }), value, step: core.pickerStepOf(picker, value), text: core.formatPicked(picker, value), alt: core.formatPicked(picker, value, true), sticker: core.pickerSticker(picker, value) ?? null };
    }),
  }));

  const patterns = ['none', 'sunburst', 'dots', 'grid', 'checker', 'blobs', 'rings', 'hills', 'arch', 'stripes'].map((pattern) => {
    const shapes = near(core.patternShapes(pattern, 393, 852, '#ABCDEF'));
    return { pattern, count: shapes.length, first: shapes[0] ?? null, last: shapes.at(-1) ?? null };
  });
  const looks = [{}, { width: 200, height: 90, radius: 24, strokeWidth: 6, strokeColor: '#112233', color: '#ABCDEF80' }, { filled: false, strokeWidth: 3 }, { width: 12, height: 300, strokeWidth: 40 }];
  const shapes = [...core.SHAPE_KINDS, 'unheard_of'].flatMap((kind) =>
    looks.map((look) => {
      const shape = core.ShapeSchema.parse({ kind, ...look });
      return { shape, result: near(core.shapePieces(shape)), gradient: core.hasGradient({ ...shape, gradient: { kind: 'solid', color: '#FFFFFF' } }) };
    }),
  );
  const layers = [undefined, 'header', 'body', 'footer'].flatMap((slot) =>
    [undefined, {}, { offsetX: 4 }, { verticalAlign: 'top' }, { verticalAlign: 'center', offsetY: -3 }, { verticalAlign: 'bottom', layer: -7 }, { layer: 0, offsetX: 1 }].map((layout) => {
      const block = core.BlockSchema.parse({ id: 'a', type: 'spacer', ...(slot && { slot }), ...(layout && { layout }) });
      return { block, result: core.elementLayer(block) };
    }),
  );
  const paths = [0, 1, 2, 7].flatMap((index) =>
    ['float', 'fall', 'rise'].map((motion) => {
      const item = { y: 12 * index, size: 40 + index * 20 };
      return { item, index, motion, speed: 1.5, result: near(core.stickerPath(item, index, motion, 1.5)) };
    }),
  );
  const fontFiles = [['A', 400], ['A', 700], ['A', 300, true], ['A', 900, true], ['B', 500], ['B', 300], ['B', 500, true]].map(([family, weight, italic = false], i) => ({ family, weight, italic, url: `https://example.com/${i}.ttf` }));
  const fonts = ['A', 'B', 'C'].flatMap((family) =>
    [100, 300, 400, 500, 550, 600, 800, 900].flatMap((weight) => [false, true].map((italic) => ({ family, weight, italic, result: core.pickFontFile(fontFiles, family, weight, italic)?.url ?? null }))),
  );
  const cased = ['hello big WORLD', "it's  a\ntwo-part été ßa", '😀 ok', ''].flatMap((text) => [undefined, 'upper', 'lower', 'title'].map((letters) => ({ text, ...(letters && { case: letters }), result: core.inCase(text, letters) })));
  const colors = ['#fff', '#000000', '#54C07F', '#FFD84D', '#8E5BFF', '#777777', '#11223344'];

  const step = (target, more) => ({ kind: target.split(':')[0], id: target.split(':')[1], ...more });
  const interactions = [
    { steps: [] },
    { on: 'cta', steps: [step('layer:sun', { y: 45, scale: 1.2, durationMs: 3200 }), step('cta', { opacity: 0, durationMs: 300, delayMs: 100, withPrevious: true }), step('block:h', { x: -20, easing: 'ease_out' })] },
    // Takes over from a step that still runs, goes past its end, and ends below nothing.
    { steps: [step('block:h', { x: 100, rotate: 360, durationMs: 1000, easing: 'linear' }), step('block:h', { x: 0, durationMs: 800, delayMs: 400, easing: 'spring', withPrevious: true }), step('block:h', { scale: 0, opacity: 0, easing: 'spring', durationMs: 500 })] },
    { on: 'open', sound: { source: 'rain', volume: 30, loop: true }, steps: [step('block:h', { opacity: 0, y: 10, durationMs: 0 }), step('block:h', { opacity: 100, y: 0, delayMs: 200 })], then: 'next' },
    { sound: { source: 'https://example.com/a.mp3', delayMs: 250 }, steps: [] },
    { sound: { source: '../secret' }, steps: [] },
    { steps: Array.from({ length: 3 }, (_, i) => step('sticker:s', { rotate: i * 90, durationMs: 9000 })) },
  ].map((given) => {
    const interaction = core.InteractionSchema.parse({ id: 'i', ...given });
    const { steps, totalMs } = core.interactionTimeline(interaction);
    const from = { x: 5, y: -5, scale: 0.5, rotate: 45, opacity: 80 };
    const targets = [...new Set(steps.map((s) => s.target))];
    return {
      interaction,
      end: core.interactionEnd(interaction),
      totalMs,
      sound: interaction.sound && core.soundUrl(interaction.sound.source) ? { url: core.soundUrl(interaction.sound.source), volume: interaction.sound.volume / 100, delayMs: interaction.sound.delayMs, loop: interaction.sound.loop } : null,
      times: steps.map(({ target, startMs, endMs }) => ({ target, startMs, endMs })),
      poses: targets.flatMap((target) => [0, 90, 400, 777, 1250, 3300, 60000].map((ms) => ({ target, ms, rest: near(core.poseAt(steps, target, ms)), from: near(core.poseAt(steps, target, ms, from)) }))),
    };
  });
  const opened = parsed.slice(0, 2).flatMap(({ key, flow }) =>
    [flow.screens.at(-1).id, flow.screens[0].id, 'nowhere', core.COMPLETE_TARGET].map((screenId) => {
      const { currentScreenId, completed, history } = core.openScreenSession(flow, core.createFlowSession(flow), screenId);
      return { key, screenId, at: currentScreenId, completed, history };
    }),
  );

  return {
    sessions,
    interactions,
    opened,
    swipes: [[80, 10], [-80, 10], [5, -60], [5, 60], [20, 0], [60, 55], [48, 32], [-47, 0]].map(([dx, dy]) => ({ dx, dy, direction: core.swipeDirection(dx, dy) ?? null })),
    answered: answeredCases(),
    calculated: calculatedCases(),
    motion: motionCases(),
    copy: { answers, attributes, labels, cases: copy },
    conditions,
    pickers,
    patterns,
    shapes,
    layers,
    paths,
    fonts: { files: fontFiles, cases: fonts },
    cased,
    readable: colors.map((color) => ({ color, result: core.readableOn(color) })),
    kinds: ['avocado', 'nope', '🔥', '👨‍👩‍👧‍👦', 'https://example.com/a.png', 'http://example.com/a.png', 'https://example.com/A.PNG?w=2', 'https://example.com/a.jpg#b.png', 'toString', '7', ''].map((sticker) => ({ sticker, result: core.stickerKind(sticker, core.STICKERS), cutout: core.isCutout(sticker) })),
    grown: Object.values(core.STICKERS).slice(0, 12).map((shapes) => near(core.stickerEdge(shapes).map((s) => core.grownShape(s, 4.5, '#FFFFFF')))),
    drift: [1, 2, 3, 5].flatMap((n) => [0, 1].map((lane) => ({ n, lane, result: core.driftOrder(Array.from({ length: n }, (_, i) => i), lane, 4) }))),
    numbers: [0, -0, 1, -1.5, 0.1, 1e21, 1.5e-7, 0.000001, 0.0000012, 123456789012, 1e20, 5e-324, 1 / 3].map((n) => ({ n, result: String(n) })),
  };
}

/** Formulas, points, words for a result, and rules for a range of numbers. */
function calculatedCases() {
  const options = ['a', 'b', 'true'].map((id) => ({ id, label: id }));
  const formulas = [
    '1 + 2 * 3', '(1 + 2) * 3', '10 - 3 - 2', '100 / 10 / 2', '2 ^ 3 ^ 2', '-2 ^ 2', '2 ^ -1', '2 * -3', 'min(4, 2, 3) + max(1, 5) + round(2.5) + abs(-1)', '1 / 3', '2 / 3', '-1 / 3', '0 * -1',
    'w / (h / 100) ^ 2', '[goal-w] - w', 'typed * 2', 'words + 1', 'nobody', 'max(nobody, 1)', 'min(1, nobody)', '1 / 0', '(0 - 1) ^ 0.5', 'one', 'many', 'on + off + shown', 'round(-2.5)', 'round(1 / 0)', '9 ^ 999',
    '1 +', '1 2', '(1', '1)', ')', '', ' ', 'sqrt(2)', 'abs(1, 2)', 'min()', '1.5.2', '.5', '1,2', 'w ? 1 : 2', '[]', '[w', '[[w]', '[w[]', ' w\n+ 1 ', '1e3', 'é', '--2', '+2',
  ].filter((formula) => formula !== '');
  const flow = core.FlowSchema.parse({
    id: 'calculated', name: 'C', placement: 'p', entryScreenId: 's',
    calculations: [
      { key: 'bmi', formula: 'w / (h / 100) ^ 2', labels: [{ below: 18.5, text: 'Low' }, { below: 25, text: 'Mid' }, { text: 'High' }] },
      { key: 'score', formula: 'one + many * 2 + on', decimals: 0, points: { one: { a: 1.5, b: -4 }, many: { a: 1, b: 2 }, on: { true: 10 } }, labels: [{ below: 0, text: 'Below zero' }] },
      { key: 'later', formula: 'score + bmi', decimals: 3 },
      { key: 'broken', formula: 'score +' },
    ],
    screens: [
      {
        id: 's', name: 'S',
        blocks: [
          { id: 'h', type: 'text_input', answerKey: 'h', picker: { min: 100, max: 220, initial: 171 } },
          { id: 'one', type: 'quiz_single', answerKey: 'one', options },
          { id: 'many', type: 'quiz_multi', answerKey: 'many', minSelect: 0, options },
          { id: 'on', type: 'switch', label: 'On', answerKey: 'on', defaultChecked: true },
          { id: 'shown', type: 'switch', label: 'Shown' },
        ],
        next: [{ when: { key: 'calc.bmi', below: 18.5 }, target: 'low' }, { when: { key: 'calc.score', atLeast: 5 }, target: 'high' }],
      },
      ...['mid', 'low', 'high'].map((id) => ({ id, name: id, blocks: [{ id: 'gap', type: 'spacer' }] })),
    ],
  });
  const given = { w: 70, h: 175, 'goal-w': '65,5', typed: ' 3.25 ', words: 'three', one: 'a', many: ['a', 'b'], on: true, off: false };
  const sets = [{}, { w: 70 }, { w: 50, h: 180 }, { w: '95', one: 'a', many: [] }, { w: 60, one: 'b', many: ['b', 'nope'], on: false }, { w: 71.3, one: 'a', many: ['a', 'b'], 'calc.old': 1, 'calc.bmi': 3 }];
  const ranges = [{ atLeast: 18, below: 25 }, { atLeast: 18 }, { below: 0 }, { below: 25, op: 'exists' }];
  return {
    formulas: formulas.map((formula) => ({ formula, value: core.withResults({ ...flow, calculations: [{ key: 'x', formula, decimals: 4 }] }, given)['calc.x'] ?? null })),
    given,
    flow,
    sets: sets.map((answers) => {
      const state = core.advanceSession(flow, { ...core.createFlowSession(flow), answers });
      return { answers, shown: core.withResults(flow, answers, flow.screens[0]), at: state.currentScreenId, all: state.answers };
    }),
    ranges: ranges.flatMap((range) => [17, 18, 24.9, 25, -1, '20', ' 20,5 ', 'x', '', true, ['20'], null].map((value) => {
      const condition = { key: 'age', op: 'eq', ...range };
      return { condition, value, result: core.evaluateCondition(condition, value === null ? {} : { age: value }) };
    })),
  };
}

/** What the phone's sensor says, and the shakes and tilts found in it. */
function motionCases() {
  const upright = { x: 0, y: 1, z: 0 };
  const jolt = { x: 3, y: 1, z: 0.4 };
  const each = (count, gap, at) => Array.from({ length: count }, (_, i) => [i * gap, at(i)]);
  const runs = [
    each(8, 20, () => upright),
    each(40, 50, (i) => (i % 2 ? jolt : upright)),
    each(12, 20, (i) => (i < 6 ? jolt : { x: -2.5, y: 0.5, z: 0 })),
    each(6, 600, () => jolt),
    each(60, 100, (i) => (i < 3 ? upright : { x: -0.4, y: 0.8, z: 0.45 })),
    each(20, 20, (i) => ({ x: Math.sin(i), y: Math.cos(i), z: 0.1 * i })),
  ];
  return runs.map((run) => {
    const read = core.createMotionReader();
    return run.map(([atMs, pull]) => {
      const { shaken, tilt } = read(pull, atMs);
      return { atMs, ...pull, shaken, tiltX: Math.round(tilt.x * 1e6) / 1e6, tiltY: Math.round(tilt.y * 1e6) / 1e6 };
    });
  });
}

/** Which interaction starts when an answer changes. */
function answeredCases() {
  const options = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
  const flow = core.FlowSchema.parse({
    id: 'answered',
    name: 'Answered',
    placement: 'p',
    entryScreenId: 's',
    screens: [{
      id: 's',
      name: 'S',
      blocks: [
        { id: 'one', type: 'quiz_single', answerKey: 'one', options },
        { id: 'many', type: 'quiz_multi', answerKey: 'many', options },
        { id: 'on', type: 'switch', label: 'On', answerKey: 'on' },
        { id: 'name', type: 'text_input', answerKey: 'name' },
      ],
      interactions: [
        { id: 'one_b', on: 'answer', tapId: 'one', value: 'b' },
        { id: 'one_any', on: 'answer', tapId: 'one' },
        { id: 'many_b', on: 'answer', tapId: 'many', value: 'b' },
        { id: 'on_true', on: 'answer', tapId: 'on', value: 'true' },
        { id: 'name_any', on: 'answer', tapId: 'name' },
      ],
    }],
  });
  const screen = flow.screens[0];
  const changes = [
    [{}, { one: 'a' }], [{}, { one: 'b' }], [{ one: 'a' }, { one: 'b' }], [{ one: 'b' }, { one: 'b', many: ['a'] }], [{ many: ['a'] }, { many: ['a', 'b'] }],
    [{ many: ['a', 'b'] }, { many: ['b'] }], [{}, { on: true }], [{ on: true }, { on: false }], [{}, { name: 'Ada' }], [{ one: 'a' }, {}],
  ];
  return { screen, changes: changes.map(([before, after]) => ({ before, after, id: core.interactionForAnswer(screen, before, after)?.id ?? null })) };
}
