---
'@kopees/react-native': patch
---

When a flow response is broken, for example because the phone's own HTTP cache kept a bad one, the SDK asks once more for the whole flow before it falls back.
