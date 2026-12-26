# ADR 0002: Native SDKs for iOS, Android and Flutter

- **Status:** accepted by the maintainer on 2026-12-24: build them before launch, iOS first. Flutter was added the same day
- **Date:** 2026-12-24

## The problem

Kopees draws flows in React Native apps only. Many iPhone and Android apps are written in Swift or Kotlin, and adding React Native to one for its onboarding is too much. Until now the plan was a native iOS SDK after launch.

A second and third SDK can drift from the first: a rule that means something else, a check that lets a broken flow through, a sticker that looks different.

## Options

| | A. Written natively, tested against the TypeScript engine | B. The TypeScript engine inside, drawn natively | C. A web view |
|---|---|---|---|
| **Feels native** | Yes | Yes | No |
| **Works offline, starts at once** | Yes | Yes, after starting a JavaScript engine | Slower to start |
| **What ships in the app** | Only native code | A JavaScript engine too on Android; iOS has one built in | Web files |
| **Risk of drifting** | Needs tests that catch it | None in the engine, the same in drawing | None |
| **Easy to debug for native teams** | Yes | Two languages | No |

## Decision: A, with everything that can be shared generated

- **SwiftUI** on iOS 16 and later, and **Jetpack Compose** on Android. No other dependencies.
- **Generated, not copied by hand.** `npm run native-data` reads the TypeScript packages and writes the flow format (every field, limit and default from the Zod schema) and all drawings (stickers, illustrations and patterns). It stops with an error when the schema uses a rule it doesn't know.
- **The same answers.** The same command writes test cases with the TypeScript engine's results: thousands of altered flows that must be accepted or refused alike, light and dark themes, paths through flows, filled-in copy, conditions and number pickers. The native tests must match all of them.
- **The same promises as the React Native SDK:** a time limit, a saved flow, the flow in the app, no crash, and no typed text in analytics.

**Where the code lives:** in this repository, `packages/ios` and `packages/android`, because a change to the flow format has to reach every SDK in one pull request. The Swift Package Manager needs `Package.swift` at the top of a repository, so `scripts/release-ios.sh` copies each release to [`kopees-org/kopees-ios`](https://github.com/kopees-org/kopees-ios), which nobody edits by hand. The Android library will go to Maven Central from here.

**On Android:** the library supports Android 7 (API 24) and later. It keeps the person's place in a `ViewModel`, so turning the phone doesn't start onboarding over, and the system's back button goes to the screen before.

**On Flutter:** a third port, in Dart, in `packages/flutter`. Wrapping the iOS and Android SDKs in a plugin would have been less code, but every app would then carry two native libraries, and the flow couldn't show widgets of the app inside it. It uses Flutter's basic widgets only: no plugins, and not the Material or Cupertino libraries, which are leaving the framework. Opening links, asking for permissions and reading the app's version need a plugin in Flutter, so the app passes those in. It supports Flutter 3.35 and later.

## What we give up

- A new element or property has to be drawn in five places instead of two: React Native, Studio's preview, SwiftUI, Compose and Flutter. The generated format and the tests find a missing field, but not a missing picture. Side-by-side screenshots do.
- An older app can't show a new element. As before, the server doesn't send a flow with a newer schema version to it, and the app shows its own.
- Before iOS 17, a swiped row of cards stops where the finger leaves it instead of at a card.
- Android has no rounded system letters, so the "rounded" style uses a medium weight, as in the React Native SDK. Before Android 12 a blurred background is a softened small copy, because the system has no blur. Before Android 9, photos that are stored on their side aren't turned.
