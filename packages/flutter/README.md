# Kopees for Flutter

The Kopees SDK for Flutter apps on iPhone and Android. It draws onboarding flows with **Flutter's own widgets**, and you can change them over the air from [Kopees Studio](https://github.com/kopees-org/kopees) without a store release.

- **Never blocks your app.** It waits at most 0.7 seconds for the network, then uses the last saved flow, then the one in your app.
- **Small.** Only Dart, and no other packages.
- **Checked.** A flow is shown only if it follows the same rules as in Studio and the other SDKs.

It needs Flutter 3.35 or later.

## Install

```bash
flutter pub add kopees
```

Then add the flow that your app shows without a network:

```yaml
# pubspec.yaml
flutter:
  assets:
    - assets/onboarding.json
```

## Use

```dart
late final KopeesFlow offlineFlow;

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Shown if there is no network and no saved flow.
  offlineFlow = await KopeesFlow.fromAsset('assets/onboarding.json');
  runApp(const MyApp());
}

// Give it the whole screen: the body of a route, or of a Scaffold without an app bar.
KopeesOnboarding(
  placement: 'onboarding',
  userId: user.id,
  fallback: offlineFlow,
  onComplete: (result) => save(result.answers),
)
```

Save the flow that's live now as `assets/onboarding.json`. Do it again before each release:

```bash
curl -H "X-API-Key: kp_pub_…" "https://api.kopees.com/v1/flows/onboarding?userId=build" --create-dirs -o assets/onboarding.json
```

On Android, the back button goes to the screen before. In a `Scaffold`, set `resizeToAvoidBottomInset: false`: the flow makes room for the keyboard itself.

### Where flows come from

```dart
const KopeesConfiguration(
  apiUrl: 'https://api.kopees.com', // or your own server
  publishableKey: 'kp_pub_…',       // Studio → Connect app. Safe to ship: it only reads flows and sends analytics.
  timeout: Duration(milliseconds: 700),
  appVersion: '1.4.0',              // to compare versions in Studio, from package_info_plus for example
  debug: false,                     // true prints each request and decision
)
```

### Options

All of them are optional, in `KopeesOptions`:

| Option | What it does |
|---|---|
| `colorMode` | Always light or dark. Otherwise it follows the phone. |
| `attributes` | What you know about the person, for copy like `{{attr.plan}}` and for rules. It stays on the phone. |
| `requestPermission` | Shows the system's question and returns whether the person said yes, with `permission_handler` for example. Without it, the answer is no. |
| `openUrl` | Opens a link of a flow. Pass `launchUrl` from `url_launcher`. Without it, links do nothing. |
| `customScreens` | Your own widgets, by the name used in the flow. |
| `image` | A picture in your app, by name. By default the name is an asset's, such as `assets/hero.png`. |
| `lottie` | Draws Lottie animations with the player your app uses. Without it, people see the animation's still picture, if it has one. |
| `video` | Draws videos with the player your app uses, such as `video_player`, without sound. Call `video.onReady()` when the first frame is there. Without it, people see the video's still picture. |
| `playSound` | Plays a flow's sounds with the player your app uses, such as `audioplayers`, and returns how to stop one. Without it, flows are silent. |
| `accelerometer` | For flows that react to shaking or tilting. With `sensors_plus`: `() => accelerometerEventStream(samplingPeriod: SensorInterval.gameInterval).map((e) => (e.x, e.y, e.z))`. Without it, they don't react. |
| `haptics` | Small vibrations when something is picked. On by default. |
| `loading` | Shown while the flow loads, for the time limit at most. |
| `onDismiss` | Adds a close button. |
| `onColorModeChange`, `onScreenTiming` | Tell your app about a switch to light or dark, and how long each screen took. |
| `nextImageBaseUrl` | Your Next.js site, to resize pictures that ask for it. |

## Check your setup

Open **Connect app** in Studio and start your app: it appears there live. From code:

```dart
final report = await KopeesClient(userId: 'test', configuration: configuration).verify('onboarding');
print(report.message);
```

## What analytics gets

Each event has your `userId`, the screen and the time. Choices and numbers are sent, but **text people type isn't**: analytics only learns that a field was filled in. Your app gets everything in `onComplete`. Values that your own screens set with `setAnswer` are sent, so don't pass anything private there.

## Work on the SDK

```bash
npm run build && npm run native-data   # from the repo root, after a change to the flow format or a drawing
flutter test                           # in packages/flutter
```

`generated_data.dart` and the test cases are written by `npm run native-data` from the TypeScript packages. The test cases are the ones in `packages/ios/Tests`, so every SDK must give the same answers. Why it's built this way: [ADR 0002](https://github.com/kopees-org/kopees/blob/main/docs/adr/0002-native-sdks.md). An app to try it with: [`examples/flutter-demo`](https://github.com/kopees-org/kopees/tree/main/examples/flutter-demo).

## License

[Apache-2.0](./LICENSE)
