---
'@kopees/react-native': patch
---

Flow starts are sent at once, and waiting events when the app goes to the background. Before, analytics could miss people who left a flow early and closed the app. Events also say which version of the flow the person saw (`flowVersion`).
