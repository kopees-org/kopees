# @kopees/mcp

## 0.14.0

### Patch Changes

- 96fdd59: The Android setup code installs version 0.3.2 of the SDK, which counts everyone who starts a flow.
- 276d4c8: The pictures of the templates are WebP now, about half the size. Flows made from a template before keep the pictures they have. Listing flows no longer loads every flow's content.
- Updated dependencies [5e6e0f5]
- Updated dependencies [62cb8c7]
  - @kopees/core@0.14.0

## 0.13.1

### Patch Changes

- 2b65bb0: The Android setup code installs version 0.3.1 of the SDK, with fonts, icons, interactions, calculated results, sounds and tilting.

## 0.13.0

### Minor Changes

- 1ec5432: Flows can work out numbers from answers, such as a quiz score or yearly savings (`flow.calculations`), show them in any text as `{{calc.<key>}}` and pass them to the app. Rules can ask for a range of numbers (`atLeast` and `below`). New MCP tool: `set_flow_calculations`.
- 1ec5432: Interactions can play a sound: one of 13 built-in ones or your own file, once or for as long as a screen is open. React Native apps pass `onPlaySound` with the player they use.
- e98c24b: Fonts and text styles. A flow can use any of about 2,000 free Google fonts, your own font files or the phone's own styles, for the whole flow (`theme.headingFont`, `theme.bodyFont`) and for one heading, subtext, badge or button (`textStyle`: font, weight, italic, underline or strikethrough, capitals and letter spacing).
  
  - React Native: pass `loadFont` so flows can load their fonts, for example with `expo-font`. Without it, people see the phone's own letters.
  - Core: `withFontFiles` from `@kopees/core/fonts` adds the font files a flow needs.
  - MCP: the new `find_fonts` tool, and fonts in `update_theme_tokens`, `add_element` and `update_element`.
- 02ba339: Icon and button elements can show about 19,000 icons from Phosphor, Material Symbols, Hugeicons, Tabler and Lucide, through the new `iconUrl`. `icon` stays as the one that older apps show. `@kopees/core/icons` has the list and a search, and the new MCP tool `find_icons` gives addresses to use.
- ce00dd5: `set_studio_view` can open the new Integrations and API keys pages in Studio (`integrations`, `keys`).
- 1ec5432: Interactions can start when people shake the phone, and stickers and background layers can follow when they tilt it (`tilt`). React Native apps pass `watchMotion` with the accelerometer they use.
- 1ec5432: Things on a screen can move after a tap, a long press, a swipe or an answer, with the main button or when the screen opens, and then go to another screen (`screen.interactions`). A background can have parts that move on their own (`backgroundMedia.layers`). New MCP tool: `set_screen_interactions`.
- 141acfb: Names of well-known fonts lead to one that flows can use: "Times New Roman" to Tinos, "Arial" to Arimo, "SF Pro" to the phone's own font. Core has `usableFont` and `LOOKALIKE_FONTS`, and the MCP font tools take these names.

### Patch Changes

- 342770a: The setup code for React Native and Flutter says when a flow needs a player for its sounds, or the sensor for shaking and tilting.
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

- 8cc9508: Six new templates, each led by one strong picture or by type instead of stickers: `smart_home` (3D), `music` (glass), `hiking` (depth), `reading` (classical), `skincare` (aesthetic) and `news` (modern). The pictures are our own, with a day and a night version.
- 6ca52ff: Pictures and screen backgrounds can hold a short video (`video`), and Lottie animations a still picture (`stillUrl`). The picture shows first, and the video loads after it. The picture stays when the video can't be loaded, when "reduce motion" is on, and in apps with an older SDK. In React Native, pass `renderVideo` to play videos with the player your app uses. With "reduce motion" on, a looping Lottie animation now plays once.
- aa3f63d: Flows can have shapes (rectangle, circle, triangle, diamond, hexagon, star, line and arrow) with a color, gradient, outline, size and turn, and a layer for each element that says which lies in front. Both are optional: flows without them look the same, and apps with an older SDK skip the shapes.

### Patch Changes

- 52d660d: The Android setup code installs version 0.2.0 of the SDK, which draws shapes and layers.
- Updated dependencies [8cc9508]
- Updated dependencies [6ca52ff]
- Updated dependencies [aa3f63d]
  - @kopees/core@0.12.0

## 0.11.0

### Minor Changes

- f887a02: `list_flows` shows the folder each flow is kept in on Studio's Flows page.
- c006bfd: `generate_sdk_code` writes setup code for iOS (Swift), Android (Kotlin) and Flutter too, with the install step, the command that saves the offline flow and a link to the guide. There is a `kopees://code/…` resource for each. The React Native code no longer asks for pictures that your app doesn't have.

## 0.10.0

### Patch Changes

- a03319e: In the Crewlane template, a sticker no longer sits behind the close button.

