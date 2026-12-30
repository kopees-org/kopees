/**
 * Writes what the native SDKs share with `@kopees/core`: the rules of the flow format, the drawings,
 * and test cases with the answers core gives. Run it after changing core: `npm run native-data`.
 * With `--check` it writes nothing, and fails when a file is out of date.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../packages/core/dist/index.js';
import { FLOW_TEMPLATES } from '../packages/mcp/dist/templates.js';
import { featureCheck } from './feature-check.mjs';
import { flowCases, logicCases } from './native-sdk-cases.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HEX = String(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);

/**
 * The Zod schema as plain data, for a small checker in each native SDK. Equal parts are written
 * once in `defs`. A kind of rule this doesn't know stops the script, so none gets lost quietly.
 */
export function formatSpec(schema) {
  const defs = [];
  const known = new Map();
  const share = (node) => {
    const text = JSON.stringify(node);
    if (text.length < 24) return node;
    if (!known.has(text)) known.set(text, defs.push(node) - 1);
    return known.get(text);
  };
  const unknown = (what) => {
    throw new Error(`The native SDKs can't check ${what} yet. Add it to scripts/native-sdk-data.mjs and to each SDK's FlowFormat.`);
  };
  const checks = (typeName, list) => {
    const out = {};
    for (const check of list) {
      if (check.kind === 'min' || check.kind === 'max') {
        if (check.inclusive === false) unknown('an exclusive limit');
        out[check.kind] = check.value;
      } else if (check.kind === 'int' || check.kind === 'url') out[check.kind] = true;
      else if (check.kind === 'datetime' && !check.offset && !check.local && check.precision === null) out.datetime = true;
      else if (check.kind === 'regex' && String(check.regex) === HEX) out.hex = true;
      else unknown(`${typeName} "${check.kind}"`);
    }
    return out;
  };
  const walk = (type) => {
    const def = type._def;
    switch (def.typeName) {
      case 'ZodEffects':
        // The one refinement (screen ids and targets) is written by hand in each SDK.
        if (type !== schema || def.effect.type !== 'refinement') unknown('a refinement below the flow');
        return walk(def.schema);
      case 'ZodObject':
        if (def.unknownKeys !== 'strip') unknown('an object that keeps or refuses unknown keys');
        return share({ t: 'object', of: Object.fromEntries(Object.entries(def.shape()).map(([key, value]) => [key, walk(value)])) });
      case 'ZodArray':
        return share({ t: 'array', of: walk(def.type), ...(def.minLength && { min: def.minLength.value }), ...(def.maxLength && { max: def.maxLength.value }) });
      case 'ZodRecord':
        if (def.keyType._def.typeName !== 'ZodString' || def.keyType._def.checks.length > 0) unknown('limits on keys');
        return share({ t: 'record', of: walk(def.valueType) });
      case 'ZodDiscriminatedUnion':
        return share({ t: 'kinds', key: def.discriminator, of: Object.fromEntries(def.options.map((o) => [o.shape[def.discriminator].value, walk(o)])) });
      case 'ZodUnion':
        return share({ t: 'any_of', of: def.options.map(walk) });
      case 'ZodEnum':
        return share({ t: 'enum', of: def.values });
      case 'ZodLiteral':
        return share({ t: 'literal', is: def.value });
      case 'ZodString':
        return share({ t: 'string', ...checks('ZodString', def.checks) });
      case 'ZodNumber':
        return share({ t: 'number', ...checks('ZodNumber', def.checks) });
      case 'ZodBoolean':
        return { t: 'boolean' };
      case 'ZodUnknown':
        return { t: 'unknown' };
      case 'ZodOptional':
        return share({ t: 'optional', of: walk(def.innerType) });
      case 'ZodNullable':
        return share({ t: 'nullable', of: walk(def.innerType) });
      case 'ZodDefault':
        return share({ t: 'default', of: walk(def.innerType), is: def.defaultValue() });
      default:
        return unknown(def.typeName);
    }
  };
  const flow = walk(schema);
  return { version: core.CURRENT_SCHEMA_VERSION, flow, defs };
}

const drawings = {
  stickers: core.STICKERS,
  illustrations: core.ILLUSTRATION_SHAPES,
  icons3d: core.ICON_3D_COLORS,
};

