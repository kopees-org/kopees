# @kopees/mcp

## 0.2.0

### Minor Changes

- 1ac5f66: First open-source release under the `@kopees` npm scope (previously `@onboardkit`). `KopeesClient` and `createKopeesMcpServer` replace `OnboardKitClient` and `createOnboardKitMcpServer`; the old names remain as deprecated aliases.

### Patch Changes

- d0c67ca: Restore the `kopees-mcp` command. npm 11 drops `bin` entries whose path starts with `./`, so 0.1.0 shipped without it; `npx @kopees/mcp` and `kopees-mcp` work again.
- Updated dependencies [1ac5f66]
  - @kopees/core@0.2.0
