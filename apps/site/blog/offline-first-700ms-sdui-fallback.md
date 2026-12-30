---
title: Offline-First Mobile Onboarding: Designing a 700ms Fallback Engine
description: What people see when the server behind your first screen is slow: a 700 ms limit, a saved copy, and a flow that ships inside the app.
date:
card: What people see when your server is slow
color: #7fdcb0
screens: hiking-distance hiking-welcome
---

**In short:** If your first screen comes from a server, decide what people see when the server is slow. We give the whole load 700 milliseconds. After that the app shows the last flow it saved, or one that shipped inside the app. This post explains how that works and which problems we had to solve.

The first question engineers ask about server-driven onboarding is a fair one: what happens on a bad connection? Onboarding is the first thing a new customer sees. If it waits for a request that never finishes, some of them will never see the second screen.

## How long can a first screen wait?

Not long. Android's guidance is to aim for a cold start of [500 milliseconds or less](https://developer.android.com/topic/performance/measuring-performance). Android vitals calls a cold start [excessive at 5 seconds](https://developer.android.com/topic/performance/vitals/launch-time). Apple notes that a delay of [a few hundred milliseconds](https://developer.apple.com/documentation/xcode/understanding-hangs-in-your-app) after a tap can already make an app feel unresponsive.

A remote flow adds a network request on top of that. We chose 700 milliseconds as the default limit. It's a judgment, not a standard: enough for a normal mobile connection, and short enough to pass as part of opening the app.

## Three places a flow can come from

1. **The server.** The app asks for the newest flow and sends the version it already has. If nothing changed, the server answers 304 and the app uses its saved copy.
2. **The saved copy.** If the server is slow, offline or returns an error, the app shows the last flow that passed its checks.
3. **The built-in flow.** On a first launch without a connection there is no saved copy, so the app shows a flow that shipped with it.

The third one is easy to skip and matters most. A new customer has no saved copy, so the built-in flow is their only safety net. It should be your real onboarding, not a placeholder.

## A timeout on the request isn't enough

The obvious fix is a timeout on the network request. But the request is only one part of the wait. These steps need to fit in the same limit:

- **Reading the saved copy.** Storage can be slow while an app starts. We give it half the time, 350 milliseconds. Then the request goes out without it. If the saved copy arrives later and the request fails, we still use it.
- **Receiving the body.** A server can answer quickly and then stall halfway through the content. The limit has to cover the whole answer, not only its first line.
- **Giving up for real.** Some `fetch` implementations ignore the signal to cancel. In React Native we also race the request against our own timer.

Saving the new flow happens afterward, in the background. Nobody should wait for the phone to write a file.

Here's the idea, simplified:

```ts
async function loadFlow(fallback: Flow): Promise<Flow> {
  const deadline = after(700);
  const saved = readSavedFlow();

  // Slow storage gets half the time.
  const early = await Promise.race([saved, after(350)]);
  const fresh = await Promise.race([fetchAndCheck(early), deadline]);
  if (fresh) return fresh;

  // Use what's left of the time for the saved copy.
  return (await Promise.race([saved, deadline])) ?? fallback;
}
```

In this sketch, `after` resolves to nothing when the time is up, and the other two functions return nothing when they fail. The [real client](https://github.com/kopees-org/kopees/blob/main/packages/react-native/src/client.ts) also handles logging and analytics.

## Four problems you don't see on office Wi-Fi

### A broken answer that keeps coming back

Phones can keep their own copy of a web response. If that copy is damaged and the server keeps saying "nothing changed", the app can get the same broken answer again and again.

In React Native, a flow that fails its check is requested once more in a way that always returns the full content. Our iOS and Android SDKs avoid the problem by not using that phone cache for flows.

### The same request twice

A screen can mount twice, or an app can load the flow early and then again when it's needed. If a load for the same flow is already running, the second caller gets the same result.

### A flow the app can't draw

People keep old versions of apps for a long time. The app tells the server which format version it understands. If the published flow needs a newer one, the server answers 426 and the app uses its saved or built-in flow.

Every flow is also checked before it's shown, whatever the server says about it.

### Failures around the flow

A full disk or an analytics server that's down shouldn't stop onboarding. Storage errors are ignored. Analytics events wait in memory, up to 200 of them, and are sent with later events.

One thing gets no time limit: the system's permission question. People need time to read it.

## Test it before your customers do

1. Delete the app, turn on airplane mode and open it. You should see your built-in flow.
2. Open the app once online, close it, go offline and open it again. You should see the saved flow.
3. Slow the connection down until the limit passes. Onboarding should still open.
4. Publish a change, then open the app online. You should see the change.

If you use React Native, do the second test with a storage adapter such as AsyncStorage. Without one, our React Native SDK keeps the flow in memory only, and it's gone when the app closes. The iOS, Android and Flutter SDKs save it on the phone by themselves.

## Try it with Kopees

[Kopees](https://kopees.com) is open source, and its SDKs for React Native, iOS, Android and Flutter all work this way. In React Native it looks like this:

```tsx
<OnboardingFlow
  apiUrl="https://api.kopees.com"
  publishableKey="kp_pub_..."
  placement="main_onboarding"
  userId={userId}
  storage={AsyncStorage}
  fallback={myFlow}
  debug={__DEV__}
  onComplete={({ answers }) => finish(answers)}
/>
```

With `debug` on, the console shows whether a flow came from the server, the saved copy or the app, and how long it took. The [Expo demo](https://github.com/kopees-org/kopees/blob/main/examples/expo-demo/README.md) has an offline mode and a button that clears the saved flow.

## Questions people ask

### Can I change the 700 milliseconds?

Yes. It's `timeoutMs` in React Native, `timeout` in Swift and Flutter, and `timeoutMillis` in Kotlin. A longer limit means more people see the newest flow, and some people wait longer.

### What do people see while it loads?

Nothing by default, so you can keep your splash screen up. You can also pass your own loading view.

### Does everyone get a change right away?

No. People get it the next time they open onboarding with a connection that answers in time. Someone on a slow connection may see the previous version first.

The [Quick Start](https://github.com/kopees-org/kopees/blob/main/docs/QUICK_START.md) takes you from an empty project to a first flow.
