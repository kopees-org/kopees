import type { Flow } from '@kopees/core';

/** The apps we can write setup code for. */
export const SDK_CODE_PLATFORMS = ['react_native', 'ios', 'android', 'flutter'] as const;
export type SdkCodePlatform = (typeof SDK_CODE_PLATFORMS)[number];

export interface SdkSetupCode {
  language: 'tsx' | 'swift' | 'kotlin' | 'dart';
  /** A command, an address for Xcode or a Gradle line. */
  install: string;
  installNote: string;
  /** Saves the live flow in the app, to show on a first launch without a network. */
  offlineFlow: { command: string; note: string };
  code: string;
  guide: string;
}

const GUIDES = 'https://github.com/kopees-org/kopees/blob/main';

const lines = (...parts: Array<string | null | undefined | false>) =>
  parts.filter((part) => typeof part === 'string').join('\n');

/** A string for Swift and TypeScript. */
const text = (value: string) => JSON.stringify(value);
/** Kotlin and Dart also fill in `$name`. */
const dollarText = (value: string) => text(value).replaceAll('$', '\\$');
const shellText = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;

/** Pictures and animations the flow expects in the app, by name. */
function bundledAssets(flow: Flow): string[] {
  const names = new Set<string>();
  JSON.stringify(flow, (_key, value: unknown) => {
    if (value && typeof value === 'object' && 'assetKey' in value && typeof value.assetKey === 'string') {
      names.add(value.assetKey);
    }
    return value;
  });
  return [...names];
}

/** What the flow needs that the React Native and Flutter SDKs leave to the app. iOS and Android do it by themselves. */
function hostNeeds(flow: Flow): { sound: boolean; motion: boolean } {
  let sound = false;
  let motion = false;
  for (const screen of flow.screens) {
    JSON.stringify(screen, (key, value: unknown) => {
      if (key === 'tilt' && value) motion = true;
      return value;
    });
    for (const interaction of screen.interactions ?? []) {
      if (interaction.sound) sound = true;
      if (interaction.on === 'shake') motion = true;
    }
  }
  return { sound, motion };
}

