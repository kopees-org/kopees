<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/kopees-logo-white.svg">
  <img src="docs/brand/kopees-logo-black.svg" alt="Kopees" width="280">
</picture>

**Open-source, server-driven onboarding for React Native, iOS, Android and Flutter.**
Design native onboarding flows visually, A/B test them, and ship changes over the air, with no App Store release.

[Website](https://kopees.com) · [Studio](https://app.kopees.com) · [Docs](docs/QUICK_START.md) · [Contributing](CONTRIBUTING.md) · [Discussions](https://github.com/kopees-org/kopees/discussions)

[![CI](https://github.com/kopees-org/kopees/actions/workflows/ci.yml/badge.svg)](https://github.com/kopees-org/kopees/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@kopees/react-native?label=%40kopees%2Freact-native)](https://www.npmjs.com/package/@kopees/react-native)
[![License](https://img.shields.io/badge/license-Apache--2.0%20%2F%20AGPL--3.0-blue)](LICENSE)

</div>

<p align="center"><img src="apps/site/public/studio.webp" alt="Kopees Studio: the elements to add on the left, an onboarding screen on a phone in the middle, and its settings on the right" width="900"></p>

## Why Kopees

Onboarding is the screen sequence you change most and can ship least often. With Kopees, your app renders onboarding from JSON served by your Kopees API. Change copy, reorder screens, add a quiz, or launch an A/B test from Studio, and users get it on next launch.

- **Native, not a WebView.** SDKs for React Native and Expo, Swift (SwiftUI), Kotlin (Jetpack Compose) and Flutter draw every screen with the platform's own views.
- **Never blocks your app.** A 700 ms network budget, then the cached flow, then a bundled fallback. Every payload is schema-validated.
- **Visual Studio.** A Figma-like editor with a live phone preview, a flow map with branching, themes, light and dark modes, and undo.
- **Composable blocks.** Headings, media, quizzes, inputs, social proof, feature lists, comparisons, permissions (push, ATT, location), loaders and more, for onboarding only.
- **Many flows, one switch.** Keep as many flows as you like, each with its own draft. Make one live, or split users between several by percentage, with separate splits for iOS and Android.
- **Experiments built in.** Run campaigns that compare flows for everyone or one platform. Each user keeps the flow they got, and results say when it's too early to tell.
- **Analytics.** Starts, completions and the drop-off per screen, for each flow, by day and platform.
- **AI-native editing.** Chat with a built-in Claude agent right inside Studio (with attachments, workspace memory, and per-screen accept/decline review), or connect external agents like Claude Code, Cursor, and Codex over [MCP](https://modelcontextprotocol.io).
- **Self-host or use the cloud.** Run it on Node, your own Cloudflare account, or use the hosted kopees.com.

## Quick start

### Try the whole stack locally (5 minutes)

```bash
git clone https://github.com/kopees-org/kopees.git
cd kopees
npm install
npm run dev
```

Open **http://localhost:5173** for Studio, which comes with a demo flow. The API runs at http://localhost:8787. No accounts or keys are needed.

To see it on your phone, run `npm run dev:expo` and scan the QR code with Expo Go. See [examples/expo-demo](examples/expo-demo/README.md).

### Add the SDK to your app

The [quick start](docs/QUICK_START.md) goes through every step, and the [block reference](docs/BLOCKS.md) lists what a screen can contain. This is React Native; for a native app, see the guide for [iOS](packages/ios/README.md), [Android](packages/android/README.md) or [Flutter](packages/flutter/README.md).

```bash
npm install @kopees/react-native @kopees/core
```

```tsx
import { OnboardingFlow } from '@kopees/react-native';
import { DEMO_FLOW } from '@kopees/core';

<OnboardingFlow
  apiUrl="https://api.kopees.com"   // or your self-hosted API
  placement="main_onboarding"
  userId={user.id}
  fallback={DEMO_FLOW}
  onComplete={({ answers }) => save(answers)}
/>
```

## Connect an AI agent (MCP)

Point any MCP client at your API's `/mcp` endpoint (Streamable HTTP), or run the stdio server:

```bash
npx -y @kopees/mcp --api-url http://localhost:8787
```

In Studio, **Integrations → AI tools** (`/?page=mcp`) has the setup for Claude Code, Claude Desktop, Codex, Cursor, VS Code, Gemini CLI, Windsurf and Google Antigravity. Publishing to live apps always requires explicit confirmation.

## Self-hosting

Kopees runs fully without kopees.com. See [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md) for Node, Docker and your-own-Cloudflare setups.

## How it works

```text
Studio / AI agents ──edit──► API ──publish──► GET /v1/flows/:placement ──► the Kopees SDK in your app
                                                (ETag, A/B)                  (cache + fallback, native render)
```

| Package | What | License |
|---|---|---|
| [`packages/core`](packages/core) | Flow schema (Zod) and deterministic engine | Apache-2.0 |
| [`packages/react-native`](packages/react-native) | React Native / Expo SDK | Apache-2.0 |
| [`packages/ios`](packages/ios) | Native iOS SDK (SwiftUI), for the Swift Package Manager: [`kopees-ios`](https://github.com/kopees-org/kopees-ios) | Apache-2.0 |
| [`packages/android`](packages/android) | Native Android SDK (Jetpack Compose), on Maven Central: [`com.kopees:kopees-android`](https://central.sonatype.com/artifact/com.kopees/kopees-android) | Apache-2.0 |
| [`packages/flutter`](packages/flutter) | Flutter SDK, drawn with Flutter's own widgets, on pub.dev: [`kopees`](https://pub.dev/packages/kopees) | Apache-2.0 |
| [`packages/mcp`](packages/mcp) | MCP server for AI agents | Apache-2.0 |
| [`apps/api`](apps/api) | Hono API on Node or Cloudflare Workers | AGPL-3.0 |
| [`apps/studio`](apps/studio) | Visual flow builder (Vite + React) | AGPL-3.0 |
| [`apps/site`](apps/site) | The kopees.com website. Not needed for self-hosting | AGPL-3.0 |
| [`examples/expo-demo`](examples/expo-demo) | Expo app running the SDK on a real device | Apache-2.0 |
| [`examples/ios-demo`](examples/ios-demo), [`android-demo`](examples/android-demo), [`flutter-demo`](examples/flutter-demo) | The same for the iOS, Android and Flutter SDKs | Apache-2.0 |

More detail is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Contributing

We'd love your help, and first-time contributors are very welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md), then pick a [`good first issue`](https://github.com/kopees-org/kopees/labels/good%20first%20issue). See the [Roadmap](ROADMAP.md) for where we're heading.

## Community

- [GitHub Discussions](https://github.com/kopees-org/kopees/discussions): questions and ideas
- [Issues](https://github.com/kopees-org/kopees/issues): bugs and feature requests
- Security: see [SECURITY.md](SECURITY.md)

Everyone participating agrees to our [Code of Conduct](CODE_OF_CONDUCT.md).

## License

Kopees uses an open-core model like Supabase:
- The SDKs, core, MCP server and examples are [Apache-2.0](LICENSE-APACHE). You can use them in any app, commercial or not.
- The API, Studio and the website are [AGPL-3.0](LICENSE-AGPL). You can self-host them freely. If you offer a modified version as a service, you must share your changes.

Your mobile app is not affected by the AGPL. See [LICENSE](LICENSE) for details.
