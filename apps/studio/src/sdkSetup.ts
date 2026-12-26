/** The code people copy to connect an app, for each SDK. */
export const SDKS = ['react-native', 'ios', 'android', 'flutter'] as const;
export type Sdk = (typeof SDKS)[number];

export interface SdkSetup {
  /** A terminal command, then what to change in the project. */
  install: { code: string; project?: string; note?: string };
  /** Saves the flow that's live now, to show without a network. Only the native SDKs need this step. */
  offline?: { code: string; note: string };
  render: { code: string; note: string };
  /** For servers without https, which phones refuse by default. */
  localNote?: string;
  verify: string;
}

interface Target {
  apiUrl: string;
  placement: string;
  /** Null when the server runs a single workspace and needs no key. */
  key: string | null;
}

const CLONE = 'git clone https://github.com/kopees-org/kopees.git';

const lines = (...parts: Array<string | null>) => parts.filter((part) => part !== null).join('\n');

function offlineCommand({ apiUrl, placement, key }: Target): string {
  return `curl ${key ? `-H "X-API-Key: ${key}" ` : ''}"${apiUrl}/v1/flows/${encodeURIComponent(placement)}?userId=build" -o onboarding.json`;
}

function reactNative({ apiUrl, placement, key }: Target): SdkSetup {
  return {
    install: { code: 'npm install @kopees/react-native @kopees/core' },
    render: {
      code: lines(
        "import { OnboardingFlow } from '@kopees/react-native';",
        '',
        '<OnboardingFlow',
        `  apiUrl="${apiUrl}"`,
        key && `  publishableKey="${key}"`,
        `  placement="${placement}"`,
        '  userId={userId}',
        '  fallback={bundledFlow}',
        '  appVersion="1.0.0"',
        '  debug={__DEV__}',
        '  onComplete={({ answers }) => saveAnswers(answers)}',
        '/>',
      ),
      note: 'the SDK logs each request and explains any fallback in your console.',
    },
    verify: lines(
      "import { verifyKopeesSetup } from '@kopees/react-native';",
      '',
      'verifyKopeesSetup({',
      `  apiUrl: '${apiUrl}',`,
      key && `  publishableKey: '${key}',`,
      `  placement: '${placement}',`,
      '});',
      `// [Kopees] ✓ Kopees is set up: "${placement}" v… from ${apiUrl}`,
    ),
  };
}

function ios(target: Target): SdkSetup {
  const { apiUrl, placement, key } = target;
  const configuration = (indent: string) => [
    `${indent}configuration: KopeesConfiguration(`,
    `${indent}    apiURL: "${apiUrl}",`,
    key && `${indent}    publishableKey: "${key}",`,
    `${indent}    debug: true`,
    `${indent})`,
  ];
  return {
    install: {
      code: 'https://github.com/kopees-org/kopees-ios',
      note: 'In Xcode, choose File → Add Package Dependencies and paste this address. It needs iOS 16 or later and has no other dependencies.',
    },
    offline: { code: offlineCommand(target), note: 'Add onboarding.json to your app target. People see it on a first launch without a network.' },
    render: {
      code: lines(
        'import Kopees',
        'import SwiftUI',
        '',
        'struct Onboarding: View {',
        '    let userId: String',
        '    private let offlineFlow = try! KopeesFlow(named: "onboarding")',
        '',
        '    var body: some View {',
        '        KopeesOnboarding(',
        `            placement: "${placement}",`,
        '            userId: userId,',
        '            fallback: offlineFlow,',
        ...configuration('            '),
        '        ) { result in',
        '            print(result.answers)',
        '        }',
        '    }',
        '}',
      ),
      note: "the SDK prints each request and decision in Xcode's console.",
    },
    localNote: 'The simulator reaches your computer at localhost. A real iPhone needs an https address.',
    verify: lines(
      'let client = KopeesClient(',
      '    userId: "test",',
      ...configuration('    '),
      ')',
      `print(await client.verify(placement: "${placement}").message)`,
    ),
  };
}

