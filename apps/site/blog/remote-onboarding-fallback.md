---
title: What Happens When Your Remote Onboarding Can't Load?
description: A server-driven first screen needs a backup. How Kopees falls back to a saved or built-in flow, and what that means for speed, security and scale.
date: 2026-12-31
card: What people see when your server is slow
color: #7fdcb0
screens: hiking-distance hiking-welcome
---

**In short:** Onboarding still opens. A Kopees SDK waits up to 700 milliseconds for the newest flow. If it doesn't arrive, the app shows the last flow it saved, or the one you shipped inside the app. No server has to answer for a new customer to get past your first screen.

It's the first question engineers ask about onboarding that comes from a server, and it's a fair one. Onboarding is the first thing a new customer sees, so it can't depend on a good connection. This post explains the backup, how to set it up, and what the same design does for speed, security and scale.

## Which flow do people see?

The app tries three places, in this order:

| | Where the flow comes from | When people see it |
| --- | --- | --- |
| 1 | **The server** | It answers within the time limit |
| 2 | **The saved copy** | The server doesn't answer in time, and this phone loaded a flow before |
| 3 | **The built-in flow** | There's no saved copy, such as on a first launch without a connection |

The app also moves on to the saved or built-in flow when:

- the server is down or answers with an error
- the publishable key is wrong or was revoked
- nothing is published under that name
- the published flow needs a newer SDK than the app has
- the flow fails the check every SDK runs before it shows one

The third place is easy to forget and matters most. A new customer has no saved copy, so the built-in flow is their only safety net. All four SDKs require one. Make it your real onboarding, not a placeholder.

## How do you set up the backup?

**1. Save your published flow into the app.** Use your own key and the name you publish under:

```bash
curl --fail -H "X-API-Key: kp_pub_..." \
  "https://api.kopees.com/v1/flows/main_onboarding?userId=build" \
  -o onboarding.json
```

If several flows are live, this saves the one that the user `build` gets. Check that it's the one you want.

**2. Pass it as `fallback`.** In React Native, also pass `storage`, or the saved copy is gone when the app closes:

```tsx
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FlowSchema } from '@kopees/core';
import { OnboardingFlow } from '@kopees/react-native';
import saved from './onboarding.json';

const builtIn = FlowSchema.parse(saved.flow);

export function Onboarding({ userId, onDone }) {
  return (
    <OnboardingFlow
      publishableKey="kp_pub_..."
      placement="main_onboarding"
      userId={userId}
      storage={AsyncStorage}
      fallback={builtIn}
      onComplete={onDone}
    />
  );
}
```

The iOS, Android and Flutter SDKs save the last flow by themselves, in the app's cache folder. The phone can clear that folder when it runs low on space, and then the built-in flow takes over. The **Connect app** page in Studio has the code for each SDK.

**3. Repeat step 1 before each app release.** Otherwise the backup slowly turns into last year's onboarding.

Pictures and fonts are the one thing to watch. A flow holds their addresses, not the files. Without a connection, a picture shows only if the phone still has it, so make sure your first screens make sense without theirs.

## Performance: how long can a first screen wait?

Not long. Android's guidance is to aim for a cold start of [500 milliseconds or less](https://developer.android.com/topic/performance/measuring-performance). Apple notes that a delay of [a few hundred milliseconds](https://developer.apple.com/documentation/xcode/understanding-hangs-in-your-app) after a tap can already make an app feel unresponsive.

We chose 700 milliseconds as the default limit. It's a judgment, not a standard, and you can change it. These choices keep the wait inside it:

