# Flutter demo

A Flutter app that runs the [Flutter SDK](../../packages/flutter) on a simulator, an emulator or a phone. It lists the starter templates, opens a placement from Kopees Cloud, your computer or another server, and shows a log.

```bash
flutter run
```

It needs Flutter 3.47 or later, because its own panel uses the `material_ui` package. The SDK itself works with older versions.

For a real iPhone, pick your team in Xcode (`ios/Runner.xcworkspace`) and change the bundle identifier to one of your own. Flutter also writes your team into the project when you build. Don't commit either.

"Simulator" is `npm run dev:api` on your computer, which only a simulator or emulator can reach that way. On a phone, pick "Custom" and type your computer's address on the network, such as `http://192.168.1.10:8787`.

The "Feature check" flow shows video, icons, fonts, sounds, touch, tilting, shaking and results, one per screen, and each screen says what you should see. It comes from `scripts/feature-check.mjs`.

The part to copy into your own app is `OnboardingScreen` in `lib/main.dart`. The players for video and sound and the motion sensor are in `lib/players.dart`.

For screenshots, one screen can be opened directly:

```bash
xcrun simctl launch booted com.kopees.flutterdemo --route=/nutrition/height/dark
adb shell am start -S -n com.kopees.flutterdemo/.MainActivity --es screen /nutrition/height/dark
```