## 0.6.0

### Minor Changes

- 9cfb856: Ten original flow templates for `load_flow_template`: nutrition, fitness, sleep, finance, language, habits, recipes, dating, journal and saas, each with its own look in light and dark. Seven show free photos from Unsplash, loaded from its servers. They're also exported from `@kopees/mcp/templates`. `update_screen` takes `decor` and `inkColor`, and `update_theme_tokens` takes `font` and `backStyle`. Two theme presets have new ids, `midnight` and `spotlight`. The tools still accept the old template names and theme ids, but `MCP_THEME_PRESETS` lists only the new ids.

### Patch Changes

- 6eccdd8: The MCP server reports its real version to AI tools. It always said 0.1.0.
- Updated dependencies [9cfb856]
- Updated dependencies [6eccdd8]
  - @kopees/core@0.6.0

## 0.5.0

### Minor Changes

- f1b9512: `{{answers.<key>.label}}` shows the words of the quiz option someone picked. `{{answers.<key>}}` still shows its id. Apps with an older SDK show the fallback, as in `{{answers.goal.label | your goal}}`. New in core: `optionLabelsOf`.
- f4221f7: People keep the flow they have when a split changes: `chooseVariant` takes an optional `has`, which says what the person got before. New MCP tools for campaigns: `list_campaigns`, `start_campaign`, `update_campaign` and `end_campaign`. The ones that change live apps require `confirm: true`. `FlowLibraryAdapter` has an optional `campaigns`.
- 1f0d329: A workspace can hold many flows, each with its own draft and undo history. New tools: `list_flows`, `create_flow` (blank or a copy), `open_flow` and `archive_flow`. Every other tool takes an optional `draftId` to work on one flow; without it, tools use the current flow as before. `load_flow_template` now keeps the flow's placement and variant, so publishing can't replace another flow.
- 030a439: iOS and Android can have separate traffic splits. `ExperimentVariant` takes optional `platformWeights`, `variantsForPlatform` returns a platform's shares, and a placement can hold up to 200 variants (was 5). The new MCP tool `set_flow_traffic` makes one flow live or shares users by percentage, and requires `confirm: true`.
- 74e6f32: `get_funnel_analytics` takes an optional `platform` (`ios` or `android`), and reports every flow published on a placement, including the ones that stopped being live.
- 6350f23: A flow can be used on several placements: `FlowDraftSummary` has an optional `uses` that lists them. `start_campaign` works with a single flow, and `update_campaign` can add flows to a campaign or stop one with a share of 0. Tool names and inputs are the same.
- 56da974: `set_studio_view` can open Studio's new Overview page (`page: 'overview'`), and `StudioPage` includes it. `home` still opens the flow library, now called Flows.
- b8aa300: Kopees is onboarding only. Flow validation messages now say "Finish" instead of "Paywall Handoff". `DEMO_FLOW` ends on a "Plan Ready" screen instead of a trial timeline. The MCP screen-template and element catalogs no longer list `paywall_handoff`, and the built-in starter flows end on an "All Set" screen. The generated React Native snippet takes an `onFinished` callback. The `paywall_handoff` block remains in the schema and the SDK renderer, so existing flows keep working, and MCP tools still accept it.
- e1a117e: `set_studio_view` can open Studio's new Campaigns page (`page: 'tests'`).
- 88b21d7: `set_studio_view` can open Studio's new Analytics page (`page: 'analytics'`).
- 34f8672: Studio has a new Home page, so the Studio view-state tool accepts `page: "home"` and `StudioPage` includes it.
- 18abc51: Studio has a Settings page, so the Studio view-state tool accepts `page: "settings"` and `StudioPage` includes it.

### Patch Changes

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

- 7038ca4: `set_studio_view` can open Studio's new `connect` page (SDK setup and live app status).

## 0.3.0

### Minor Changes

- eb3f6c6: Require Node.js 22 or newer. Node.js 20 reached end of life in April 2026 and no longer gets security fixes. This affects only Node.js consumers (the MCP server and server-side use of `@kopees/core`). React Native apps are unaffected.

### Patch Changes

- Updated dependencies [eb3f6c6]
  - @kopees/core@0.3.0

## 0.2.0

### Minor Changes

- 1ac5f66: First open-source release under the `@kopees` npm scope (previously `@onboardkit`). `KopeesClient` and `createKopeesMcpServer` replace `OnboardKitClient` and `createOnboardKitMcpServer`; the old names remain as deprecated aliases.

### Patch Changes

- d0c67ca: Restore the `kopees-mcp` command. npm 11 drops `bin` entries whose path starts with `./`, so 0.1.0 shipped without it; `npx @kopees/mcp` and `kopees-mcp` work again.
- Updated dependencies [1ac5f66]
  - @kopees/core@0.2.0
