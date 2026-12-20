# @kopees/mcp

## 0.4.0

### Minor Changes

- 7038ca4: `set_studio_view` can open Studio's new `connect` page (SDK setup and live app status).

## 0.3.0

### Minor Changes

- eb3f6c6: Require Node.js 22 or newer. Node.js 20 reached end of life in April 2026 and no longer gets security fixes. This affects only Node.js consumers (the MCP server and server-side use of `@kopees/core`). React Native apps are unaffected.

### Patch Changes

- Updated dependencies [eb3f6c6]
  - @kopees/core@0.3.0

## 0.2.0

### Minor Changes

- 1ac5f66: First open-source release under the `@kopees` npm scope (previously `@onboardkit`). `KopeesClient` and `createKopeesMcpServer` replace `OnboardKitClient` and `createOnboardKitMcpServer`; the old names remain as deprecated aliases.

### Patch Changes

- d0c67ca: Restore the `kopees-mcp` command. npm 11 drops `bin` entries whose path starts with `./`, so 0.1.0 shipped without it; `npx @kopees/mcp` and `kopees-mcp` work again.
- Updated dependencies [1ac5f66]
  - @kopees/core@0.2.0