/** A Swift raw string. JSON never has a quote followed by three number signs. */
const swift = (parts) =>
  `// Written by scripts/native-sdk-data.mjs from @kopees/core. Don't edit: run \`npm run native-data\`.\n\nenum GeneratedData {\n${Object.entries(parts)
    .map(([name, value]) => `    static let ${name} = ###"${JSON.stringify(value)}"###`)
    .join('\n')}\n}\n`;

/** Kotlin strings. One in a class file holds at most 65,535 bytes, so a long one is written in parts. */
const kotlin = (parts) =>
  `// Written by scripts/native-sdk-data.mjs from @kopees/core. Don't edit: run \`npm run native-data\`.\npackage com.kopees.sdk\n\ninternal object GeneratedData {\n${Object.entries(parts)
    .map(([name, value]) => {
      const pieces = JSON.stringify(value).match(/.{1,16000}/gsu);
      return `    val ${name}: String get() = listOf(\n${pieces.map((piece) => `        ${JSON.stringify(piece).replaceAll('$', '\\$')},`).join('\n')}\n    ).joinToString("")`;
    })
    .join('\n')}\n}\n`;

/** Dart raw strings. JSON never has three single quotes in a row here, and a check below makes sure of it. */
const dart = ({ format, drawings: shapes }) => {
  const text = (value) => {
    const json = JSON.stringify(value);
    if (json.includes("'''")) throw new Error("A Dart string can't hold three single quotes in a row.");
    return `r'''${json}'''`;
  };
  return `// Written by scripts/native-sdk-data.mjs from @kopees/core. Don't edit: run \`npm run native-data\`.\n\nconst flowFormatSpec =\n    ${text(format)};\nconst drawingsData =\n    ${text(shapes)};\n`;
};

const shared = { format: formatSpec(core.FlowSchema), drawings };

const flows = [
  { key: 'demo', name: 'Demo flow', flow: core.DEMO_FLOW },
  { key: 'check', name: 'Feature check', flow: featureCheck },
  ...FLOW_TEMPLATES.map(({ key, appName, flow }) => ({ key, name: appName, flow })),
];
const oldFlows = ['v1-demo', 'v1-minimal'].map((name) => ({
  key: name,
  name,
  flow: JSON.parse(readFileSync(resolve(root, `packages/core/test/fixtures/flows/${name}.json`), 'utf8')),
}));

/** No template has these, so the cases get a flow with them. */
const picture = { kind: 'image_url', url: 'https://example.com/still.webp', video: { url: 'https://example.com/clip.mp4' } };
const motion = {
  key: 'motion',
  name: 'Motion',
  flow: {
    ...core.DEMO_FLOW,
    entryScreenId: 'one',
    screens: [
      { id: 'one', name: 'One', blocks: [{ id: 'm', type: 'media', media: picture }] },
      {
        id: 'two',
        name: 'Two',
        backgroundMedia: { media: { ...picture, video: { ...picture.video, loop: false } } },
        blocks: [{ id: 'm', type: 'media', media: { kind: 'lottie_url', url: 'https://example.com/wave.json', stillUrl: 'https://example.com/wave.webp' } }],
      },
    ],
  },
};

/** Fonts and text styles, which the templates don't all use. */
const file = (family, weight, italic = false) => ({ family, weight, italic, url: `https://example.com/${family}-${weight}${italic ? 'i' : ''}.ttf` });
const letters = {
  key: 'letters',
  name: 'Letters',
  flow: {
    ...core.DEMO_FLOW,
    theme: { ...core.DEMO_FLOW.theme, headingFont: 'Lora', bodyFont: 'Inter', font: 'serif', backStyle: 'chevron' },
    themes: undefined,
    fonts: [file('Lora', 700), file('Lora', 400, true), file('Inter', 400), { family: 'Inter', url: 'https://example.com/plain.ttf' }],
    entryScreenId: 'one',
    screens: [
      {
        id: 'one',
        name: 'One',
        blocks: [
          { id: 'h', type: 'heading', text: 'Hello there', textStyle: { family: 'Lora', weight: 900, italic: true, decoration: 'underline', letterSpacing: -2.5, case: 'title' }, modes: { dark: { textStyle: { family: 'mono' } } } },
          { id: 's', type: 'subtext', text: 'Small', textStyle: { decoration: 'line_through', case: 'upper' }, modes: { light: { textStyle: null } } },
          { id: 'b', type: 'badge', text: 'New', textStyle: { letterSpacing: 12 } },
          { id: 'go', type: 'button', label: 'Go', textStyle: { family: 'rounded', case: 'lower' } },
        ],
        ctaStyle: { textStyle: { weight: 300 } },
        modes: { dark: { ctaStyle: { textStyle: null } } },
      },
    ],
  },
};

