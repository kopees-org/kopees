---
"@kopees/react-native": minor
---

- `flow_started` now says whether the person saw the latest flow, a saved one, or the one bundled with the app (`{ shown }`). Studio shows it under Analytics → Fallback rate.
- Analytics events that can't be sent, because the phone is offline or the server has a problem, are kept in memory (up to 200) and sent with the next ones, instead of being dropped.
