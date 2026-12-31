# Security policy

## Reporting a vulnerability

**Please don't report security problems in public issues, discussions or pull requests.**

Report them privately using either:
- **GitHub private vulnerability reporting:** on the repo, go to [Security → Report a vulnerability](https://github.com/kopees-org/kopees/security/advisories/new). This is preferred.
- **Email:** security@kopees.com

Please include what you found, the steps to reproduce it, the affected package or app and version, and its impact as you understand it.

What happens next:
- We acknowledge your report within **3 business days**.
- We send an initial assessment within **7 days**.
- We agree a disclosure date with you, usually within 90 days or sooner once a fix ships.

If you'd like credit, we'll name you in the advisory.

## Supported versions

Kopees is pre-1.0. Only the latest released minor version of each `@kopees/*` package and of the iOS, Android and Flutter SDKs, and the current `main` branch, receive security fixes.

## Scope

**In scope:**
- `@kopees/core`, `@kopees/react-native` and `@kopees/mcp`.
- The native SDKs: `kopees-ios`, `com.kopees:kopees-android` and `kopees` on pub.dev.
- The API (`apps/api`) and Studio (`apps/studio`).
- The hosted service at kopees.com.

Examples:
- authentication bypass on private API routes;
- flow payloads that crash or take over a host app;
- MCP tools that act without the required confirmation;
- injection or XSS in Studio.

**Out of scope:**
- Denial of service through volume.
- Findings that need an already-compromised device or workspace key.
- Missing best-practice headers that have no concrete exploit.
