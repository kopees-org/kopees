---
title: App Store and Google Play Rules for Server-Driven UI Explained
description: What Apple guidelines 2.5.2 and 2.5.19 and Google Play say about screens that come from a server, and what you can change without a release.
date: 2026-12-30
updated: 2026-12-31
card: Can you change your app’s screens without a review?
color: #ffc83a
screens: nutrition-height nutrition-welcome
---

**In short:** Apple and Google both restrict apps that download code. A server-driven screen downloads a description, such as "a heading, then a question with three answers", and the app draws it with parts that were already in the build the store reviewed. That fits the rules on downloaded code as written. Since October 2026, Apple also has a separate rule against features the reviewer couldn't see, so tell the reviewer that your onboarding comes from a server. What you put on the screen still has to follow every other rule, and the reviewer has the final say.

If you want to change onboarding without a new release, someone on your team will ask whether the stores allow it. The answer depends on what you send to the phone. This post goes through the rules, what you can change remotely, and what still needs a release. It's an engineering overview, not legal advice.

## What does Apple's guideline 2.5.2 say?

Apple's [guideline 2.5.2](https://developer.apple.com/app-store/review/guidelines/#software-requirements) says an app must be self-contained. It may not "download, install, or execute code" that adds or changes features.

The [Apple Developer Program License Agreement](https://developer.apple.com/support/terms/apple-developer-program-license-agreement/) covers the same ground in section 3.3.1(B). It allows interpreted code to be downloaded under conditions. The code can't change the app's primary purpose, get around the system's security, or open a store for other apps.

A server-driven screen can stay clear of both, because nothing it downloads is run:

- The heading, the question and the button are already compiled into your app.
- The server sends data that says which of them to show, in what order and with what text.
- The app ignores or refuses anything it doesn't know.

Apple's guidelines don't mention server-driven UI by name. So treat this as a sound reading of the rules, not a promise from Apple.

## What does Apple's new guideline 2.5.19 say?

Apple added [guideline 2.5.19](https://developer.apple.com/app-store/review/guidelines/#software-requirements) on October 16, 2026. An app may not have features that are hidden, switched off or undocumented. What the app does has to be clear to the people who use it and to the reviewer.

[Apple's announcement](https://developer.apple.com/news/?id=vvzx6cul) calls it a clarification of an older rule. It's aimed at apps that show the reviewer one thing and change after approval, for example by adding features that weren't in the version Apple reviewed. An app that does this can be removed from the App Store, and its developer from the Apple Developer Program.

Neither text mentions server-driven UI, remote settings or A/B tests. This is how we read it for onboarding:

- **New words, another order or a different picture** don't add a feature to your app.
- **A flow that opens a part of the app the reviewer never saw** does. Ship that part in a release, and show it to the reviewer.
- **In a test, every version counts.** Whatever a version leads to should be in the build you submit.

Where Apple draws the line isn't written down, so describe your setup in the review notes. There's an example further down.

## What does Google Play say?

Google's rule is in the [Device and Network Abuse policy](https://support.google.com/googleplay/android-developer/answer/16559646?hl=en). An app from Google Play can't update itself in any other way than through Google Play. It also can't download executable code, such as dex, JAR or .so files, from anywhere else.

Code that runs in an interpreter, such as JavaScript in a web view, is treated differently. It's allowed, but it must not make policy violations possible. A screen described in JSON doesn't need that exception, as long as your app only reads it as data.

## What can you change without a release?

| Change | Without a release? | Why |
| --- | --- | --- |
| Text and translations | Yes | It's content |
| Order of screens, and which screen follows an answer | Yes | The app already contains the logic that follows the order |
| Colors, spacing and pictures | Yes | Settings and files for parts the app already has |
| Which version a person sees in a test | Yes | The server picks between two descriptions. Tell the reviewer about the test |
| A new kind of element the app can't draw yet | No | The code for it has to ship in the app |
| A new system permission, such as the camera | No | It has to be declared in the app itself |
| Scripts that change what the app does | Avoid | This is what the rules on downloaded code are about |
| Switching on a feature the reviewer didn't see | No | Guideline 2.5.19 forbids hidden and dormant features |

## Which other rules apply to onboarding?

Changing a screen remotely doesn't take it out of review. These rules matter most for onboarding:

1. **Don't make permissions a condition.** Apple says an app may not require people to turn on push notifications, location or tracking to use it. Let people continue after they say no.
2. **Don't push people into a yes.** [Guideline 5.1.1](https://developer.apple.com/app-store/review/guidelines/#data-collection-and-storage) says apps must respect permission settings and not trick or force people into consent. A screen that explains why you ask is fine if it's honest.
3. **Remove placeholder content.** Guideline 2.1 asks for final versions without placeholder text. Made-up reviews are worse, because they mislead people.
4. **Describe data collection correctly.** If onboarding asks for a goal, an age or a weight and you store it, your privacy policy and store privacy details need to say so.
5. **Tell the reviewer about new features.** Guideline 2.3.1 asks for specific notes on what changed. Don't use a server switch to show reviewers one app and customers another. That is what 2.5.19 is about.

## A checklist for your setup

This applies whether you build it yourself or use a product:

- The app accepts a fixed list of elements and refuses the rest.
- No field in the format holds a script.
- Every flow has a version, so an old app never gets one it can't draw.
- A complete onboarding flow ships inside the app, for reviewers and customers without a connection.
- Everything a flow can lead to is in the build you submit, for every version in a test.
- The review notes say that onboarding comes from a server, and whether you test several versions.
- Someone checks a remote change against the store rules before it goes out, as they would for a release.

## How Kopees handles this

[Kopees](https://kopees.com) is an open-source tool for building onboarding and changing it without a release. Its flows are JSON with a [fixed set of blocks](https://github.com/kopees-org/kopees/blob/main/docs/BLOCKS.md), and none of them holds a script.

The app checks each flow before showing it. If a flow needs a newer SDK than the app has, the server says so, and the app shows its saved or built-in flow. Templates come with example reviews, and you can't publish a flow until you replace or remove them.

## Questions people ask

### Should we mention this in the review notes?

Yes. A short, plain note is enough: "Onboarding text, pictures and screen order are loaded from our server as JSON and shown with native views in this build. The app doesn't download code. We test two versions of the onboarding, and both lead to the same features." Only write what's true for your app, and say how the reviewer can see each version.

### Is this the same as an over-the-air JavaScript update?

No. A JavaScript update replaces code that the app runs, so the conditions on interpreted code apply. A server-driven screen sends data to code that's already there.

### Can Apple still reject the app?

Yes, and nobody can promise you an approval. A reviewer can object to the content, a permission request or how the feature is described. If that happens, explain what is downloaded and point to the native code that draws it.

*Rules checked on December 30, 2026. The first version of this post left out guideline 2.5.19. We added it on December 31.*
