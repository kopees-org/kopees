import { sdkSetup, type Sdk, type SdkTarget } from './sdkSetup';

const README = 'https://github.com/kopees-org/kopees/blob/main/packages';

interface Guide {
  /** What the prompt calls an app built with this SDK. */
  app: string;
  /** The oldest version the prompt asks for. A newer one is fine. */
  version: string;
  language: string;
  readme: string;
  /** How to install it without a person clicking through an editor. */
  install: string[];
  /** Where the screen goes in this kind of app. */
  show: string[];
  /** What the SDK leaves to the app, and only some flows need. */
  extras: string[];
  /** How to turn on the log in development builds only. */
  debug: string;
  check: string;
}

const GUIDES: Record<Sdk, Guide> = {
  'react-native': {
    app: 'React Native app (with or without Expo)',
    version: '0.13.1',
    language: 'tsx',
    readme: `${README}/react-native/README.md`,
    install: [
      'Use the package manager this project already uses. In an Expo project, add expo-font with `npx expo install expo-font`, so its version fits.',
      'The Kopees packages have no native code. expo-font does, so make a new development build if the app has one.',
      'In an app without Expo, leave expo-font and `loadFont` out unless the app already has Expo modules. Text then shows in the phone\'s font.',
    ],
    show: ['`bundledFlow` is the file from the step before: `import savedFlow from \'./onboarding.json\'`, then `const bundledFlow = savedFlow as unknown as Flow`, with `Flow` from `@kopees/core`. Keep it outside the component.', 'Pass the app\'s real version as `appVersion`. If the app has AsyncStorage, pass it as `storage`, so the last flow is kept.'],
    extras: [
      '`onPlaySound`, if the file has a `"sound"`.',
      '`watchMotion`, if it has `"shake"` or `"tilt"`. With expo-sensors on Android, also add the permission `HIGH_SAMPLING_RATE_SENSORS`, or shaking is not noticed.',
      '`onRequestPermission`, if it has a `"permission"` block, and `renderVideo` or `renderLottie` for videos and Lottie animations.',
    ],
    debug: '`debug={__DEV__}` is right as it is.',
    check: 'Run the type check and the tests this project has.',
  },
  ios: {
    app: 'iOS app in Swift',
    version: '0.3.0',
    language: 'swift',
    readme: `${README}/ios/README.md`,
    install: [
      'If the project has a `Package.swift`, XcodeGen or Tuist, add the package there. The product is `Kopees`, in the package `kopees-ios`.',
      'If it only has an Xcode project and you can\'t add a package safely, don\'t edit `project.pbxproj` by hand. Ask me to do it in Xcode, and go on with the rest.',
    ],
    show: ['In a UIKit app, show it with `UIHostingController(rootView:)`.', 'Check that `onboarding.json` is in the app target. The app stops at launch without it.'],
    extras: ['`requestPermission` in `KopeesOptions`, if the file has a `"permission"` block, with the matching text in Info.plist.', '`lottie`, if it has Lottie animations. Sounds, videos, fonts, shaking and tilting work by themselves.'],
    debug: 'Set `debug` to true only in debug builds, with `#if DEBUG`.',
    check: 'Build the app for a simulator.',
  },
  android: {
    app: 'Android app in Kotlin',
    version: '0.3.1',
    language: 'kotlin',
    readme: `${README}/android/README.md`,
    install: ['If the project has a version catalog (`gradle/libs.versions.toml`), add it there.', 'Check that `minSdk` is 24 or higher and that Compose is on. If not, ask me before you change them.', 'Check that the manifest has `<uses-permission android:name="android.permission.INTERNET" />`. The SDK doesn\'t add it.'],
    show: ['In an app with XML layouts, show it in a `ComposeView`.'],
    extras: ['`requestPermission` in `KopeesOptions`, if the file has a `"permission"` block, with the permission in the manifest.', '`lottie`, if it has Lottie animations. Sounds, videos, fonts, shaking and tilting work by themselves.'],
    debug: 'Set `debug` to true only in debug builds, with `BuildConfig.DEBUG`.',
    check: 'Run `./gradlew assembleDebug`.',
  },
  flutter: {
    app: 'Flutter app',
    version: '0.3.0',
    language: 'dart',
    readme: `${README}/flutter/README.md`,
    install: ['If this project\'s Flutter is older than 3.35, ask me before you upgrade it.'],
    show: ['Give it the whole screen. In a `Scaffold`, leave out the app bar and set `resizeToAvoidBottomInset: false`.'],
    extras: [
      'All of these are in `KopeesOptions`: `playSound`, if the file has a `"sound"`, and `accelerometer`, if it has `"shake"` or `"tilt"`.',
      '`requestPermission`, if it has a `"permission"` block, `openUrl` for links, and `video` or `lottie` for videos and Lottie animations.',
    ],
    debug: 'Set `debug` to `kDebugMode`, from `package:flutter/foundation.dart`.',
    check: 'Run `flutter analyze` and the tests this project has.',
  },
};

