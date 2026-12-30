/** The Developers section: what to install and the component to add, for each SDK. */
export interface SiteSdk {
  key: 'react-native' | 'ios' | 'android' | 'flutter';
  name: string;
  /** A file in public/platforms. */
  logo: string;
  installLabel: string;
  install: string;
  code: string;
  guide: string;
}

const REPO = 'https://github.com/kopees-org/kopees/blob/main';

export const SITE_SDKS: SiteSdk[] = [
  {
    key: 'react-native',
    name: 'React Native',
    logo: 'react',
    installLabel: 'With or without Expo',
    install: 'npm install @kopees/react-native @kopees/core expo-font',
    code: `import { OnboardingFlow } from '@kopees/react-native';

<OnboardingFlow
  apiUrl="https://api.kopees.com"
  publishableKey="kp_pub_…"
  placement="main_onboarding"
  userId={user.id}
  fallback={builtInFlow}
  onComplete={({ answers }) => save(answers)}
/>`,
    guide: `${REPO}/docs/QUICK_START.md`,
  },
  {
    key: 'ios',
    name: 'iOS',
    logo: 'swift',
    installLabel: 'In Xcode: File, Add Package Dependencies',
    install: 'https://github.com/kopees-org/kopees-ios',
    code: `import Kopees

KopeesOnboarding(
    placement: "main_onboarding",
    userId: user.id,
    fallback: builtInFlow,
    configuration: KopeesConfiguration(
        apiURL: "https://api.kopees.com",
        publishableKey: "kp_pub_…"
    )
) { result in
    save(result.answers)
}`,
    guide: `${REPO}/packages/ios/README.md`,
  },
  {
    key: 'android',
    name: 'Android',
    logo: 'android',
    installLabel: 'In app/build.gradle.kts, under dependencies',
    install: 'implementation("com.kopees:kopees-android:0.3.1")',
    code: `import com.kopees.sdk.*

KopeesOnboarding(
    placement = "main_onboarding",
    userId = user.id,
    fallback = builtInFlow,
    onComplete = { result -> save(result.answers) },
    configuration = KopeesConfiguration(
        apiUrl = "https://api.kopees.com",
        publishableKey = "kp_pub_…",
    ),
)`,
    guide: `${REPO}/packages/android/README.md`,
  },
  {
    key: 'flutter',
    name: 'Flutter',
    logo: 'flutter',
    installLabel: 'In your project folder',
    install: 'flutter pub add kopees',
    code: `import 'package:kopees/kopees.dart';

KopeesOnboarding(
  placement: 'main_onboarding',
  userId: user.id,
  fallback: builtInFlow,
  onComplete: (result) => save(result.answers),
  configuration: const KopeesConfiguration(
    apiUrl: 'https://api.kopees.com',
    publishableKey: 'kp_pub_…',
  ),
)`,
    guide: `${REPO}/packages/flutter/README.md`,
  },
];
