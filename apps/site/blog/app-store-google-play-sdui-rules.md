---
title: App Store and Google Play Rules for Server-Driven UI Explained
description: What Apple guideline 2.5.2 and Google Play say about screens that come from a server, what you can change without a release, and what still needs one.
date: 2026-12-30
card: Can you change your app’s screens without a review?
color: #ffc83a
screens: nutrition-height nutrition-welcome
---

**In short:** Apple and Google both restrict apps that download code. A server-driven screen downloads a description, such as "a heading, then a question with three answers", and the app draws it with parts that were already in the build the store reviewed. That fits the rules as written. What you put on the screen still has to follow every other rule, and the reviewer has the final say.

If you want to change onboarding without a new release, someone on your team will ask whether the stores allow it. The answer depends on what you send to the phone. This post goes through the rules, what you can change remotely, and what still needs a release. It's an engineering overview, not legal advice.

## What does Apple's guideline 2.5.2 say?

Apple's [guideline 2.5.2](https://developer.apple.com/app-store/review/guidelines/#software-requirements) says an app must be self-contained. It may not "download, install, or execute code" that adds or changes features.

The [Apple Developer Program License Agreement](https://developer.apple.com/support/terms/apple-developer-program-license-agreement/) covers the same ground in section 3.3.1(B). It allows interpreted code to be downloaded under conditions. The code can't change the app's primary purpose, get around the system's security, or open a store for other apps.

A server-driven screen can stay clear of both, because nothing it downloads is run:

- The heading, the question and the button are already compiled into your app.
- The server sends data that says which of them to show, in what order and with what text.
- The app ignores or refuses anything it doesn't know.

Apple's guidelines don't mention server-driven UI by name. So treat this as a sound reading of the rules, not a promise from Apple.

## What does Google Play say?

Google's rule is in the [Device and Network Abuse policy](https://support.google.com/googleplay/android-developer/answer/16559646?hl=en). An app from Google Play can't update itself in any other way than through Google Play. It also can't download executable code, such as dex, JAR or .so files, from anywhere else.

Code that runs in an interpreter, such as JavaScript in a web view, is treated differently. It's allowed, but it must not make policy violations possible. A screen described in JSON doesn't need that exception, as long as your app only reads it as data.

## What can you change without a release?

| Change | Without a release? | Why |
| --- | --- | --- |
| Text and translations | Yes | It's content |
| Order of screens, and which screen follows an answer | Yes | The app already contains the logic that follows the order |
| Colors, spacing and pictures | Yes | Settings and files for parts the app already has |
| Which version a person sees in a test | Yes | The server picks between two descriptions |
| A new kind of element the app can't draw yet | No | The code for it has to ship in the app |
| A new system permission, such as the camera | No | It has to be declared in the app itself |
| Scripts that change what the app does | Avoid | This is what the rules on downloaded code are about |
| Turning the app into something else after review | No | Apple requires new features to be described for review |

## Which other rules apply to onboarding?

Changing a screen remotely doesn't take it out of review. These rules matter most for onboarding:

1. **Don't make permissions a condition.** Apple says an app may not require people to turn on push notifications, location or tracking to use it. Let people continue after they say no.
2. **Don't push people into a yes.** [Guideline 5.1.1](https://developer.apple.com/app-store/review/guidelines/#data-collection-and-storage) says apps must respect permission settings and not trick or force people into consent. A screen that explains why you ask is fine if it's honest.
3. **Remove placeholder content.** Guideline 2.1 asks for final versions without placeholder text. Made-up reviews are worse, because they mislead people.
4. **Describe data collection correctly.** If onboarding asks for a goal, an age or a weight and you store it, your privacy policy and store privacy details need to say so.
5. **Tell the reviewer about new features.** Guideline 2.3.1 asks for specific notes on what changed. Don't use a server switch to show reviewers one app and customers another.

## A checklist for your setup

This applies whether you build it yourself or use a product:

- The app accepts a fixed list of elements and refuses the rest.
- No field in the format holds a script.
- Every flow has a version, so an old app never gets one it can't draw.
- A complete onboarding flow ships inside the app, for reviewers and customers without a connection.
- Someone checks a remote change against the store rules before it goes out, as they would for a release.

## How Kopees handles this

[Kopees](https://kopees.com) is an open-source tool for building onboarding and changing it without a release. Its flows are JSON with a [fixed set of blocks](https://github.com/kopees-org/kopees/blob/main/docs/BLOCKS.md), and none of them holds a script.

The app checks each flow before showing it. If a flow needs a newer SDK than the app has, the server says so, and the app shows its saved or built-in flow. Templates come with example reviews, and you can't publish a flow until you replace or remove them.

## Questions people ask

### Should we mention this in the review notes?

If onboarding can change without a release, a short, plain note helps: "Onboarding text and screen order are loaded from our server as JSON and shown with native views in this build. The app doesn't download code." Only write it if it's true for your app.

### Is this the same as an over-the-air JavaScript update?

No. A JavaScript update replaces code that the app runs, so the conditions on interpreted code apply. A server-driven screen sends data to code that's already there.

### Can Apple still reject the app?

Yes. A reviewer can object to the content, a permission request or how the feature is described. If that happens, explain what is downloaded and point to the native code that draws it.

*Rules checked on December 30, 2026.*
