# Device test checklist

Run this on **one iPhone and one Android phone**. Put ✅ or ❌ in each column and add notes.

Setup: `npm run dev:expo` at the repo root, then scan the QR code with Expo Go. The default target is **Hosted**. For Local (LAN) runs, also start `npm run dev:api`.

| # | Scenario | Steps | Expected | iOS | Android |
|---|---|---|---|---|---|
| 1 | Connectivity | Target **Hosted** (and optionally **Local (LAN)**), then **Health check** | Green `200 {"ok":true…}` | | |
| 2 | Network load | **Clear cache**, then **Probe flow** | `source: network`, `flow_focus_v1`, 7 screens | | |
| 3 | ETag cache | **Probe flow** again | `source: cache` (server 304) | | |
| 4 | Full flow | **Launch onboarding** and go through every screen | Renders smoothly, the progress header advances, Back works | | |
| 5 | Branching and answers | Pick different quiz answers on two runs | Different branches and interpolated copy. **Last completion** shows the answers. | | |
| 6 | Validation | Try to continue without answering a required question | The CTA stays disabled or blocked | | |
| 7 | Haptics | Tap options and CTAs | You feel taps. The log shows `haptic: selection/impact`. | | |
| 8 | Permissions | Reach the permission screen | The OS prompt appears (or the log explains why not in Expo Go). The result is logged. | | |
| 9 | Dark / light | Scheme **light**, then **dark**, then **system** with the OS appearance toggled | The flow switches palettes correctly, with no unreadable text | | |
| 10 | Safe areas | Devices with a notch or Dynamic Island, and gesture navigation | Nothing sits under the status bar or home indicator | | |
| 11 | Offline with cache | Airplane mode, then **Probe flow** | `source: cache`, and the flow still launches | | |
| 12 | Offline, no cache | Airplane mode, **Clear cache**, then **Probe** | `source: fallback` within the timeout, and `DEMO_FLOW` launches | | |
| 13 | Forced fallback | Target **Offline**, then **Launch** | Launches `DEMO_FLOW` with no crash or hang | | |
| 14 | OTA update | Edit a heading in app.kopees.com, **Publish** and confirm, wait about 60s, then **Probe** and **Launch** | `source: network`, and the new copy is visible | | |
| 15 | A/B bucketing | Publish 2 flows on the placement, use **Split users** on Studio's Home, then tap **New user ID** a few times and probe | `variantId` changes between users and stays fixed per user | | |
| 16 | Custom screen | In Studio, add a Custom element with componentName `NativePromo`, then publish and launch | The host-app card renders, and Continue advances | | |
| 17 | Exit paths | **✕** edge tab, Android back button, and the flow's own skip/dismiss | Returns to the panel, and the log records why | | |
| 18 | Cold start persistence | Kill the app, reopen it while offline, then **Probe** | Settings persist and the source is `cache` | | |

Report issues with the device model, OS version, the scenario number, and a screenshot of the event log.
