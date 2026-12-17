# examples/expo-demo

@AGENTS.md

Project-specific notes (these override AGENTS.md where they conflict):
- This app deliberately does **not** use Expo Router. It is a single `App.tsx` with a panel/flow state switch, so the SDK integration stays easy to read.
- It is not an npm workspace. Install packages here with `npx expo install`, never from the repo root.
- `metro.config.js` maps `@kopees/*` to `../../packages/*/dist` and pins `react`, `react-native` and `zod` to this app's `node_modules`. `tsconfig.json` `paths` does the same for types. Keep both in sync.
- After editing the SDK, run `npm run sdk:build` (or keep `npm run sdk:watch` running).
- Verify with `npm run typecheck` and `npm run bundle:check`, then follow TESTING.md on a device.
