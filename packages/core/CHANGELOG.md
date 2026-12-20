# @kopees/core

## 0.3.0

### Minor Changes

- eb3f6c6: Require Node.js 22 or newer. Node.js 20 reached end of life in April 2026 and no longer gets security fixes. This affects only Node.js consumers (the MCP server and server-side use of `@kopees/core`). React Native apps are unaffected.

## 0.2.0

### Minor Changes

- 1ac5f66: First open-source release under the `@kopees` npm scope (previously `@onboardkit`). `KopeesClient` and `createKopeesMcpServer` replace `OnboardKitClient` and `createOnboardKitMcpServer`; the old names remain as deprecated aliases.
