# Kopees Expo Demo

A small Expo app that runs the Kopees React Native SDK (`@kopees/react-native`) on your own iPhone or Android phone. You can watch flows render natively, publish changes from Studio, and see them arrive over the air.

It consumes the SDK straight from this monorepo (`packages/core/dist`, `packages/react-native/dist`) through `metro.config.js`. It is intentionally **not** an npm workspace, so it keeps its own React and React Native versions that match its Expo SDK.

## Run it on your phone

Install **Expo Go** on the phone (App Store or Play Store).

```bash
# Repo root: builds the SDK, then starts the Expo dev server and shows a QR code
npm install
npm run dev:expo
```

The app defaults to the **Hosted** API (`https://api.kopees.com`), so you don't need a local API. The terminal process is the Expo dev server, which sends the app's JavaScript to Expo Go. If the phone isn't on the same Wi-Fi as the Mac, use `npm run start:tunnel` inside `examples/expo-demo`.

Scan the QR code:
- **iOS:** use the Camera app, then tap the banner to open it in Expo Go. When asked, allow **Local Network** access. If you missed the prompt, go to Settings → Expo Go → Local Network.
- **Android:** use Expo Go and tap "Scan QR code".

In the app, tap **Health check**, then **Probe flow** (you should see `source: network`), then **Launch onboarding**.

**Local API instead (optional):** to test unpublished API or SDK server changes, run `npm run dev:api` at the root (port 8787, all interfaces) and pick **Local (LAN)** in the app. It points at `http://<your Mac's IP>:8787`, which is the same host Expo serves the bundle from. The phone must be on the same Wi-Fi.

## Test an over-the-air update

1. Open https://app.kopees.com, or local Studio with `npm run dev:studio` if you're using the Local target.
2. Change something visible, such as a heading or a color, then click **Publish** and confirm with **Publish vN**. Hosted publishes take up to about 60 seconds to reach every edge location. **Hosted publishes are production:** every app using that placement gets them.
3. In the app, tap **Probe flow**. The flow comes from `network` with the new content. If it says `cache`, the server returned 304 because nothing changed.
4. Tap **Launch onboarding** to see the change on device. No app rebuild is needed.

## Debug panel

| Control | What it does |
|---|---|
| API target | **Local (LAN)**, **Hosted** (`https://api.kopees.com`), **Custom URL**, or **Offline**. Offline uses an unroutable address, which forces the bundled `DEMO_FLOW` fallback. |
| Health check | `GET /health` against the target |
| Probe flow | Runs `KopeesClient.loadFlow()` directly and shows the source (network, cache or fallback), flow and variant, screen count, schema version and latency |
| Clear cache | Removes the SDK's AsyncStorage `@kopees:flow:*` entries |
| Placement / User ID | The placement to fetch. **New user ID** re-buckets you for A/B variants. |
| Color scheme / Timeout | Passed to `<OnboardingFlow colorScheme timeoutMs>`. The SDK's default timeout is 700ms. The demo defaults to 1500ms for Wi-Fi. |
| Event log | Haptics, permission requests and results, completion and dismissal, and probe results |
| Last completion | The `answers` map returned by `onComplete`, with a copy button |

While a flow is running, the small **✕** tab on the left edge returns to the panel, as does the Android back button.

## What the integration shows

The SDK has no native dependencies, so the host app injects these through props (see `App.tsx` and `src/integrations.tsx`):

| Prop | Implementation |
|---|---|
| `storage` | AsyncStorage adapter, so the cache and ETag survive restarts |
| `onHaptic` | `expo-haptics` |
| `onRequestPermission` | `expo-notifications` (push), `expo-location`, and `expo-tracking-transparency` (ATT, iOS). Each module is loaded lazily, and failures resolve to `denied`. |
| `renderLottie` | `lottie-react-native` |
| `renderVideo` | `expo-video` |
| `onPlaySound` | `expo-audio`, quiet when the phone is on silent |
| `watchMotion` | `expo-sensors` |
| `customScreens` | `NativePromo` (`src/CustomWelcome.tsx`). In Studio, add a **Custom** element with componentName `NativePromo`. |
| `fallback` | `DEMO_FLOW` from `@kopees/core` |

## Trying the templates

**Feature check**, at the top of the list, has a screen for each newer feature: video, icons and fonts, touch with sounds, tilting and shaking, a looping sound, and results. Each screen says what you should see. `npm run native-data` writes it from `scripts/feature-check.mjs`.

The start page lists every starter template from `packages/mcp/src/templates.ts`. Tap one to run it on the phone. It runs as a bundled flow with nothing to load, so it isn't published and doesn't show up in analytics. Photos in templates still need a connection.

## Working on the SDK

```bash
npm run sdk:watch     # tsc --watch for core and react-native. Metro hot-reloads dist changes.
npm run start:clear   # restart Metro with a clean cache if resolution looks stale
npm run typecheck
npm run bundle:check  # full iOS and Android Metro bundle without a device
```

## Troubleshooting

| Problem | Fix |
|---|---|
| Health check fails on LAN | Allow Local Network (iOS). Allow Node through the macOS firewall. Check that both devices are on the same Wi-Fi with no client isolation (guest networks often block it). |
| Always `fallback` | The API isn't reachable or the placement doesn't exist. Try a timeout of 3000ms. Run `curl http://<Mac-IP>:8787/v1/flows/main_onboarding?userId=x`. |
| Phone can't load the bundle at all | `npm run start:tunnel`. Use the **Hosted** target, because the LAN API isn't reachable through the tunnel. |
| "Unable to resolve @kopees/…" | `npm run sdk:build`, then `npm run start:clear` |
| Push or ATT prompt doesn't appear | Expo Go limits some permission APIs. The event log shows what happened. For full behavior, make a dev build: `npx expo run:ios --device` / `npx expo run:android --device`. |
| SafeAreaView deprecation warning | Harmless. It comes from the SDK's use of RN `SafeAreaView`, which is deprecated but still supported. |

There is a step-by-step device checklist in [TESTING.md](TESTING.md).
