---
title: Why Mobile Onboarding Shouldn't Wait for an App Store Review
description: Kopees is an open-source tool for designing native app onboarding in your browser and changing it without an app update. Here is what it does and costs.
date: 2026-12-31
card: Change your app’s onboarding without an update
color: #a9b8ff
screens: language-welcome fitness-days
---

**In short:** today we're launching [Kopees](https://kopees.com), an open-source tool for app onboarding. You design the screens in your browser and publish them, and people see them the next time they open your app online. There are SDKs for React Native, iOS, Android and Flutter. You can use our hosted version or run all of it on your own server.

Every new user sees your onboarding. It's also one of the slowest parts of an app to improve, because it usually lives in the app's code. A better headline has to wait for the next release.

## What does a small change cost today?

Say people leave on the third screen, and you want to shorten its question. With onboarding in the app's code, this happens:

1. A developer makes the change, and someone tests a new build for each platform.
2. The stores review it. Apple says it [typically reviews](https://developer.apple.com/distribute/app-review/) at least 50% of submissions in less than 24 hours and 90% in less than 48. Google says some apps get longer reviews, of [up to 7 days or more](https://support.google.com/googleplay/android-developer/answer/9859751?hl=en) in exceptional cases.
3. New users get the new version. Everyone who installed earlier has to update first.

None of these steps is unreasonable. Together they make a one-line change feel like a project, so it's easy to leave the question as it is.

## What does Kopees change?

Your developer adds one component to the app, once. After that, the onboarding is a description of screens that the app asks for when onboarding opens. Changing it means publishing a new description.

| | Onboarding in the app's code | Onboarding in Kopees |
| --- | --- | --- |
| Fixing a headline | A code change, a build and a release | Edit it and publish |
| Who gets the fix | People who update the app | Everyone, the next time they open it online |
| Trying two ideas | Build both and add a testing tool | Publish two flows and set the split |
| Finding the weak screen | Add tracking to every screen | Counted from the first day |

You still need a release to add the SDK, and to get new kinds of elements from a newer SDK.

The stores' rules still apply. Apple doesn't allow features that the reviewer couldn't see, so use this to improve your onboarding, not to switch on new parts of your app. Tell the reviewer that the onboarding comes from a server, and that you test versions of it if you do. Nobody can promise you an approval. We wrote about [what Apple and Google say](/blog/app-store-google-play-sdui-rules) separately.

## What can you do with it?

**Design real screens.** Studio is a visual editor that runs in your browser. Start from one of sixteen templates or an empty screen. Add questions, sliders, rulers for height and weight, pictures, animations and permission requests, and send people down a different path for each answer. The SDKs draw everything with the platform's own views, not a web page.

**Compare flows.** Run several flows in one campaign and choose how many people see each one. Everyone keeps the flow they got. Until each flow has 1,600 starts, Kopees tells you it's too early to call a winner.

**See where people leave.** A campaign's results show starts, finishes and how many people are left on each screen, with your flows next to each other. Text that people type isn't sent to us by current SDKs. Your app gets it when the flow ends.

**Ask an AI for the first version.** Studio has an agent that edits your flow, and you accept or decline its work screen by screen. It can't publish. You can also connect Claude Code, Cursor or Codex through our [MCP server](https://github.com/kopees-org/kopees/tree/main/packages/mcp). Publishing from there needs an explicit confirmation.

## What happens without a connection?

Onboarding still opens. The SDK gives the server 700 milliseconds, unless you choose another time. Then it shows the last flow saved on that phone, or the one you built into the app. In React Native, you pass in the storage it saves to.

## What does the code look like?

This is the whole component in React Native:

```tsx
import { OnboardingFlow } from '@kopees/react-native';

<OnboardingFlow
  apiUrl="https://api.kopees.com"
  publishableKey="kp_pub_…"
  placement="main_onboarding"
  userId={user.id}
  fallback={builtInFlow}
  onComplete={({ answers }) => save(answers)}
/>
```

`fallback` is the flow you ship inside the app, and `answers` is what the person told you. The [quick start](https://github.com/kopees-org/kopees/blob/main/docs/QUICK_START.md) goes through it step by step, and has links for [iOS](https://github.com/kopees-org/kopees/blob/main/packages/ios/README.md), [Android](https://github.com/kopees-org/kopees/blob/main/packages/android/README.md) and [Flutter](https://github.com/kopees-org/kopees/blob/main/packages/flutter/README.md).

## What doesn't it do?

Kopees is for onboarding only. It asks questions, explains your app and requests permissions, then hands the answers to your app. Accounts, payments and everything after onboarding stay in your code.

## What does it cost?

One price covers the whole workspace, in US dollars before tax:

| | Free | Pro | Team |
| --- | --- | --- | --- |
| Price | $0 | $19 a month | $49 a month |
| People who see a flow, a month | 5,000 | 50,000 | 250,000 |
| Flows live at once | 2 | Unlimited | Unlimited |
| Campaigns running at once | 1 | Unlimited | Unlimited |
| AI replies a month | 10 | 60 | 200 |
| Members | 1 | 3 | 15 |

If you go over a limit, people keep getting your onboarding. You may have to choose a bigger plan before you publish something new. The [pricing page](/pricing) has the details.

On your own server it's free, with no limits from a plan. The SDKs are under Apache-2.0, so you can use them in any app. Studio and the API are under AGPL-3.0. The [self-hosting guide](https://github.com/kopees-org/kopees/blob/main/docs/SELF_HOSTING.md) covers Node, Docker and your own Cloudflare account.

## Where do you start?

- **Look around:** tap through the templates on [kopees.com](https://kopees.com).
- **Build a flow:** [sign up for free](https://app.kopees.com/?signup=1). You don't need a card.
- **Read the code:** it's all on [GitHub](https://github.com/kopees-org/kopees). Bugs and ideas are welcome in its [issues](https://github.com/kopees-org/kopees/issues), and questions at team@kopees.com.
