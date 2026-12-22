# Simulator check (work in progress)

An Xcode UI test that goes through the demo app on an iPhone simulator, plus a proxy that makes the network slow, broken or offline. The full list of scenarios is in `../TESTING.md`.

**State on 2026-12-23: paused, not a passed check.** One partial run, with the SDK before the accessibility change:

- The Release app builds and starts, the bundled flow opens, and a required question can't be skipped.
- Buttons and quiz options had no role, and a picked option wasn't reported as selected. `OnboardingFlow.tsx` on this branch adds roles, names and states. That change type-checks but hasn't run on a device yet.
- Known problem in the test, not the app or SDK as far as we know: typing the custom URL lost characters (`h://localhost:8796`), so every load used the fallback flow. Network, cache and timing results are therefore still missing. Paste the URL, or type it slowly, and check the field before going on.

**To continue**

1. In a separate clone: `npm install`, build core and react-native, `npm install` in `examples/expo-demo`, then `npx expo prebuild --platform ios --no-install` and `pod install` in `ios/`.
2. Build with `-configuration Release -sdk iphonesimulator ONLY_ACTIVE_ARCH=YES` and install it with `xcrun simctl install`.
3. Start a test API (`PORT=8797 npx tsx src/server.ts` in `apps/api`) and `node proxy.mjs`, so production results get no test users.
4. Set `OUTDIR` in `DeviceCheck.swift` to a folder for screenshots. Make the project with `ruby gen.rb` (needs the `xcodeproj` gem, which comes with CocoaPods) and run `xcodebuild test -scheme DeviceCheck`.
5. Run all four tests, then VoiceOver by hand on a real iPhone. A simulator says nothing about 60 fps: that needs a real phone, and a low-end Android with a slow network.
