# Native iOS demo

A SwiftUI app that runs the [native iOS SDK](../../packages/ios) on a simulator or an iPhone. It lists the starter templates, opens a placement from Kopees Cloud, your Mac or another server, and shows a log.

1. Open `KopeesDemo.xcodeproj` in Xcode 16 or later.
2. For a real phone, pick your team under **Signing & Capabilities** and change the bundle identifier to one of your own. Don't commit either.
3. Press Run.

"This Mac" is `npm run dev:api` at `localhost:8787`, which only a simulator can reach. On a phone, pick "Other" and type your Mac's address on the network. Only `https` addresses work there unless you allow others in the app's settings.

The part to copy into your own app is `OnboardingScreen` in `KopeesDemo/KopeesDemoApp.swift`.

For screenshots, one screen can be opened directly:

```bash
xcrun simctl launch booted com.kopees.nativedemo -template nutrition -screen height -mode dark
```
