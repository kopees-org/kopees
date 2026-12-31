---
title: From Onboarding to Paywall: Pass Your Data to Superwall or RevenueCat
description: How to open a Superwall or RevenueCat paywall when a Kopees onboarding ends, pass on answers and flow, and see which onboarding leads to purchases.
date: 2027-01-03
card: Take onboarding answers to your paywall
color: #ffb59e
screens: finance-goal fitness-ready
---

**In short:** When a Kopees flow ends, your app gets the person's answers and the flow they saw. Save both as user attributes in Superwall or RevenueCat, then open the paywall. You can then match the paywall to what people told you, and count purchases for each onboarding flow. It takes a few lines in your app.

Kopees does onboarding only. It has no paywalls, and that's on purpose: tools like [Superwall](https://superwall.com) and [RevenueCat](https://www.revenuecat.com) already do that job. Kopees isn't affiliated with either, and there's no built-in connection today. This post shows the code that you add yourself. The examples are in React Native. The iOS, Android and Flutter SDKs hand your app the same data.

## What does your app get when onboarding ends?

Kopees calls `onComplete` once, with three things:

| | What it is | Example |
| --- | --- | --- |
| `answers` | Each answer by its key, plus any results your flow calculated | `{ goal: 'lose_weight' }` |
| `variantId` | Which of your published flows this person saw | `control` or `flow_2` |
| `flowId` | The flow's own ID | |

For a question with options, the answer is the option's ID. If people can pick several, it's a list of IDs.

`control` is usually the first flow you published in a campaign, and the next ones are called `flow_2`, `flow_3` and so on. To check which is which, ask an AI agent that's connected to our [MCP server](https://github.com/kopees-org/kopees/tree/main/packages/mcp) to list your flows.

## Use one user ID everywhere

This is the step that makes everything else work. Give Kopees, your paywall tool and your own database the same user ID. Without it, you can't tell that the person who finished onboarding is the one who subscribed.

