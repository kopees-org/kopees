---
'@kopees/core': minor
'@kopees/react-native': minor
---

Results per campaign. The flow response says which campaign chose the flow (`campaignId`), and the SDK sends it back with its analytics events, also for a cached flow. `AnalyticsEvent` takes an optional `campaignId`. Nothing to change in your app; older SDK versions keep working, and the API works out their campaign.