const fenced = (language: string, code: string) => ['```' + language, code, '```'].join('\n');
const bullets = (items: Array<string | undefined | false>) => items.filter((item) => item).map((item) => `- ${item}`).join('\n');

/**
 * A text to paste into an AI coding agent that is open in the app's project. It uses the same code
 * as the steps on the page, so the two can't say different things.
 */
export function agentPrompt(sdk: Sdk, target: SdkTarget & { /** False while `key` is only a placeholder. */ hasKey: boolean }): string {
  const setup = sdkSetup(sdk, target);
  const guide = GUIDES[sdk];
  const offline = setup.offline ?? {
    code: sdkSetup('ios', target).offline!.code,
    note: 'Run it in the folder of the component that shows onboarding. People see this flow on a first launch without a network.',
  };
  return (
    [
      `Add Kopees onboarding to this ${guide.app}. Kopees shows onboarding screens that my team designs in Kopees Studio, drawn natively by its SDK. The screens come from the server, so don't build or copy any of them in code.`,
      `Look at the project first: how it starts, where people sign in, and whether it has onboarding already. If it does, ask me before you remove it. The full guide is ${guide.readme}. If the code below doesn't fit the installed version, follow the guide and don't guess names.`,
      target.key !== null &&
        !target.hasKey &&
        `Before you start, ask me for my publishable key. It starts with \`kp_pub_\` and comes from Connect app in Kopees Studio. Put it wherever the code below says \`${target.key}\`. Never use a key that starts with \`kp_sec_\` in the app.`,
      `## 1. Install the SDK, version ${guide.version} or newer`,
      fenced('', setup.install.code),
      bullets([setup.install.note, ...guide.install]),
      '## 2. Save the live flow in the app',
      fenced('bash', offline.code),
      bullets([
        offline.note,
        'If the command fails with 404, nothing is published yet. Ask me to publish the flow in Kopees Studio, and don\'t make up a file.',
        'Add the command to the release steps or the README, so the file is fresh in each release.',
      ]),
      '## 3. Show the flow',
      fenced(guide.language, setup.render.code),
      bullets([
        'Show it full screen to new people, before the main app. When it completes, save that it\'s done on the phone, go on to the app, and don\'t show it again.',
        'As the user id, pass the app\'s own stable id. If people aren\'t signed in yet, make a random id once and keep it. Don\'t use an email address or a name.',
        'Give the answers to the code that needs them. Every answer can be missing, because the flow can change without an app release.',
        ...guide.show,
        guide.debug,
        setup.localNote,
      ]),
      '## 4. Connect only what this flow uses',
      'Look in the saved flow file, and check the guide for how to pass each one:',
      bullets(guide.extras),
      '## 5. Check it',
      bullets([
        guide.check,
        `Run the app if you can. The SDK logs that it loaded \`${target.placement}\`, and the app shows up under Connect app in Kopees Studio.`,
        'Then tell me which files you changed, what you checked, and what I still have to do.',
      ]),
    ]
      .filter((part) => part !== false)
      .join('\n\n') + '\n'
  );
}