Use a random ID, not an email address. [Superwall](https://superwall.com/docs/expo/quickstart/user-management) and [RevenueCat](https://www.revenuecat.com/docs/customers/identifying-customers) both say not to use emails either.

## How do you open a Superwall paywall after onboarding?

This uses [`expo-superwall`](https://superwall.com/docs/expo/quickstart/configure), Superwall's current SDK for React Native. Your app needs its `SuperwallProvider` around it.

```tsx
import { OnboardingFlow } from '@kopees/react-native';
import { usePlacement, useUser } from 'expo-superwall';

export function Onboarding({ userId, openApp }) {
  const { identify, update } = useUser();
  const { registerPlacement } = usePlacement({ onError: openApp });

  return (
    <OnboardingFlow
      publishableKey="kp_pub_..."
      placement="main_onboarding"
      userId={userId}
      fallback={builtIn}
      onComplete={async ({ answers, variantId }) => {
        try {
          await identify(userId);
          await update({ onboarding_flow: variantId, goal: answers.goal });
          await registerPlacement({ placement: 'onboarding_done', feature: openApp });
        } catch {
          openApp();
        }
      }}
    />
  );
}
```

`builtIn` is the flow you ship inside your app.

Then add the placement `onboarding_done` to a campaign in Superwall. In that campaign you can:

- **choose who sees which paywall**, with [audience filters](https://superwall.com/docs/dashboard/dashboard-campaigns/campaigns-audience) such as `user.goal`
- **use an answer in the paywall's text**, with [variables](https://superwall.com/docs/dashboard/dashboard-creating-paywalls/paywall-editor-variables) such as `{{ user.goal }}`

`feature` runs when Superwall lets the person in: after a purchase, when no paywall is shown, or when someone closes a paywall you marked as non-gated. If the paywall is gated and they close it, [`feature` doesn't run](https://superwall.com/docs/expo/sdk-reference/hooks/usePlacement). Decide what your app shows then.

## How do you open a RevenueCat paywall after onboarding?

This uses `react-native-purchases` and `react-native-purchases-ui`. Add this function:

```tsx
import Purchases from 'react-native-purchases';
import RevenueCatUI from 'react-native-purchases-ui';

async function showPaywall(userId: string, goal: string, variantId: string) {
  try {
    await Purchases.logIn(userId);
    await Purchases.setAttributes({ onboarding_flow: variantId, goal });
    await Purchases.syncAttributesAndOfferingsIfNeeded();
    await RevenueCatUI.presentPaywallIfNeeded({
      requiredEntitlementIdentifier: 'pro',
    });
  } catch {
    // Offline, or something isn't set up. Let the person into the app.
  }
}
```

Then call it when onboarding ends, and open your app after it:

```tsx
onComplete={async ({ answers, variantId }) => {
  await showPaywall(userId, String(answers.goal ?? ''), variantId);
  openApp();
}}
```

Three details matter here:

- **Send the attributes before the paywall.** RevenueCat normally sends them [later](https://www.revenuecat.com/docs/customers/customer-attributes), such as when the app goes to the background. `syncAttributesAndOfferingsIfNeeded` sends them right away, so your [targeting rules](https://www.revenuecat.com/docs/tools/targeting/custom-attributes) can use them.
- **Values are text.** Turn numbers into text, and join lists into one text. RevenueCat takes up to 50 attributes of your own per customer.
- **People who already have `pro` don't see the paywall.** That's what `presentPaywallIfNeeded` checks.

## Which onboarding leads to more purchases?

Kopees shows how many people started and finished each flow. It doesn't know about purchases. Your paywall tool knows about purchases, and now also which flow each buyer saw. Put the two together:

1. **Count starts in Kopees.** Open your campaign's results and note how many people started each flow.
2. **Count buyers in your paywall tool's data.** Group them by `onboarding_flow`.
3. **Divide buyers by starts,** for the same dates.

Divide by starts, not by people who finished. Here are made-up numbers that show why:

| | Started | Finished | Bought | Buyers per finish | Buyers per start |
| --- | --- | --- | --- | --- | --- |
| Short flow | 1,000 | 800 | 64 | 8% | **6.4%** |
| Long flow | 1,000 | 500 | 50 | **10%** | 5% |

The long flow looks better if you only look at people who finished it. But it lost half of them on the way, and the short flow sold more.

Two more things keep the comparison fair. Compare flows that ran at the same time, with people split between them at random. And don't start a paywall test in the middle of an onboarding test, or you won't know which one made the difference.

## Where do you find buyers by flow?

Both tools can send each purchase to your server with a webhook, and both can include the attributes you set:

| | Superwall (webhooks V2) | RevenueCat |
| --- | --- | --- |
| User ID | `app_user_id` | `app_user_id` |
| Your attributes | `subscriber.attributes` | `subscriber_attributes` |
| Price in US dollars | `event_data.price` | `price` |
| Proof that it's real | A signature | An authorization header, and an optional signature |
| Documentation | [Webhooks V2](https://superwall.com/docs/integrations/webhooks/v2) | [Event types and fields](https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields) |

Save the events in your database, and check the signature or header on every one. The attribute's `value` is the flow, so a purchase already says which onboarding came before it. Count each buyer once, because renewals send events too, and leave out trials that never turned into a payment.

If you don't want to run a server for this, Superwall's [data tools](https://superwall.com/docs/dashboard/data-schema) can split events by user attributes. RevenueCat includes attributes in its [scheduled data exports](https://www.revenuecat.com/docs/integrations/scheduled-data-exports/transactions). We didn't find your own attributes among the [filters of RevenueCat's charts](https://www.revenuecat.com/docs/dashboard-and-metrics/charts) on December 31, 2026.

## Use the same data in your marketing

Once `goal` sits next to purchases, it answers questions beyond the paywall:

- **Which goal do your paying customers pick most?** Lead with that one in your ads and on your store page.
- **Which goal is common among people who never pay?** Look at what the app gives them in the first week.
- **Which emails should someone get?** Send the answer from your app or server to your email tool, and write to people about the goal they chose.

## Pass on only what you need

Answers can be personal. A weight, a health goal or a date of birth isn't something to copy into every tool you use.

- Send the one or two answers that change what someone sees. Leave the rest in your app.
- Prefer groups to exact values, such as `age_group: '25-34'` instead of a birthday.
- Never send text that people typed without looking at what it may hold. Your app gets it in `answers`, but Kopees analytics don't.
- Tell people about it in your privacy policy and your stores' privacy forms, and ask for consent where the law requires it.
- When someone asks you to delete their data, delete it in every tool you sent it to.

## Questions people ask

### Do I need both Superwall and RevenueCat?

No. Either one can show a paywall and handle the subscription. Some teams use Superwall for paywalls and RevenueCat for subscriptions, and Superwall has [a guide for that](https://superwall.com/docs/expo/guides/using-revenuecat).

### Superwall and RevenueCat can build onboarding too. Why use Kopees?

They can: Superwall has [onboarding flows](https://superwall.com/docs/dashboard/guides/using-superwall-for-onboarding-flows), and RevenueCat introduced [Flows](https://www.revenuecat.com/blog/company/effortless-optimization-introducing-flows-and-checkpoints) in December 2026. If you want onboarding and paywall in one tool, look at those first. Kopees is for teams that want onboarding that's open source, that they can host themselves, and that works with any paywall or none.

### What if someone is offline when onboarding ends?

They still finish onboarding, and `onComplete` still runs. The paywall may not load without a connection, so make sure your app opens anyway. The code above opens it after an error. Test it in airplane mode too.

### Can Kopees send this data for me?

Not today. The data goes through your app, so you decide what leaves it.

The [quick start](https://github.com/kopees-org/kopees/blob/main/docs/QUICK_START.md) takes you to your first Kopees flow. Both paywall tools can be added before or after it.
