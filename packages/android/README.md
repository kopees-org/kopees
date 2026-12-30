# Kopees for Android

The native Kopees SDK for Android apps written in Kotlin. It draws onboarding flows with **Jetpack Compose**, and you can change them over the air from [Kopees Studio](https://github.com/kopees-org/kopees) without a Play Store release.

- **Never blocks your app.** It waits at most 0.7 seconds for the network, then uses the last saved flow, then the one in your app.
- **Small.** It only uses Compose and other AndroidX libraries that Compose apps already have.
- **Checked.** A flow is shown only if it follows the same rules as in Studio and the other SDKs.

It needs Android 7 (API 24) or later.

## Install

```kotlin
// app/build.gradle.kts, with mavenCentral() in your repositories
dependencies { implementation("com.kopees:kopees-android:0.2.0") }
```

## Use

```kotlin
// onboarding.json in src/main/assets. It's shown if there is no network and no saved flow.
val offlineFlow = KopeesFlow.fromAssets(context, "onboarding.json")

setContent {
    KopeesOnboarding(
        placement = "onboarding",
        userId = currentUser.id,
        fallback = offlineFlow,
        onComplete = { result -> save(result.answers) },
    )
}
```

Save the flow that's live now as `onboarding.json` and put it in your app's assets. Do it again before each release:

```bash
curl -H "X-API-Key: kp_pub_…" "https://api.kopees.com/v1/flows/onboarding?userId=build" -o onboarding.json
```

In an app with XML layouts, show it in a `ComposeView`. The person keeps their place when the phone is turned, and the back button goes to the screen before.

### Where flows come from

```kotlin
KopeesConfiguration(
    apiUrl = "https://api.kopees.com",  // or your own server
    publishableKey = "kp_pub_…",        // Studio → Connect app. Safe to ship: it only reads flows and sends analytics.
    timeoutMillis = 700,
    debug = false,                      // true prints each request and decision
)
```

### Options

All of them are optional, in `KopeesOptions`:

| Option | What it does |
|---|---|
| `colorMode` | Always light or dark. Otherwise it follows the phone. |
| `attributes` | What you know about the person, for copy like `{{attr.plan}}` and for rules. It stays on the phone. |
| `requestPermission` | Shows the system's question and returns whether the person said yes. Without it, the answer is no. |
| `customScreens` | Your own composables, by the name used in the flow. |
| `image` | A picture in your app, by name. Your drawables by default. If you shrink resources, [keep](https://developer.android.com/build/shrink-code#keep-resources) the ones only a flow names. |
| `lottie` | Draws Lottie animations with the player your app uses. Without it, people see the animation's still picture, if it has one. |
| `haptics` | Small vibrations when something is picked. On by default. |
| `sounds` | Sounds that a flow plays. On by default. A phone on silent stays silent, and other apps' music goes on. |
| `loading` | Shown while the flow loads, for the time limit at most. |
| `onDismiss` | Adds a close button. |
| `onColorModeChange`, `onScreenTiming` | Tell your app about a switch to light or dark, and how long each screen took. |
| `nextImageBaseUrl` | Your Next.js site, to resize pictures that ask for it. |

Videos need no option: the SDK plays them, without sound, after their still picture is there. When animations are off on the phone, people see the picture. Fonts, shaking and tilting need none either: the SDK downloads a flow's fonts and reads the sensor itself, without asking people for a permission.

## Check your setup

Open **Connect app** in Studio and start your app: it appears there live. From code:

```kotlin
val report = KopeesClient(context, userId = "test", configuration).verify("onboarding")
println(report.message)
```

## What analytics gets

Each event has your `userId`, the screen and the time. Choices and numbers are sent, but **text people type isn't**: analytics only learns that a field was filled in. Your app gets everything in `onComplete`. Values that your own screens set with `setAnswer` are sent, so don't pass anything private there.

## Work on the SDK

It needs JDK 17 and the Android SDK, with `ANDROID_HOME` set.

```bash
npm run build && npm run native-data   # from the repo root, after a change to the flow format or a drawing
./gradlew testDebugUnitTest            # in packages/android
```

`GeneratedData.kt` and the test cases are written by `npm run native-data` from the TypeScript packages. The test cases are the ones in `packages/ios/Tests`, so both native SDKs must give the same answers. Why it's built this way: [ADR 0002](../../docs/adr/0002-native-sdks.md). An app to try it with: [`examples/android-demo`](../../examples/android-demo).

### Release

For maintainers. Raise `SDK_VERSION` in `KopeesClient.kt`, merge, then run **Release Android SDK** under Actions on GitHub. It tests, signs and uploads the library. When it's done, press **Publish** at [central.sonatype.com](https://central.sonatype.com/publishing/deployments). A published version can't be changed or removed. Once it's on Maven Central, change the version under Install here, in `apps/studio/src/sdkSetup.ts`, `apps/site/src/sdks.ts` and `packages/mcp/src/sdkCode.ts`.

Setting it up, once:

1. On GitHub, add an environment named `maven-central` that only `main` can use and that waits for a maintainer's approval.
2. Make a signing key and send its public half to a key server. Keep a copy of the key and its passphrase in a password manager.

   ```bash
   gpg --quick-generate-key "Team Kopees <team@kopees.com>" rsa4096 sign never
   gpg --keyserver keyserver.ubuntu.com --send-keys "$(gpg --list-keys --with-colons team@kopees.com | awk -F: '/^fpr/ { print $10; exit }')"
   ```

3. Make a user token on [central.sonatype.com](https://central.sonatype.com/usertoken), then store everything with the [GitHub CLI](https://cli.github.com). Each of the last three commands asks for the value and doesn't show it.

   ```bash
   gpg --armor --export-secret-keys team@kopees.com | gh secret set SIGNING_KEY --env maven-central
   gh secret set SIGNING_PASSWORD --env maven-central
   gh secret set MAVEN_CENTRAL_USERNAME --env maven-central
   gh secret set MAVEN_CENTRAL_PASSWORD --env maven-central
   ```

## License

[Apache-2.0](./LICENSE)
