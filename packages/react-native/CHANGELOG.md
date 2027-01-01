# @kopees/react-native

## 0.14.0

### Patch Changes

- aa881da: Flow starts are sent at once, and waiting events when the app goes to the background. Before, analytics could miss people who left a flow early and closed the app. Events also say which version of the flow the person saw (`flowVersion`).
- Updated dependencies [5e6e0f5]
- Updated dependencies [62cb8c7]
  - @kopees/core@0.14.0

## 0.13.1

### Patch Changes

- b2cba32: Interactions that move something there and back work: in 0.13.0 the first move was stopped as soon as the second one was planned, so nothing moved. On Android, the white edge around a sticker is no longer cut off. The README's example for sounds now stops a looping sound when people leave the screen, and keeps a phone on silent quiet. Layers and stickers that follow the phone move smoothly, also when the app's sensor is slow. The README now names the Android permission that shaking needs with `expo-sensors`.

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

### Patch Changes

- Updated dependencies [1ec5432]
- Updated dependencies [1ec5432]
- Updated dependencies [e98c24b]
- Updated dependencies [02ba339]
- Updated dependencies [1ec5432]
- Updated dependencies [1ec5432]
- Updated dependencies [141acfb]
  - @kopees/core@0.13.0

## 0.12.0

### Minor Changes

- 8cc9508: Answer tiles show a PNG picture without the white edge that other pictures get, so 3D objects and other cut-outs stand on the tile itself.
- 6ca52ff: Pictures and screen backgrounds can hold a short video (`video`), and Lottie animations a still picture (`stillUrl`). The picture shows first, and the video loads after it. The picture stays when the video can't be loaded, when "reduce motion" is on, and in apps with an older SDK. In React Native, pass `renderVideo` to play videos with the player your app uses. With "reduce motion" on, a looping Lottie animation now plays once.
- aa3f63d: Flows can have shapes (rectangle, circle, triangle, diamond, hexagon, star, line and arrow) with a color, gradient, outline, size and turn, and a layer for each element that says which lies in front. Both are optional: flows without them look the same, and apps with an older SDK skip the shapes.

### Patch Changes

- Updated dependencies [8cc9508]
- Updated dependencies [6ca52ff]
- Updated dependencies [aa3f63d]
  - @kopees/core@0.12.0

## 0.10.0

### Minor Changes

- a03319e: On Android, flows no longer draw their top bar under the status bar, or their button under the navigation bar. Apps can pass exact numbers with the new `androidInsets` prop.

## 0.9.0

### Minor Changes

- d9be430: - `flow_started` now says whether the person saw the latest flow, a saved one, or the one bundled with the app (`{ shown }`). Studio shows it under Analytics → Fallback rate.
  - Analytics events that can't be sent, because the phone is offline or the server has a problem, are kept in memory (up to 200) and sent with the next ones, instead of being dropped.
- 2794461: Analytics events now say when someone got to a screen, or finished, by tapping Skip or Back, and on which screen (`{ from, via }`). Studio shows it under Analytics → Screen funnel.

## 0.8.0

### Minor Changes

- 647a8c5: The `flow_completed` analytics event now says how long the flow took, from its first screen to the last tap (`{ durationMs }`). Studio shows it under Analytics → Time to complete.

## 0.7.0

### Minor Changes

- 653c780: Text people type into a text field is no longer sent to analytics. The `answer_selected` event says once that the field was filled in (`{ key, typed: true }`), instead of sending the text after every keystroke. Your app still gets the full text in `onComplete`.

## 0.6.0

### Minor Changes

- 9cfb856: Bolder screens: background patterns, stickers that float, fall, rise or can be dragged, poster-sized headings, picture tiles and chips for quizzes, sliding feature cards and reviews, and rulers and sliders for numbers such as height and weight. All are optional fields in the flow, and there is still no native module. The back button can be a chevron (`theme.backStyle`), and feature cards can show a photo. Screens slide in half as far as before, and background photos get the same light-to-dark shade as in Studio. An SDK older than this shows the same flow without them. The answer to a question with a number picker is a number. A flow with reviews marked `sample` can't be published.
- 6eccdd8: Phones draw gradients, 3D icon tiles and the six built-in illustrations like Studio's preview does. Before, a gradient was one flat color and an illustration was a text label. Gradients need React Native 0.76 or later with the New Architecture; others keep a flat color. Nothing to change in your app, and no new native modules. New in core: `backgroundFillCss`, `ILLUSTRATION_SHAPES`, `ICON_3D_COLORS` and `darkerAccent`.

