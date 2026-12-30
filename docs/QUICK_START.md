# Quick start

Get an onboarding flow from Studio into your app: React Native or Expo, iOS (Swift), Android (Kotlin) or Flutter. You need an app you can run.

## 1. Choose where Kopees runs

- **Hosted:** sign in at [app.kopees.com](https://app.kopees.com) with your email, GitHub or Google. The API is `https://api.kopees.com`.
- **On your computer:** no account or key needed.

  ```bash
  git clone https://github.com/kopees-org/kopees.git
  cd kopees
  npm install
  npm run dev
  ```

  Studio opens at http://localhost:5173 and the API runs at http://localhost:8787. Restarting the API clears your changes, unless you [give it a database](SELF_HOSTING.md#a-node).

## 2. Make a flow and publish it

1. In Studio, open **Templates** and pick one, or choose **New flow** on the **Flows** page.
2. Click anything on the phone to change it. The play button lets you tap through the flow.
3. Press **Publish**.

The first flow you publish in a campaign goes to everyone. For later flows, choose in **Campaigns** how many people get each one. Publishing a flow that is already live changes what people see the next time they open it. Example reviews in a template must be replaced or removed first. Studio also warns about text that can't be read in light or dark mode, except on photos: look at those screens in both.

## 3. Add the SDK

The steps below are for React Native and Expo. For an app in Swift, Kotlin or Flutter, open **Connect app** in Studio and pick your platform, or read the guide for [iOS](../packages/ios/README.md), [Android](../packages/android/README.md) or [Flutter](../packages/flutter/README.md). Then go on with [step 4](#4-check-that-it-works).

Using an AI coding agent? **Connect app** has a prompt for each platform that does this step in your project.

```bash
npm install @kopees/react-native @kopees/core
```

On the hosted version, open **Connect app** in Studio and create a **publishable key**. It can only read flows and send analytics, so it's safe to ship in your app. A server you run with a single workspace doesn't need one.

```tsx
import { OnboardingFlow } from '@kopees/react-native';
import { DEMO_FLOW } from '@kopees/core';

export function Onboarding({ userId, onDone }: { userId: string; onDone: () => void }) {
  return (
    <OnboardingFlow
      apiUrl="https://api.kopees.com"
      publishableKey="kp_pub_…"
      placement="main_onboarding"
      userId={userId}
      fallback={DEMO_FLOW}
      debug={__DEV__}
      onComplete={({ answers }) => {
        console.log(answers);
        onDone();
      }}
    />
  );
}
```

- **`placement`** is the name of the spot in your app. **Connect app** shows this code with yours filled in.
- **`userId`** decides which flow someone gets in an A/B test, so keep it the same between launches. Use a random id, not an email address or a name.
- **`fallback`** is shown on a first launch without a network. Replace `DEMO_FLOW` with your own flow before you release.
- **On a real phone**, `localhost` is the phone itself. Use your computer's address on the network, such as `http://192.168.1.20:8787`.

## 4. Check that it works

Run your app with **Connect app** open in Studio. Your app appears there, with a check for each step: the SDK reached Kopees, the flow was delivered, and analytics are arriving.

If the wrong flow shows, look for lines starting with `[Kopees]` in your console:

| Message | What to do |
|---|---|
| 404 | Nothing is published under this placement. Compare the name with the one in **Connect app** |
| 401 | The key is wrong or revoked. Create a new one in **Connect app** |
| 426 | The flow needs a newer SDK. Update the SDK |
| Can't reach the API | Check `apiUrl`, and `localhost` on a real phone |

To see what your app gets back, open the flow in Studio and click **Output** above the phone. It lists every answer with its key, type and values, and updates as you edit. Play the flow to see real answers. **Copy for AI agent** gives you the setup, the answers and the code for your SDK as one text to paste into a coding agent.

## 5. Make it yours

These are the names in React Native. The native SDKs have the same options in `KopeesOptions`, and save flows by themselves.

- **Save flows between launches:** pass `storage` (AsyncStorage works). People then see your latest flow even when they're offline.
- **Ask for permissions:** pass `onRequestPermission`. It shows the system dialog and returns `'granted'` or `'denied'`.
- **Use what your app knows:** pass `userAttributes={{ plan: 'team' }}` and write `{{attr.plan}}` in any text.
- **Show your own screen inside a flow:** pass `customScreens`, and add a [custom block](BLOCKS.md#custom).

## What gets sent to Kopees

The SDK sends the `userId` you chose, which screens were seen, when, and the options and numbers people pick. **Text they type isn't sent**, only that they filled in the field; your app gets it in `onComplete`. SDK versions up to 0.6 do send typed text, so update if you use one. Tell people about this in your own privacy policy. `userAttributes` stay on the phone.

## Next

- [Block reference](BLOCKS.md): everything a screen can contain.
- [Self-hosting](SELF_HOSTING.md): run Kopees on your own server.
- [Connect an AI agent](../README.md#connect-an-ai-agent-mcp): let Claude Code, Cursor and others edit flows.
- [Demo app](../examples/expo-demo/README.md): a complete Expo app. There is one in [Swift](../examples/ios-demo/README.md), one in [Kotlin](../examples/android-demo/README.md) and one in [Flutter](../examples/flutter-demo/README.md) too.
