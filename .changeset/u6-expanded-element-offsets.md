---
"@kopees/core": patch
"@kopees/react-native": patch
---

Expand `ElementLayout` and `CtaStyle` `offsetX` / `offsetY` bounds (`±480` / `±800`) to support full-screen safe-area drag positioning while keeping `0` defaults for stacked layouts, and elevate `zIndex` for offset elements in `@kopees/react-native`.
