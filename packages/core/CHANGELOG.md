# @kopees/core

## 0.14.0

### Minor Changes

- 62cb8c7: Analytics events can say which version of a flow the person saw, in the optional `flowVersion`.

### Patch Changes

- 5e6e0f5: Answer keys that JavaScript uses itself, such as `constructor`, can't cause problems, and a flow with one can't be published. Long texts with `{{ }}` are read faster.

## 0.13.0

### Minor Changes

- 1ec5432: Flows can work out numbers from answers, such as a quiz score or yearly savings (`flow.calculations`), show them in any text as `{{calc.<key>}}` and pass them to the app. Rules can ask for a range of numbers (`atLeast` and `below`). New MCP tool: `set_flow_calculations`.
- 1ec5432: Interactions can play a sound: one of 13 built-in ones or your own file, once or for as long as a screen is open. React Native apps pass `onPlaySound` with the player they use.
- e98c24b: Fonts and text styles. A flow can use any of about 2,000 free Google fonts, your own font files or the phone's own styles, for the whole flow (`theme.headingFont`, `theme.bodyFont`) and for one heading, subtext, badge or button (`textStyle`: font, weight, italic, underline or strikethrough, capitals and letter spacing).
  
  - React Native: pass `loadFont` so flows can load their fonts, for example with `expo-font`. Without it, people see the phone's own letters.
  - Core: `withFontFiles` from `@kopees/core/fonts` adds the font files a flow needs.
  - MCP: the new `find_fonts` tool, and fonts in `update_theme_tokens`, `add_element` and `update_element`.
- 02ba339: Icon and button elements can show about 19,000 icons from Phosphor, Material Symbols, Hugeicons, Tabler and Lucide, through the new `iconUrl`. `icon` stays as the one that older apps show. `@kopees/core/icons` has the list and a search, and the new MCP tool `find_icons` gives addresses to use.
- 1ec5432: Interactions can start when people shake the phone, and stickers and background layers can follow when they tilt it (`tilt`). React Native apps pass `watchMotion` with the accelerometer they use.
- 1ec5432: Things on a screen can move after a tap, a long press, a swipe or an answer, with the main button or when the screen opens, and then go to another screen (`screen.interactions`). A background can have parts that move on their own (`backgroundMedia.layers`). New MCP tool: `set_screen_interactions`.
- 141acfb: Names of well-known fonts lead to one that flows can use: "Times New Roman" to Tinos, "Arial" to Arimo, "SF Pro" to the phone's own font. Core has `usableFont` and `LOOKALIKE_FONTS`, and the MCP font tools take these names.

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