### Patch Changes

- 9cfb856: The heart icon tile shows a white heart, like Studio, instead of a green one on pink.
- 9cfb856: On iPhone, the keyboard no longer covers the main button on a screen with a text question.
- Updated dependencies [9cfb856]
- Updated dependencies [6eccdd8]
  - @kopees/core@0.6.0

## 0.5.0

### Minor Changes

- f1b9512: `{{answers.<key>.label}}` shows the words of the quiz option someone picked. `{{answers.<key>}}` still shows its id. Apps with an older SDK show the fallback, as in `{{answers.goal.label | your goal}}`. New in core: `optionLabelsOf`.
- 175bc85: Results per campaign. The flow response says which campaign chose the flow (`campaignId`), and the SDK sends it back with its analytics events, also for a cached flow. `AnalyticsEvent` takes an optional `campaignId`. Nothing to change in your app; older SDK versions keep working, and the API works out their campaign.
- 63bd83c: Onboarding opens faster and can't get stuck. `loadFlow` now resolves within `timeoutMs` even when storage or a response body never finishes, no longer waits for the flow to be saved, and sends one request when asked twice at once. The images of the screens that can come next are loaded early. A permission or haptics callback that throws no longer stops the flow, and a second tap on a permission button doesn't skip a screen. New optional prop `renderLoading`.
- 11a2ed7: Smoother screens. A new screen no longer shows for a frame before it animates in, and always starts scrolled to the top. Easing follows Studio's preview: "linear", "ease out" and "ease in and out" used to look the same. With the phone's "reduce motion" setting on, screens and elements fade without moving, and loops stand still. Typing or picking an answer redraws only the elements that show it. Fixes an answer that got lost when another question on the same screen moved on right after it.
- 9b32622: Flows work with VoiceOver and TalkBack: buttons, quiz options (picked or not), switches, headings, inputs and the progress bar say what they are. Small text buttons such as Back and Skip are easier to tap.
- 8525e51: Measure speed: `onScreenTiming` reports how long each screen took to be ready, and where the flow came from (network, cache or fallback). `debug` logs it, and the `screen_viewed` event carries it. The main button no longer shows for a frame before its entrance animation.

### Patch Changes

- 9b32622: When a flow response is broken, for example because the phone's own HTTP cache kept a bad one, the SDK asks once more for the whole flow before it falls back.
- be5175e: Expand `ElementLayout` and `CtaStyle` `offsetX` / `offsetY` bounds (`±480` / `±800`) to support full-screen safe-area drag positioning while keeping `0` defaults for stacked layouts, and elevate `zIndex` for offset elements in `@kopees/react-native`.
- Updated dependencies [f1b9512]
- Updated dependencies [99e2fdb]
- Updated dependencies [175bc85]
- Updated dependencies [f4221f7]
- Updated dependencies [030a439]
- Updated dependencies [b8aa300]
- Updated dependencies [be5175e]
  - @kopees/core@0.5.0

## 0.4.0

### Minor Changes

- 7038ca4: Connect to a workspace and check your setup:
  
  - New `publishableKey` prop (and `KopeesClient` option) sends a `kp_pub_…` key from Studio → Connect app, so requests reach your workspace. It's optional: single-workspace self-hosted servers work without it.
  - New `appVersion` and `debug` props. With `debug`, the SDK logs each request and decision with a `[Kopees]` prefix. In development builds it also warns when it falls back to the cached or bundled flow, and says why (404 placement, 401 key, 426 SDK too old, unreachable `apiUrl`).
  - New `verifyKopeesSetup({ apiUrl, placement, publishableKey })` and `client.verify(placement)` print a one-line health report and never throw.
  - `loadFlow()` now also returns `diagnostics` (`status`, `latencyMs`, `problem`).
  - Requests now carry `X-Kopees-SDK`, `X-Kopees-Platform` and `X-Kopees-App-Version` headers (no user or device identifiers), which power Studio's live "is my app connected?" check.

## 0.3.0

### Patch Changes

- Updated dependencies [eb3f6c6]
  - @kopees/core@0.3.0

## 0.2.0

### Minor Changes

- 1ac5f66: First open-source release under the `@kopees` npm scope (previously `@onboardkit`). `KopeesClient` and `createKopeesMcpServer` replace `OnboardKitClient` and `createOnboardKitMcpServer`; the old names remain as deprecated aliases.

### Patch Changes

- Updated dependencies [1ac5f66]
  - @kopees/core@0.2.0
