# Simulator check

An Xcode UI test that goes through the demo app on an iPhone simulator, plus a proxy that makes the network slow, broken or offline. The full list of scenarios is in `../TESTING.md`.

**Last run: 2026-12-23, iPhone 17 simulator (iOS 27.2), Release build. All five tests pass.**

- **Flow:** every screen in dark and light, a required question can't be skipped, the notification prompt appears, and answers arrive.
- **Screen readers:** buttons, headings, quiz options ("radio button, checked"), the progress bar and disabled buttons report what they are. This reads the accessibility tree; nobody has listened to VoiceOver yet.
- **Network:** slow, dripping, failing, broken and offline responses use the saved flow, or the bundled one, within the 700 ms limit. The app recovers when the network does.
- **Timings:** the first screen was ready in 50 ms from the saved flow, the others in 3 to 6 ms, and the app starts in about 1.8 s. A simulator on a Mac is much faster than a phone.
- **Found and fixed:** iOS keeps its own copy of responses. After one broken response, an app without a saved flow showed the bundled flow until the next publish. The SDK now asks once more for the whole flow.
- **Not covered:** 60 fps, VoiceOver and TalkBack. The maintainer also tried the app by hand on an Android phone and an iPhone 16 (2026-12-24): both look right.

**To run it**


1. In a separate clone: `npm install`, build core and react-native, `npm install` in `examples/expo-demo`, then `npx expo prebuild --platform ios --no-install` and `pod install` in `ios/`.
2. Build with `-configuration Release -sdk iphonesimulator ONLY_ACTIVE_ARCH=YES` and install it with `xcrun simctl install`.
3. Start a test API (`PORT=8797 npx tsx src/server.ts` in `apps/api`) and `node proxy.mjs`, so production results get no test users.
4. Set `OUTDIR` in `DeviceCheck.swift` to a folder for screenshots. Make the project with `ruby gen.rb` (needs the `xcodeproj` gem, which comes with CocoaPods) and run `xcodebuild test -scheme DeviceCheck`.
5. Run all five tests, then VoiceOver by hand on a real iPhone. A simulator says nothing about 60 fps: that needs a real phone, and a low-end Android with a slow network.
