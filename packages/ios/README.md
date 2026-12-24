# Kopees for iOS

The native Kopees SDK for iPhone and iPad apps written in Swift. It draws onboarding flows with **SwiftUI**, and you can change them over the air from [Kopees Studio](https://github.com/kopees-org/kopees) without an App Store release.

- **Never blocks your app.** It waits at most 0.7 seconds for the network, then uses the last saved flow, then the one in your app.
- **No dependencies.** Only Apple's own frameworks.
- **Checked.** A flow is shown only if it follows the same rules as in Studio and the React Native SDK.

It needs iOS 16 or later.

## Install

The package isn't published on its own yet. Until it is, add this folder to your Xcode project: **File → Add Package Dependencies → Add Local**, then pick `packages/ios`.

## Use

```swift
import Kopees
import SwiftUI

struct Onboarding: View {
    // onboarding.json in your app. It's shown if there is no network and no saved flow.
    private let offlineFlow = try! KopeesFlow(named: "onboarding")

    var body: some View {
        KopeesOnboarding(placement: "onboarding", userId: currentUser.id, fallback: offlineFlow) { result in
            save(result.answers)
        }
    }
}
```

Save the flow that's live now as `onboarding.json` and add it to your app target. Do it again before each release:

```bash
curl -H "X-API-Key: kp_pub_…" "https://api.kopees.com/v1/flows/onboarding?userId=build" -o onboarding.json
```

In a UIKit app, show it with `UIHostingController(rootView:)`.

### Where flows come from

```swift
KopeesConfiguration(
    apiURL: "https://api.kopees.com",  // or your own server
    publishableKey: "kp_pub_…",        // Studio → Connect app. Safe to ship: it only reads flows and sends analytics.
    timeout: 0.7,
    debug: false                       // true prints each request and decision
)
```

### Options

All of them are optional, in `KopeesOptions`:

| Option | What it does |
|---|---|
| `colorMode` | Always light or dark. Otherwise it follows the phone. |
| `attributes` | What you know about the person, for copy like `{{attr.plan}}` and for rules. It stays on the phone. |
| `requestPermission` | Shows the system's question and returns whether the person said yes. Without it, the answer is no. |
| `customScreens` | Your own SwiftUI views, by the name used in the flow. |
| `image` | A picture in your app, by name. Your asset catalog by default. |
| `lottie` | Draws Lottie animations with the player your app uses. Without it, they are left out. |
| `haptics` | Small vibrations when something is picked. On by default. |
| `loading` | Shown while the flow loads, for the time limit at most. |
| `onDismiss` | Adds a close button. |
| `onColorModeChange`, `onScreenTiming` | Tell your app about a switch to light or dark, and how long each screen took. |
| `nextImageBaseURL` | Your Next.js site, to resize pictures that ask for it. |

## Check your setup

Open **Connect app** in Studio and start your app: it appears there live. From code:

```swift
let report = await KopeesClient(userId: "test", configuration: configuration).verify(placement: "onboarding")
print(report.message)
```

## What analytics gets

Each event has your `userId`, the screen and the time. Choices and numbers are sent, but **text people type isn't**: analytics only learns that a field was filled in. Your app gets everything in `onComplete`. Values that your own screens set with `setAnswer` are sent, so don't pass anything private there.

## Work on the SDK

```bash
npm run build && npm run native-data   # from the repo root, after a change to the flow format or a drawing
swift test                             # in packages/ios
```

`Sources/Kopees/Generated` and the test fixtures are written by `npm run native-data` from the TypeScript packages, so the format, the drawings and the engine's expected answers have one source. Why it's built this way: [ADR 0002](../../docs/adr/0002-native-sdks.md). An app to try it with: [`examples/ios-demo`](../../examples/ios-demo).

## License

[Apache-2.0](./LICENSE)