- **The limit covers everything.** Reading the saved copy, sending the request and receiving the whole answer share the same 700 milliseconds. A server that starts to answer and then stalls doesn't get extra time.
- **Slow storage doesn't hold up the request.** Reading the saved copy gets half the time. Then the request goes out without it.
- **An unchanged flow isn't sent again.** The app says which version it has. If that's still the newest, the server answers 304 with an empty body. For one of our own flows, that saves 2.9 KB of compressed data each time.
- **Saving happens in the background.** Nobody waits for the phone to write a file.
- **Pictures are made smaller before upload.** Studio limits the ones you upload to 2048 pixels on the longest side, and usually turns them into WebP, which is smaller. Moving pictures stay as they are.

## Security: what can go wrong if screens come from a server?

- **The key in your app can do very little.** A publishable key can read published flows and send analytics. It can't edit, publish or read your results. Anyone can take it out of an app, so don't put anything secret in a flow.
- **A flow is data, not code.** It describes screens built from parts that are already in your app. The SDK never runs code from it.
- **Every flow is checked first.** A flow that doesn't match the format isn't shown, whether it comes from the server or from the saved copy.
- **What you know about a customer stays on the phone.** You can pass details such as a plan or a first name to use in your text. They're filled in on the phone and aren't sent to us. The user ID you choose, the screens people see and the options they pick are sent, for your results. Text they type isn't.

The part to protect is publishing. Whoever can publish decides what your customers see, including links. Keep secret keys (`kp_sec_...`) out of your app and your code, and invite only people you trust to your workspace.

## Scalability: what if everyone opens the app at once?

On our hosted service, published flows are copied to Cloudflare's key-value store, so an app doesn't wait for the server that runs your workspace. Cloudflare's documentation says [frequent reads from a location come from its cache there](https://developers.cloudflare.com/kv/concepts/how-kv-works/), and that its paid plan has [no general limit on requests per second](https://developers.cloudflare.com/workers/platform/limits/). Analytics go into a queue and are counted afterward, so a busy hour of events doesn't slow down flows.

We haven't published a load test, so we won't quote you a number of users. We don't promise that a server never fails, either. That's what the backup is for: if we have a bad day, your app shows its saved or built-in flow.

There's a trade-off. Because copies are kept around the world, a change can take [60 seconds or more](https://developers.cloudflare.com/kv/concepts/how-kv-works/) to reach every location.

You can also [run Kopees on your own servers](https://github.com/kopees-org/kopees/blob/main/docs/SELF_HOSTING.md). The SDKs behave the same way there.

## How do you know how often it happens?

**Fallback rate** in Studio's Analytics shows how many people saw a saved or built-in flow because the newest one didn't arrive in time.

It misses some people. Results wait in the phone's memory until there's a connection, so someone who stays offline until they close the app isn't counted.

## Test it before your customers do

1. Delete the app, turn on airplane mode and open it. You should see your built-in flow.
2. Open the app once online, close it, go offline and open it again. You should see the saved flow.
3. Slow the connection down until the limit passes. Onboarding should still open.
4. Publish a change, wait a minute or two, then open the app online. You should see the change.

Turn on `debug` while you test. The console then shows where each flow came from, how long it took, and why the newest one wasn't used.

## Questions people ask

### Can I change the 700 milliseconds?

Yes. It's `timeoutMs` in React Native, `timeout` in Swift and Flutter, and `timeoutMillis` in Kotlin. A longer limit means more people see the newest flow, and some people wait longer.

### Can my own onboarding screens be the backup?

Not as the `fallback` setting, because that has to be a Kopees flow. With some code of your own you can: load the flow with `KopeesClient` first, and show your own screens when its source is `fallback`.

### What do people see while it loads?

Nothing by default, so you can keep your splash screen up. You can also pass your own loading view.

### Does everyone get a change right away?

No. People get it the next time they open onboarding with a connection that answers in time. Someone on a slow connection may see the previous version first.

[Kopees](https://kopees.com) is open source, so you can read [the code that does this](https://github.com/kopees-org/kopees/blob/main/packages/react-native/src/client.ts). The [quick start](https://github.com/kopees-org/kopees/blob/main/docs/QUICK_START.md) takes you from an empty project to a first flow.
