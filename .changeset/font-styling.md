---
'@kopees/core': minor
'@kopees/react-native': minor
'@kopees/mcp': minor
---

Fonts and text styles. A flow can use any of about 2,000 free Google fonts, your own font files or the phone's own styles, for the whole flow (`theme.headingFont`, `theme.bodyFont`) and for one heading, subtext, badge or button (`textStyle`: font, weight, italic, underline or strikethrough, capitals and letter spacing).

- React Native: pass `loadFont` so flows can load their fonts, for example with `expo-font`. Without it, people see the phone's own letters.
- Core: `withFontFiles` from `@kopees/core/fonts` adds the font files a flow needs.
- MCP: the new `find_fonts` tool, and fonts in `update_theme_tokens`, `add_element` and `update_element`.