function android(target: Target): SdkSetup {
  const { placement, key } = target;
  // In an emulator, localhost is the emulator itself.
  const apiUrl = target.apiUrl.replace(/^http:\/\/(localhost|127\.0\.0\.1)(?=[:/]|$)/, 'http://10.0.2.2');
  const configuration = (indent: string) => [
    `${indent}configuration = KopeesConfiguration(`,
    `${indent}    apiUrl = "${apiUrl}",`,
    key && `${indent}    publishableKey = "${key}",`,
    `${indent}    debug = true,`,
    `${indent}),`,
  ];
  return {
    install: {
      code: CLONE,
      project: lines(
        '// settings.gradle.kts',
        'include(":kopees")',
        'project(":kopees").projectDir = file("../kopees/packages/android")',
        '',
        '// app/build.gradle.kts',
        'dependencies { implementation(project(":kopees")) }',
      ),
      note: "The library isn't on Maven Central yet, so your app builds it from a copy next to your project. It needs Jetpack Compose and Android 7 or later. If Gradle complains about plugin versions, remove them from kopees/packages/android/build.gradle.kts.",
    },
    offline: { code: offlineCommand(target), note: 'Put onboarding.json in src/main/assets. People see it on a first launch without a network.' },
    render: {
      code: lines(
        'import androidx.compose.runtime.*',
        'import androidx.compose.ui.platform.LocalContext',
        'import com.kopees.sdk.*',
        '',
        '@Composable',
        'fun Onboarding(userId: String) {',
        '    val context = LocalContext.current',
        '    val offlineFlow = remember { KopeesFlow.fromAssets(context, "onboarding.json") }',
        '',
        '    KopeesOnboarding(',
        `        placement = "${placement}",`,
        '        userId = userId,',
        '        fallback = offlineFlow,',
        '        onComplete = { result -> println(result.answers) },',
        ...configuration('        '),
        '    )',
        '}',
      ),
      note: 'the SDK prints each request and decision in Logcat.',
    },
    localNote: 'An emulator reaches your computer at 10.0.2.2. Android blocks http by default: allow it in debug builds with android:usesCleartextTraffic="true".',
    verify: lines(
      'val client = KopeesClient(',
      '    context,',
      '    userId = "test",',
      ...configuration('    '),
      ')',
      `println(client.verify("${placement}").message) // in a coroutine`,
    ),
  };
}

function flutter(target: Target): SdkSetup {
  const { apiUrl, placement, key } = target;
  const configuration = (indent: string) => [
    `${indent}configuration: const KopeesConfiguration(`,
    `${indent}  apiUrl: '${apiUrl}',`,
    key && `${indent}  publishableKey: '${key}',`,
    `${indent}  debug: true,`,
    `${indent}),`,
  ];
  return {
    install: {
      code: 'flutter pub add \'kopees:{"git":{"url":"https://github.com/kopees-org/kopees.git","path":"packages/flutter"}}\'',
      note: "The package isn't on pub.dev yet, so Flutter gets it from GitHub. It needs Flutter 3.35 or later and has no other dependencies.",
    },
    offline: {
      code: offlineCommand(target).replace('-o onboarding', '--create-dirs -o assets/onboarding'),
      note: 'List assets/onboarding.json under flutter → assets in pubspec.yaml. People see it on a first launch without a network.',
    },
    render: {
      code: lines(
        "import 'package:flutter/widgets.dart';",
        "import 'package:kopees/kopees.dart';",
        '',
        'late final KopeesFlow offlineFlow;',
        '',
        '// In main(), before runApp:',
        '// WidgetsFlutterBinding.ensureInitialized();',
        "// offlineFlow = await KopeesFlow.fromAsset('assets/onboarding.json');",
        '',
        'class Onboarding extends StatelessWidget {',
        '  const Onboarding({super.key, required this.userId});',
        '',
        '  final String userId;',
        '',
        '  @override',
        '  Widget build(BuildContext context) => KopeesOnboarding(',
        `    placement: '${placement}',`,
        '    userId: userId,',
        '    fallback: offlineFlow,',
        "    onComplete: (result) => debugPrint('${result.answers}'),",
        ...configuration('    '),
        '  );',
        '}',
      ),
      note: "the SDK prints each request and decision in flutter run's output.",
    },
    localNote:
      'The iOS simulator reaches your computer at localhost, and an Android emulator at 10.0.2.2. A phone needs your computer\'s address on the network.',
    verify: lines(
      'final client = KopeesClient(',
      "  userId: 'test',",
      ...configuration('  '),
      ');',
      `debugPrint((await client.verify('${placement}')).message);`,
    ),
  };
}

export function sdkSetup(sdk: Sdk, target: Target): SdkSetup {
  const setup = { 'react-native': reactNative, ios, android, flutter }[sdk](target);
  return target.apiUrl.startsWith('http://') ? setup : { ...setup, localNote: undefined };
}

const SDK_KEY = 'kopees.sdk';

/** The SDK picked last, here or in workspace setup. */
export function savedSdk(): Sdk {
  try {
    const saved = localStorage.getItem(SDK_KEY);
    return SDKS.find((sdk) => sdk === saved) ?? 'react-native';
  } catch {
    return 'react-native';
  }
}

export function saveSdk(sdk: Sdk): void {
  try {
    localStorage.setItem(SDK_KEY, sdk);
  } catch {
    // Private windows can refuse it. The page then starts with React Native.
  }
}
