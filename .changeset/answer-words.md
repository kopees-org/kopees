---
'@kopees/core': minor
'@kopees/react-native': minor
'@kopees/mcp': minor
---

`{{answers.<key>.label}}` shows the words of the quiz option someone picked. `{{answers.<key>}}` still shows its id. Apps with an older SDK show the fallback, as in `{{answers.goal.label | your goal}}`. New in core: `optionLabelsOf`.
