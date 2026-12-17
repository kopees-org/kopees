---
name: run-expo-demo
description: Use when asked to run, test or debug the Kopees SDK on a phone, simulator, Expo Go, or the examples/expo-demo app, including problems connecting the device to the local API.
---

# Run the Expo demo on a real device

## Start
```bash
# repo root
npm install
npm run dev:expo                  # builds the SDK dist, then starts the Expo dev server
```
Scan the QR code. On iOS use the Camera app, which opens Expo Go. On Android use the Expo Go scanner. The default API target is **Hosted** (`https://api.kopees.com`), so no local API is needed. The Expo dev server only sends the JS bundle to Expo Go.

Only for testing local or unpublished API changes: run `npm run dev:api` and pick **Local (LAN)** in the app. The phone must be on the same Wi-Fi.

## How the app finds the API
In `src/config.ts`, **Hosted** is the default. The **Local (LAN)** target is `http://<host from Constants.expoConfig.hostUri>:8787`, which is the same IP Expo uses to serve the bundle. The other targets are Custom and Offline, which forces the bundled `DEMO_FLOW`.

## Troubleshooting
| Symptom | Fix |
|---|---|
| Health check fails on LAN | iOS: Settings → Expo Go → enable **Local Network**. On macOS, let Node through the firewall. Confirm with `curl http://<LAN-IP>:8787/health` from another device. |
| Source is always `fallback` | The API isn't reachable, or the placement doesn't exist. `curl http://<LAN-IP>:8787/v1/flows/main_onboarding?userId=x`. Raise the timeout in the panel (700ms is tight on slow Wi-Fi). |
| Old flow after a publish | That is the ETag cache working. Tap **Clear cache**, or just relaunch. A 304 also returns `cache`. |
| Different networks or a corporate Wi-Fi | `npx expo start --tunnel` and the **Hosted** target. |
| "Unable to resolve @kopees/..." | Run `npm run build` at the root, then `npx expo start -c`. |
| Duplicate React / invalid hook call | `metro.config.js` must pin `react`, `react-native` and `zod` to the app's `node_modules`. |
| Push/ATT prompt does nothing in Expo Go | Expected on some platforms. Use a dev build (`npx expo run:ios` / `run:android`). |

The full manual checklist is in `examples/expo-demo/TESTING.md`.
