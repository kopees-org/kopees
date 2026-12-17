# @kopees/react-native

The Kopees SDK for React Native and Expo. It renders server-driven onboarding flows **natively** in your app, and you can change them over the air from [Kopees Studio](https://github.com/kopees-org/kopees) without an App Store release.

- **Never blocks your app.** It waits at most 700 ms for the network, then uses the last cached flow, then the `fallback` you bundle.
- **Pure TypeScript.** No native modules. You pass in haptics, permissions, Lottie and storage through props.
- **Validated.** Every payload is checked with the `@kopees/core` schema before it renders.

## Install

```bash
npm install @kopees/react-native @kopees/core
```

## Use

```tsx
import { OnboardingFlow } from '@kopees/react-native';
import { DEMO_FLOW } from '@kopees/core';

export function Onboarding() {
  return (
    <OnboardingFlow
      apiUrl="https://api.kopees.com" // or your self-hosted API
      placement="onboarding"
      userId={currentUser.id}
      fallback={DEMO_FLOW}           // shown if the network and cache are unavailable
      onComplete={({ answers }) => saveAnswers(answers)}
    />
  );
}
```

Optional props include `storage` (for example AsyncStorage, to cache flows), `onHaptic`, `onRequestPermission`, `renderLottie`, `customScreens`, `userAttributes`, `colorScheme` and `timeoutMs`. For lower-level use there is `KopeesClient`, which fetches a flow with the same cache and fallback logic.

A complete, runnable app is in [`examples/expo-demo`](https://github.com/kopees-org/kopees/tree/main/examples/expo-demo).

## License

[Apache-2.0](./LICENSE)
