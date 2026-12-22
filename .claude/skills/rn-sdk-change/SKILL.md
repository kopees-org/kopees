---
name: rn-sdk-change
description: Use when modifying packages/react-native (KopeesClient, OnboardingFlow props, caching, analytics, rendering), or when debugging how the SDK behaves inside a host app.
---

# React Native SDK changes

## Rules
- **Pure TypeScript.** Only `react` and `react-native` imports, plus `@kopees/core`. Never add a native dependency. Host apps inject capabilities through props: `storage`, `onHaptic`, `onRequestPermission`, `renderLottie`, `customScreens`, `assetResolver`.
- **Never block or crash.** `KopeesClient.loadFlow` must resolve within `timeoutMs`, which defaults to 700. On failure it uses the validated cache, then `fallback`. Wrap storage and analytics in try/catch. Validate every network payload with `FlowSchema.safeParse`.
- **ETag.** Send `If-None-Match` from the cached entry. A 304 means use the cache.
- **Public API.** Exports go through `src/index.ts`. A new prop must be optional with a sensible default, so existing integrations keep compiling.
- **ESM.** Relative imports use the `.js` suffix.

## Build
```bash
npm run build --workspace=@kopees/core
npm run build --workspace=@kopees/react-native
# or watch both while testing on device:
cd examples/expo-demo && npm run sdk:watch
```

## Verify on a device
`examples/expo-demo` consumes `packages/*/dist` through `metro.config.js`. With `sdk:watch` running, Metro hot-reloads SDK edits. Use the demo's debug panel:
- **Probe flow** shows whether the source was network, cache or fallback.
- `onScreenTiming` and the `debug` log show how long each screen took to be ready.
- The **event log** shows haptic, permission, complete and dismiss callbacks.

See the `run-expo-demo` skill. If you changed the demo app itself, run `npx tsc --noEmit` and `npx expo export --platform ios --output-dir /tmp/kopees-export` in `examples/expo-demo` to confirm it still bundles.
