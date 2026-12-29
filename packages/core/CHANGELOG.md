# @kopees/core

## 0.12.0

### Minor Changes

- 8cc9508: Answer tiles show a PNG picture without the white edge that other pictures get, so 3D objects and other cut-outs stand on the tile itself.
- 6ca52ff: Pictures and screen backgrounds can hold a short video (`video`), and Lottie animations a still picture (`stillUrl`). The picture shows first, and the video loads after it. The picture stays when the video can't be loaded, when "reduce motion" is on, and in apps with an older SDK. In React Native, pass `renderVideo` to play videos with the player your app uses. With "reduce motion" on, a looping Lottie animation now plays once.
- aa3f63d: Flows can have shapes (rectangle, circle, triangle, diamond, hexagon, star, line and arrow) with a color, gradient, outline, size and turn, and a layer for each element that says which lies in front. Both are optional: flows without them look the same, and apps with an older SDK skip the shapes.

## 0.6.0

### Minor Changes

- 9cfb856: Bolder screens: background patterns, stickers that float, fall, rise or can be dragged, poster-sized headings, picture tiles and chips for quizzes, sliding feature cards and reviews, and rulers and sliders for numbers such as height and weight. All are optional fields in the flow, and there is still no native module. The back button can be a chevron (`theme.backStyle`), and feature cards can show a photo. Screens slide in half as far as before, and background photos get the same light-to-dark shade as in Studio. An SDK older than this shows the same flow without them. The answer to a question with a number picker is a number. A flow with reviews marked `sample` can't be published.
- 6eccdd8: Phones draw gradients, 3D icon tiles and the six built-in illustrations like Studio's preview does. Before, a gradient was one flat color and an illustration was a text label. Gradients need React Native 0.76 or later with the New Architecture; others keep a flat color. Nothing to change in your app, and no new native modules. New in core: `backgroundFillCss`, `ILLUSTRATION_SHAPES`, `ICON_3D_COLORS` and `darkerAccent`.

## 0.5.0

### Minor Changes

- f1b9512: `{{answers.<key>.label}}` shows the words of the quiz option someone picked. `{{answers.<key>}}` still shows its id. Apps with an older SDK show the fallback, as in `{{answers.goal.label | your goal}}`. New in core: `optionLabelsOf`.
- 99e2fdb: A placement can have `campaigns`: rules, in order, that give people on a platform (or everyone) their own split of the published flows. `chooseVariant` picks a person's flow from the first campaign that's for them, or from the placement's split. Placements without campaigns work as before.
- 175bc85: Results per campaign. The flow response says which campaign chose the flow (`campaignId`), and the SDK sends it back with its analytics events, also for a cached flow. `AnalyticsEvent` takes an optional `campaignId`. Nothing to change in your app; older SDK versions keep working, and the API works out their campaign.
- f4221f7: People keep the flow they have when a split changes: `chooseVariant` takes an optional `has`, which says what the person got before. New MCP tools for campaigns: `list_campaigns`, `start_campaign`, `update_campaign` and `end_campaign`. The ones that change live apps require `confirm: true`. `FlowLibraryAdapter` has an optional `campaigns`.
- 030a439: iOS and Android can have separate traffic splits. `ExperimentVariant` takes optional `platformWeights`, `variantsForPlatform` returns a platform's shares, and a placement can hold up to 200 variants (was 5). The new MCP tool `set_flow_traffic` makes one flow live or shares users by percentage, and requires `confirm: true`.

### Patch Changes

- b8aa300: Kopees is onboarding only. Flow validation messages now say "Finish" instead of "Paywall Handoff". `DEMO_FLOW` ends on a "Plan Ready" screen instead of a trial timeline. The MCP screen-template and element catalogs no longer list `paywall_handoff`, and the built-in starter flows end on an "All Set" screen. The generated React Native snippet takes an `onFinished` callback. The `paywall_handoff` block remains in the schema and the SDK renderer, so existing flows keep working, and MCP tools still accept it.
- be5175e: Expand `ElementLayout` and `CtaStyle` `offsetX` / `offsetY` bounds (`±480` / `±800`) to support full-screen safe-area drag positioning while keeping `0` defaults for stacked layouts, and elevate `zIndex` for offset elements in `@kopees/react-native`.

## 0.3.0

### Minor Changes

- eb3f6c6: Require Node.js 22 or newer. Node.js 20 reached end of life in April 2026 and no longer gets security fixes. This affects only Node.js consumers (the MCP server and server-side use of `@kopees/core`). React Native apps are unaffected.

## 0.2.0

### Minor Changes

- 1ac5f66: First open-source release under the `@kopees` npm scope (previously `@onboardkit`). `KopeesClient` and `createKopeesMcpServer` replace `OnboardKitClient` and `createOnboardKitMcpServer`; the old names remain as deprecated aliases.