/** Interactions and a background in parts, with a kind no SDK knows yet. */
const layered = (n) => ({ media: { kind: 'image_url', url: `https://example.com/${n}.jpg` }, layers: ['sky', 'sun'].map((id) => ({ id, url: `https://example.com/${n}-${id}.webp` })) });
const interactive = {
  key: 'interactive',
  name: 'Interactive',
  flow: {
    ...core.DEMO_FLOW,
    entryScreenId: 'one',
    screens: [
      {
        id: 'one',
        name: 'One',
        backgroundMedia: layered('day'),
        modes: { dark: { backgroundMedia: layered('night') } },
        blocks: [{ id: 'h', type: 'heading', text: 'Tap me' }],
        interactions: [
          { id: 'set', tapId: 'h', label: 'Sunset', steps: [{ kind: 'layer', id: 'sun', y: 45, durationMs: 3200 }, { kind: 'cta', opacity: 0, withPrevious: true }], then: 'screen', screenId: 'two' },
          { id: 'later', on: 'whistle', steps: [{ kind: 'camera', x: 3 }], then: 'confetti' },
        ],
      },
      { id: 'two', name: 'Two', backgroundMedia: { ...layered('end'), layers: [] }, blocks: [{ id: 'h', type: 'heading', text: 'Night' }], interactions: [{ id: 'in', on: 'open', steps: [{ kind: 'block', id: 'h', opacity: 0, durationMs: 0 }, { kind: 'block', id: 'h', opacity: 100 }] }] },
      { id: 'three', name: 'Three', backgroundMedia: layered('day'), blocks: [{ id: 'h', type: 'heading', text: 'End' }] },
    ],
  },
};

/** Icons from the icon libraries, on both kinds of block that have one. */
const iconAt = (path) => `https://example.com/v1/icons/${path}/shape.png`;
const icons = {
  key: 'icons',
  name: 'Icons',
  flow: {
    ...core.DEMO_FLOW,
    entryScreenId: 'one',
    screens: [
      { id: 'one', name: 'One', blocks: [{ id: 'i', type: 'icon', icon: 'heart', iconUrl: iconAt('phosphor@2.1.1/bold/heart'), action: 'next' }] },
      {
        id: 'two',
        name: 'Two',
        blocks: [
          { id: 'i', type: 'icon', icon: 'bell', iconUrl: iconAt('lucide@1.96.0/line/bell'), modes: { dark: { iconUrl: null } } },
          { id: 'go', type: 'button', label: 'Go', iconUrl: iconAt('tabler@3.64.0/filled/star'), modes: { light: { iconUrl: iconAt('tabler@3.64.0/outline/star') } } },
        ],
      },
    ],
  },
};

const files = {
  'packages/ios/Sources/Kopees/Generated/GeneratedData.swift': swift(shared),
  'packages/android/src/main/kotlin/com/kopees/sdk/GeneratedData.kt': kotlin(shared),
  'packages/flutter/lib/src/generated_data.dart': dart(shared),
  'examples/flutter-demo/assets/flows.json': `${JSON.stringify(flows)}\n`,
  'examples/expo-demo/src/feature-check.json': `${JSON.stringify(featureCheck)}\n`,
  // The Android and Flutter tests read these too.
  'packages/ios/Tests/KopeesTests/Fixtures/flows.json': `${JSON.stringify(flows)}\n`,
  'packages/ios/Tests/KopeesTests/Fixtures/flow-cases.json': `${JSON.stringify(flowCases([...flows, ...oldFlows, motion, letters, interactive, icons]))}\n`,
  'packages/ios/Tests/KopeesTests/Fixtures/logic-cases.json': `${JSON.stringify(logicCases(flows))}\n`,
};

let stale = 0;
for (const [path, text] of Object.entries(files)) {
  const file = resolve(root, path);
  if (process.argv.includes('--check')) {
    let now = '';
    try {
      now = readFileSync(file, 'utf8');
    } catch {
      // Missing counts as out of date.
    }
    if (now === text) continue;
    stale++;
    console.error(`${path} is out of date. Run \`npm run build\`, then \`npm run native-data\`.`);
  } else {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    console.log(`${path}: ${Math.round(text.length / 1024)} KB`);
  }
}
process.exitCode = stale > 0 ? 1 : 0;
