# Native Android demo

A Compose app that runs the [native Android SDK](../../packages/android) on an emulator or a phone. It lists the starter templates, opens a placement from Kopees Cloud, your computer or another server, and shows a log.

In Android Studio, open `packages/android` and run `demo`. Or from a terminal, in `packages/android`:

```bash
./gradlew :demo:installRelease
```

"Emulator" is `npm run dev:api` on your computer, which only an emulator can reach that way. On a phone, pick "Custom" and type your computer's address on the network, such as `http://192.168.1.10:8787`.

The "Feature check" flow shows video, icons, fonts, sounds, touch, tilting, shaking and results, one per screen, and each screen says what you should see. It comes from `scripts/feature-check.mjs`.

The part to copy into your own app is `OnboardingScreen` in `MainActivity.kt`.

For screenshots, one screen can be opened directly:

```bash
adb shell am start -S -n com.kopees.nativedemo/.MainActivity --es template nutrition --es screen height --es mode dark
```
