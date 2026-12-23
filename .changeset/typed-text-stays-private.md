---
'@kopees/react-native': minor
---

Text people type into a text field is no longer sent to analytics. The `answer_selected` event says once that the field was filled in (`{ key, typed: true }`), instead of sending the text after every keystroke. Your app still gets the full text in `onComplete`.
