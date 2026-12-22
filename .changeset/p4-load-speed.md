---
'@kopees/react-native': minor
---

Onboarding opens faster and can't get stuck. `loadFlow` now resolves within `timeoutMs` even when storage or a response body never finishes, no longer waits for the flow to be saved, and sends one request when asked twice at once. The images of the screens that can come next are loaded early. A permission or haptics callback that throws no longer stops the flow, and a second tap on a permission button doesn't skip a screen. New optional prop `renderLoading`.
