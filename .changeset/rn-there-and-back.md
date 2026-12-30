---
'@kopees/react-native': patch
---

Interactions that move something there and back work: in 0.13.0 the first move was stopped as soon as the second one was planned, so nothing moved. On Android, the white edge around a sticker is no longer cut off. The README's example for sounds now stops a looping sound when people leave the screen, and keeps a phone on silent quiet. Layers and stickers that follow the phone move smoothly, also when the app's sensor is slow. The README now names the Android permission that shaking needs with `expo-sensors`.
