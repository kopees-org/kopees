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

Optional props include `publishableKey` (a `kp_pub_…` key from Studio → Connect app; it can only read flows and send analytics, so it's safe to ship), `appVersion` (shown in Studio's live status), `debug`, `storage` (for example AsyncStorage, to cache flows), `onHaptic`, `onPlaySound` (needed for sounds; see [Sounds](#sounds)), `watchMotion` (needed for shaking and tilting; see [Shaking and tilting](#shaking-and-tilting)), `onRequestPermission`, `renderLottie`, `renderVideo` (plays a flow's videos with the player your app uses, such as `expo-video`; call its `onReady` when the first frame is there, and people see the still picture until then; [the demo app has an example](https://github.com/kopees-org/kopees/blob/main/examples/expo-demo/src/integrations.tsx)), `loadFont` (needed for fonts chosen in Studio; see [Fonts](#fonts)), `customScreens`, `userAttributes`, `colorScheme`, `timeoutMs`, `androidInsets` (the space to keep free at the top and bottom on Android, such as `useSafeAreaInsets()`; without it, a full-screen flow keeps clear of the system bars by itself), `renderLoading` (shown while the flow loads, for `timeoutMs` at most) and `onScreenTiming` (how many milliseconds each screen took to be ready: the first one from opening onboarding, the others from the tap). For lower-level use there is `KopeesClient`, which fetches a flow with the same cache and fallback logic.

## Fonts

A flow can use any of 2,000 fonts, or your own. React Native can't load a font by itself, so pass a function that does. With `expo-font`:

```tsx
import * as Font from 'expo-font';

<OnboardingFlow loadFont={(name, url) => Font.loadAsync({ [name]: url })} /* … */ />
```

Fonts load right after the flow, within the same `timeoutMs`. One that isn't there by then replaces the phone's own font as soon as it arrives. Without `loadFont`, or when a font can't be loaded, text shows in the phone's font with the same weight. The phone's own styles (rounded, serif, condensed, monospace) never need `loadFont`.

## Sounds

A flow can play a sound when someone taps, picks an answer or opens a screen. Pass `onPlaySound` with the player your app uses, and return how to stop it. With `expo-audio`:

```tsx
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

<OnboardingFlow
  onPlaySound={({ url, volume, loop }) => {
    let player: AudioPlayer | undefined;
    let stopped = false;
    // A phone on silent stays silent, and other apps' music goes on.
    setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' })
      .catch(() => undefined)
      .then(() => {
        if (stopped) return;
        const now = createAudioPlayer(url);
        player = now;
        now.volume = volume;
        now.loop = loop;
        now.addListener('playbackStatusUpdate', (status) => {
          if (status.didJustFinish && !loop) now.remove();
        });
        now.play();
      });
    return () => {
      stopped = true;
      // `remove` alone lets it play on.
      player?.pause();
      player?.remove();
    };
  }}
  /* … */
/>
```

Your player decides what happens in silent mode. Set the audio mode before each sound, as above, and not only once: on iOS, `expo-video` makes the whole app play in silent mode as soon as a video plays, even a muted one.

Without `onPlaySound`, flows are silent. Sounds that repeat are stopped when people leave the screen. The others play to their end.

## Shaking and tilting

A flow can react when people shake the phone, and pictures can follow when they tilt it. Pass `watchMotion` with the accelerometer your app uses. With `expo-sensors`:

```tsx
import { Accelerometer } from 'expo-sensors';

<OnboardingFlow
  watchMotion={(listener) => {
    Accelerometer.setUpdateInterval(20);
    const subscription = Accelerometer.addListener(listener);
    return () => subscription.remove();
  }}
  /* … */
/>
```

On Android 12 and newer, `expo-sensors` gives only 5 readings a second unless the app has the permission `HIGH_SAMPLING_RATE_SENSORS`. That's too few to notice a shake. Add it to `app.json` (people aren't asked anything), and build the app again:

```json
{ "expo": { "android": { "permissions": ["HIGH_SAMPLING_RATE_SENSORS"] } } }
```

The SDK only listens on screens that react. It expects the numbers in g, as iOS and Android give them. Without `watchMotion`, these screens still work, and don't react.

## Check your setup

Open **Connect app** in Kopees Studio and launch your app. It appears there live within a second, with a checklist: SDK reached Kopees, flow delivered, analytics arriving.

From code:

```ts
import { verifyKopeesSetup } from '@kopees/react-native';

verifyKopeesSetup({ apiUrl: 'https://api.kopees.com', placement: 'onboarding', publishableKey: 'kp_pub_…' });
// [Kopees] ✓ Kopees is set up: "onboarding" v6 (variant control) from https://api.kopees.com in 142 ms.
```

Set `debug` (for example `debug={__DEV__}`) to log each request and decision. In development builds, the SDK also warns when it falls back to the cached or bundled flow and says why: wrong placement (404), rejected key (401), an SDK too old for the flow (426), or an `apiUrl` the device can't reach. `loadFlow()` returns the same information as `diagnostics`.

The SDK sends its version, the OS and your `appVersion` as headers with each request, so Studio can show which builds are live. These headers carry no user or device identifiers.

## What analytics gets

Each event has your `userId`, the screen and the time. For answers, choices and numbers are sent, but **text people type isn't**: analytics only learns that a field was filled in. Your app gets everything in `onComplete`. Values that your own `customScreens` set with `onSetAnswer` are sent, so don't pass anything private there.

A complete, runnable app is in [`examples/expo-demo`](https://github.com/kopees-org/kopees/tree/main/examples/expo-demo).

## License

[Apache-2.0](./LICENSE)
