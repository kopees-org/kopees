# @kopees/react-native

## 0.4.0

### Minor Changes

- 7038ca4: Connect to a workspace and check your setup:
  
  - New `publishableKey` prop (and `KopeesClient` option) sends a `kp_pub_…` key from Studio → Connect app, so requests reach your workspace. It's optional: single-workspace self-hosted servers work without it.
  - New `appVersion` and `debug` props. With `debug`, the SDK logs each request and decision with a `[Kopees]` prefix. In development builds it also warns when it falls back to the cached or bundled flow, and says why (404 placement, 401 key, 426 SDK too old, unreachable `apiUrl`).
  - New `verifyKopeesSetup({ apiUrl, placement, publishableKey })` and `client.verify(placement)` print a one-line health report and never throw.
  - `loadFlow()` now also returns `diagnostics` (`status`, `latencyMs`, `problem`).
  - Requests now carry `X-Kopees-SDK`, `X-Kopees-Platform` and `X-Kopees-App-Version` headers (no user or device identifiers), which power Studio's live "is my app connected?" check.

## 0.3.0

### Patch Changes

- Updated dependencies [eb3f6c6]
  - @kopees/core@0.3.0

## 0.2.0

### Minor Changes

- 1ac5f66: First open-source release under the `@kopees` npm scope (previously `@onboardkit`). `KopeesClient` and `createKopeesMcpServer` replace `OnboardKitClient` and `createOnboardKitMcpServer`; the old names remain as deprecated aliases.

### Patch Changes

- Updated dependencies [1ac5f66]
  - @kopees/core@0.2.0