export function generateSdkSetup(
  platform: SdkCodePlatform,
  flow: Flow,
  apiUrl = 'https://api.kopees.com',
  publishableKey?: string,
): SdkSetupCode {
  const { placement } = flow;
  const url = `${apiUrl}${apiUrl.endsWith('/') ? '' : '/'}v1/flows/${encodeURIComponent(placement)}?userId=build`;
  const save = (file: string) =>
    `curl --fail ${publishableKey ? `-H ${shellText(`X-API-Key: ${publishableKey}`)} ` : ''}${shellText(url)} --create-dirs -o ${file}`;

  switch (platform) {
    case 'react_native': {
      const assets = bundledAssets(flow);
      const fonts = Boolean(flow.fonts?.length);
      const { sound, motion } = hostNeeds(flow);
      const readme = `${GUIDES}/packages/react-native/README.md`;
      return {
        language: 'tsx',
        install: `npm install @kopees/react-native @kopees/core${fonts ? ' expo-font' : ''}`,
        installNote: 'In your project folder.',
        offlineFlow: { command: save('onboarding.fallback.json'), note: 'Keep the file next to this component.' },
        code: lines(
          "import { OnboardingFlow } from '@kopees/react-native';",
          "import type { Flow } from '@kopees/core';",
          fonts && "import * as Font from 'expo-font';",
          "import fallbackFlow from './onboarding.fallback.json';",
          '',
          'export function OnboardingScreen({ currentUser, onFinished }: {',
          '  currentUser: { id: string };',
          '  onFinished: (answers: Record<string, unknown>) => void;',
          '}) {',
          '  return (',
          '    <OnboardingFlow',
          `      apiUrl={${text(apiUrl)}}`,
          publishableKey && `      publishableKey={${text(publishableKey)}}`,
          `      placement={${text(placement)}}`,
          '      userId={currentUser.id}',
          '      fallback={fallbackFlow as unknown as Flow}',
          '      colorScheme="system"',
          fonts && '      loadFont={(name, url) => Font.loadAsync({ [name]: url })}',
          sound && `      // This flow plays sounds. Connect your player with onPlaySound: ${readme}#sounds`,
          motion && `      // This flow reacts to shaking or tilting. Connect the sensor with watchMotion: ${readme}#shaking-and-tilting`,
          assets.length > 0 && '      // Point each name at the file in your app.',
          assets.length > 0 && '      assetResolver={{',
          ...assets.map((name) => `        ${text(name)}: require(${text(`./${name}`)}),`),
          assets.length > 0 && '      }}',
          '      onComplete={({ answers }) => onFinished(answers)}',
          '    />',
          '  );',
          '}',
        ),
        guide: `${GUIDES}/docs/QUICK_START.md`,
      };
    }

    case 'ios':
      return {
        language: 'swift',
        install: 'https://github.com/kopees-org/kopees-ios',
        installNote: 'In Xcode, choose File → Add Package Dependencies and paste the address. Needs iOS 16 or later.',
        offlineFlow: { command: save('onboarding.json'), note: 'Add the file to your app target.' },
        code: lines(
          'import Kopees',
          'import SwiftUI',
          '',
          'struct OnboardingScreen: View {',
          '    let userId: String',
          '    let onFinished: (KopeesResult) -> Void',
          '    private let offlineFlow = try! KopeesFlow(named: "onboarding")',
          '',
          '    var body: some View {',
          '        KopeesOnboarding(',
          `            placement: ${text(placement)},`,
          '            userId: userId,',
          '            fallback: offlineFlow,',
          '            configuration: KopeesConfiguration(',
          `                apiURL: ${text(apiUrl)}${publishableKey ? ',' : ''}`,
          publishableKey && `                publishableKey: ${text(publishableKey)}`,
          '            )',
          '        ) { result in',
          '            onFinished(result)',
          '        }',
          '    }',
          '}',
        ),
        guide: `${GUIDES}/packages/ios/README.md`,
      };

    case 'android':
      return {
        language: 'kotlin',
        install: 'implementation("com.kopees:kopees-android:0.3.2")',
        installNote:
          'Under dependencies in app/build.gradle.kts, with mavenCentral() in your repositories. Needs Jetpack Compose and Android 7 or later.',
        offlineFlow: { command: save('app/src/main/assets/onboarding.json'), note: 'Run it in your project folder.' },
        code: lines(
          'import androidx.compose.runtime.Composable',
          'import androidx.compose.runtime.remember',
          'import androidx.compose.ui.platform.LocalContext',
          'import com.kopees.sdk.*',
          '',
          '@Composable',
          'fun OnboardingScreen(userId: String, onFinished: (KopeesResult) -> Unit) {',
          '    val context = LocalContext.current',
          '    val offlineFlow = remember { KopeesFlow.fromAssets(context, "onboarding.json") }',
          '',
          '    KopeesOnboarding(',
          `        placement = ${dollarText(placement)},`,
          '        userId = userId,',
          '        fallback = offlineFlow,',
          '        onComplete = { result -> onFinished(result) },',
          '        configuration = KopeesConfiguration(',
          `            apiUrl = ${dollarText(apiUrl)},`,
          publishableKey && `            publishableKey = ${dollarText(publishableKey)},`,
          '        ),',
          '    )',
          '}',
        ),
        guide: `${GUIDES}/packages/android/README.md`,
      };

    case 'flutter': {
      const { sound, motion } = hostNeeds(flow);
      const readme = `${GUIDES}/packages/flutter/README.md`;
      return {
        language: 'dart',
        install: 'flutter pub add kopees',
        installNote: 'In your project folder. Needs Flutter 3.35 or later.',
        offlineFlow: {
          command: save('assets/onboarding.json'),
          note: 'List assets/onboarding.json under flutter: assets: in pubspec.yaml.',
        },
        code: lines(
          "import 'package:flutter/widgets.dart';",
          "import 'package:kopees/kopees.dart';",
          '',
          '// In main(), before runApp:',
          '// WidgetsFlutterBinding.ensureInitialized();',
          "// offlineFlow = await KopeesFlow.fromAsset('assets/onboarding.json');",
          'late final KopeesFlow offlineFlow;',
          '',
          'class OnboardingScreen extends StatelessWidget {',
          '  const OnboardingScreen({super.key, required this.userId, required this.onFinished});',
          '',
          '  final String userId;',
          '  final void Function(KopeesResult result) onFinished;',
          '',
          '  @override',
          '  Widget build(BuildContext context) => KopeesOnboarding(',
          `    placement: ${dollarText(placement)},`,
          '    userId: userId,',
          '    fallback: offlineFlow,',
          '    onComplete: onFinished,',
          sound && `    // This flow plays sounds. Connect your player with playSound in options: ${readme}#options`,
          motion && `    // This flow reacts to shaking or tilting. Connect the sensor with accelerometer in options: ${readme}#options`,
          '    configuration: const KopeesConfiguration(',
          `      apiUrl: ${dollarText(apiUrl)},`,
          publishableKey && `      publishableKey: ${dollarText(publishableKey)},`,
          '    ),',
          '  );',
          '}',
        ),
        guide: readme,
      };
    }
  }
}

export function generateReactNativeCode(flow: Flow, apiUrl = 'https://api.kopees.com'): string {
  return generateSdkSetup('react_native', flow, apiUrl).code;
}
