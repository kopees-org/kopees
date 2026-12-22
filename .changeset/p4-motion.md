---
'@kopees/react-native': minor
---

Smoother screens. A new screen no longer shows for a frame before it animates in, and always starts scrolled to the top. Easing follows Studio's preview: "linear", "ease out" and "ease in and out" used to look the same. With the phone's "reduce motion" setting on, screens and elements fade without moving, and loops stand still. Typing or picking an answer redraws only the elements that show it. Fixes an answer that got lost when another question on the same screen moved on right after it.
