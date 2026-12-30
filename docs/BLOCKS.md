# Block reference

A flow is a list of screens, and a screen is a list of blocks. Studio writes this JSON for you. Read on if you edit flows with an AI agent or in code, or want to know what's possible.

The source of truth is [`packages/core/src/schema.ts`](../packages/core/src/schema.ts). A test compares this page with it.

## A small flow

```json
{
  "id": "welcome",
  "placement": "main_onboarding",
  "name": "Welcome",
  "entryScreenId": "goal",
  "screens": [
    {
      "id": "goal",
      "name": "Goal",
      "blocks": [
        { "id": "title", "type": "heading", "text": "What brings you here?" },
        {
          "id": "goal_quiz",
          "type": "quiz_single",
          "answerKey": "goal",
          "options": [
            { "id": "focus", "label": "Focus better" },
            { "id": "sleep", "label": "Sleep better" }
          ]
        }
      ],
      "next": [
        { "when": { "key": "goal", "op": "eq", "value": "sleep" }, "target": "sleep_tips" },
        { "target": "__complete__" }
      ]
    },
    {
      "id": "sleep_tips",
      "name": "Sleep tips",
      "blocks": [{ "id": "tips_title", "type": "heading", "text": "Let's fix your nights" }]
    }
  ]
}
```

A flow holds 1 to 30 screens, and a screen 1 to 20 blocks.

### Which screen comes next

Rules in `next` are checked in order and the first match wins. A rule without `when` always matches. If nothing matches, the next screen in the list follows. The target `__complete__` ends the flow.

`op` is `eq`, `neq`, `contains` (for answers with several choices) or `exists`.

### Answers in text

| Write | People see |
|---|---|
| `{{answers.name}}` | What they typed or picked |
| `{{answers.goal.label}}` | The words of the option they picked, not its id |
| `{{attr.plan}}` | A value your app passed in `userAttributes` |
| `{{answers.name \| friend}}` | The answer, or "friend" when there is none |

## What every block has

| Field | What it does |
|---|---|
| `id` | Required. Unique on its screen |
| `type` | Required. One of the names below |
| `slot` | `header`, `body` or `footer`: which part of the screen it's in |
| `layout` | Position, layer, size, spacing, colors, effect and animation |
| `modes` | Different values in `light` or `dark` mode |

`layout.layer` (-1000 to 1000) says which element lies in front, among those in the same part of the screen. Higher is nearer, and the main button is at 0. Without it, pinned elements are at 10, moved ones at 2 and the rest at 0. Older SDKs ignore it.

Colors are hex, such as `#2E7D4F`. Without one, a block uses the flow's theme. In the tables, **bold** fields are required.

## Interactions

A screen's `interactions` move things after a tap, a long press, a swipe or an answer, with the main button, or when the screen opens, and can then go to another screen. This sun sets behind the hills when someone taps the title:

```json
{
  "backgroundMedia": {
    "media": { "kind": "image_url", "url": "https://example.com/valley.jpg" },
    "layers": [
      { "id": "sky", "url": "https://example.com/sky.jpg" },
      { "id": "sun", "url": "https://example.com/sun.webp" },
      { "id": "hills", "url": "https://example.com/hills.webp" }
    ]
  },
  "interactions": [
    {
      "id": "sunset",
      "on": "tap",
      "tapId": "title",
      "steps": [{ "kind": "layer", "id": "sun", "y": 24, "durationMs": 3200 }],
      "then": "next"
    }
  ]
}
```

| Property | What it does |
|---|---|
| `on` | `tap` or `hold` (half a second) on the block or sticker in `tapId`, `swipe` in a `direction`, `answer` to the quiz or switch in `tapId`, `shake` (the whole phone), `cta` (the main button) or `open` (by itself) |
| `direction` | For `swipe`: `up`, `down`, `left` or `right`. A drag that scrolls or moves a slider doesn't count |
| `value` | For `answer`: the option's id, or `true` or `false` for a switch. Without it, any answer counts |
| `steps` | Up to 24 movements, one after another |
| `sound` | A sound that starts with it: see [Sounds](#sounds) |
| `then` | `none`, `next`, `back`, `skip`, `complete`, or `screen` with a `screenId`. After `cta`, `none` also goes on |
| `label` | What screen readers say for a sticker that can be tapped |

A step moves one thing: `kind` is `block`, `sticker`, `layer` or `cta`, and `id` is its id. `x` and `y` are in percent of the screen, from the thing's own place. `scale`, `rotate` (degrees) and `opacity` (percent) are measured from how it normally looks. `durationMs`, `delayMs` and `easing` (`ease_out`, `ease_in_out`, `spring` or `linear`) time it, and `withPrevious` starts it together with the step before. An interaction ends after 20 seconds at most.

`backgroundMedia.layers` holds the background in parts, from back to front. All have the size of the whole picture in `media`, which older SDKs show instead. Older SDKs also leave interactions out, so keep the main button, or another button that goes on. For people who switched animations off, things fade to how they end instead of moving.

## Sounds

An interaction can have a `sound`. With `on` set to `open` and `loop` to `true`, it is the sound of the whole screen:

```json
{ "interactions": [{ "id": "rain", "on": "open", "sound": { "source": "rain", "volume": 30, "loop": true } }] }
```

| Field | Values |
|---|---|
| `source` | A built-in one, or the https address of an MP3 or M4A file: `tap`, `pop`, `tick`, `whoosh`, `chime`, `success`, `sparkle`, `bell`, `drum`, `rain`, `waves`, `wind`, `heartbeat` |
| `volume` | 0 to 100, in percent of the phone's own volume |
| `delayMs` | How long it waits, up to 10 seconds |
| `loop` | Goes on until people leave the screen. Otherwise it plays once, to its end |

The iOS and Android SDKs play sounds by themselves. A phone on silent stays silent, and other apps' music goes on. React Native and Flutter apps [connect a player](../packages/react-native/README.md#sounds) first (`onPlaySound`, `playSound`). SDKs up to 0.2.0 play none.

The built-in sounds are made by `scripts/make-sounds.mjs`, so they are free to use, like the rest of the package.

## Shaking and tilting

An interaction with `on` set to `shake` starts when people shake the phone. To let a sticker or a background layer follow the phone when people tilt it, give it a `tilt` from -20 to 20: how far it moves, in percent of the screen's width. Give what is near more than what is far, such as 1 for the sky and 5 for the hills. Below 0, it moves the other way.

The iOS and Android SDKs feel this by themselves, without asking people for a permission. React Native and Flutter apps [connect the sensor](../packages/react-native/README.md#shaking-and-tilting) first (`watchMotion`, `accelerometer`). SDKs up to 0.2.0 don't react. With reduced motion, nothing follows the phone. Not everyone can shake a phone, so keep the main button too.

## Calculated results

A flow's `calculations` work out numbers from answers while people go through it:

```json
{
  "calculations": [
    {
      "key": "bmi",
      "formula": "weight / (height / 100) ^ 2",
      "decimals": 1,
      "labels": [{ "below": 18.5, "text": "Below average" }, { "below": 25, "text": "Average" }, { "text": "Above average" }]
    },
    { "key": "score", "formula": "mood + habits", "decimals": 0, "points": { "mood": { "good": 3, "bad": 0 }, "habits": { "run": 1, "swim": 2 } } }
  ]
}
```

- **Show one** in any text with `{{calc.bmi | your BMI}}`, and its words with `{{calc.bmi.label}}`. It follows the answers on the screen as they change.
- **Formulas** take answer keys, earlier calculations, numbers, `+ - * / ^ ( )` and `min`, `max`, `round`, `abs`. Write a key with other characters in square brackets: `[goal-weight]`.
- **Quiz answers** need `points` per option. Several picked options add up, and an option without points counts 0. A switch counts 1 or 0.
- **A result is missing** until every answer it needs is there, or when it isn't a number, such as after dividing by 0. Texts then show their fallback.
- **The app** gets results with the answers in `onComplete`, as `calc.bmi` and `calc.bmi.label`.

**Rules for a range of numbers:** a rule in `next` can ask for a number from `atLeast` up to, but not including, `below`: `{ "when": { "key": "calc.bmi", "atLeast": 18.5, "below": 25 }, "target": "average" }`. Either limit can be left out. It works for results and for answers that are numbers.

SDKs up to 0.2.0 show the fallback instead of a result and pass over these rules, so give both a fallback that makes sense.

## Fonts and letters

`theme.headingFont` is the font of headings, buttons and big numbers, and `theme.bodyFont` that of all other text. `textStyle` changes one heading, subtext, badge or button, or the main button through `ctaStyle.textStyle`:

| Field | Values |
|---|---|
| `family` | A font's name, such as `Playfair Display` |
| `weight` | 100 to 900. Used instead of `fontWeight`. Older SDKs only know `fontWeight`, so set both |
| `italic` | `true` or `false` |
| `decoration` | `underline` or `line_through` |
| `letterSpacing` | -10 to 50, in percent of the text's size |
| `case` | `upper`, `lower` or `title`. Changes how the letters show, not the text |

A font is one of `system`, `rounded`, `serif`, `condensed` and `mono`, which come with the phone, or one of about 2,000 free Google fonts. The phone's own are SF Pro, SF Pro Rounded, New York, Avenir Next Condensed and SF Mono on iPhone, and Roboto, Noto Serif, Roboto Condensed and Droid Sans Mono on Android. Arial, Times New Roman and other licensed fonts can't be shipped with an app, so Studio and the MCP tools offer a free font with the same letter widths instead, such as Arimo and Tinos. The API and the MCP tools add the files a flow needs to its `fonts` when they save it. In a flow you write yourself, such as a bundled fallback, call `withFontFiles(flow)` from `@kopees/core/fonts`. For a font of your own, add its files to `fonts`:

```json
{
  "id": "own_font",
  "placement": "main_onboarding",
  "name": "Own font",
  "entryScreenId": "hello",
  "theme": { "headingFont": "Acme Sans" },
  "fonts": [{ "family": "Acme Sans", "weight": 700, "url": "https://example.com/acme-sans-bold.ttf" }],
  "screens": [{ "id": "hello", "name": "Hello", "blocks": [{ "id": "title", "type": "heading", "text": "Hello" }] }]
}
```

Files are TTF or OTF, and you need a license to use the font in an app. Phones download them once and keep them. The files of Google fonts hold the letters of Western European languages; other letters show in the phone's own font. Until a file is there, or when it can't be loaded, people see the phone's own letters. React Native apps pass `loadFont` to load files. SDKs before 0.13 (React Native) and 0.3 (iOS, Android and Flutter) show the phone's own letters.

## Icons

An `icon` element and a `button` can show any of about 19,000 icons. `iconUrl` is the icon's address and `icon` one of the built-in names, which people see when the picture can't be loaded and in apps with an SDK from before `iconUrl`. Set both:

```json
{
  "id": "icons",
  "placement": "main_onboarding",
  "name": "Icons",
  "entryScreenId": "hello",
  "screens": [
    {
      "id": "hello",
      "name": "Hello",
      "blocks": [
        {
          "id": "heart",
          "type": "icon",
          "icon": "heart",
          "iconUrl": "https://api.kopees.com/v1/icons/phosphor@2.1.1/bold/heart/shape.png",
          "iconColor": "#FF3366",
          "size": 40
        }
      ]
    }
  ]
}
```

| Library | Styles | License |
|---|---|---|
| [Phosphor](https://phosphoricons.com) | `regular`, `thin`, `light`, `bold`, `fill`, `duotone` | MIT |
| [Material Symbols](https://fonts.google.com/icons) | `rounded`, `outlined`, `sharp`, `rounded-fill`, `outlined-fill`, `sharp-fill` | Apache-2.0 |
| [Hugeicons](https://hugeicons.com), the free set | `rounded` | MIT |
| [Tabler](https://tabler.io/icons) | `outline`, `filled` | MIT |
| [Lucide](https://lucide.dev) | `line` | ISC |

Studio has them in a menu with a search, and the MCP tool `find_icons` gives their addresses. In code, use `findIcons` and `iconPath` from `@kopees/core/icons`, and put your API's address before the path.

The API draws the pictures. `shape.png` is one shape that gets the element's color (`iconColor`, or `textColor` on a button). With a color in its place, such as `FF3366.png`, it's a finished picture for a sticker or for `media` of the kind `image_url`, and every SDK version shows it. The library's version is part of the address, so an icon in a live flow never changes. `iconUrl` can also be a picture of your own: a PNG with one shape and nothing behind it.

## Text and pictures

### heading

| Field | Values | Default |
|---|---|---|
| **`text`** | Up to 180 characters | |
| `fontSize` | 16 to 44 | 26 |
| `displaySize` | 16 to 96. Used instead of `fontSize`. Older SDKs only know `fontSize`, so set both | |
| `highlight` | Words of the text to mark | |
| `highlightColor` | The color behind those words | |
| `fontWeight` | `400` to `800` | `700` |
| `align` | `left`, `center`, `right` | `left` |
| `textColor` | Color | Theme |
| `lineHeight` | 1 to 1.8 | 1.2 |
| `textStyle` | See [Fonts and letters](#fonts-and-letters) | |

### subtext

| Field | Values | Default |
|---|---|---|
| **`text`** | Up to 400 characters | |
| `fontSize` | 11 to 24 | 15 |
| `fontWeight` | `400` to `800` | `400` |
| `align` | `left`, `center`, `right` | `left` |
| `textColor` | Color | Theme |
| `lineHeight` | 1.1 to 2 | 1.48 |
| `textStyle` | See [Fonts and letters](#fonts-and-letters) | |

### badge

A small label, often above a heading.

| Field | Values | Default |
|---|---|---|
| **`text`** | Up to 64 characters | |
| `align` | `left`, `center`, `right` | `center` |
| `textColor`, `bgColor`, `borderColor` | Colors | Theme |
| `textStyle` | See [Fonts and letters](#fonts-and-letters) | |

### media

A picture, sticker or animation.

| Field | Values | Default |
|---|---|---|
| **`media`** | See [Pictures and animations](#pictures-and-animations) | |
| `align` | `left`, `center`, `right` | `center` |
| `fullBleed` | `true` fills the width of the screen | |
| `sticker` | A [sticker](#stickers), shown instead of `media`. Older SDKs show `media` | |
| `stickerSize` | 32 to 420 | |
| `frame` | `none`, or `phone` to put the picture in a drawn phone | |

### media_showcase

A picture with a title and text in one card.

| Field | Values | Default |
|---|---|---|
| **`media`** | See [Pictures and animations](#pictures-and-animations) | |
| `captionBadge` | Up to 48 characters | |
| `title` | Up to 140 characters | |
| `description` | Up to 280 characters | |

### hero

A picture, title and text in one block, for a welcome screen.

| Field | Values | Default |
|---|---|---|
| **`title`** | Up to 140 characters | |
| `subtitle` | Up to 320 characters | |
| `badge` | Up to 48 characters | |
| `emoji`, `imageUrl`, `media` | The picture | |
| `align` | `left`, `center`, `right` | `center` |

### spacer

| Field | Values | Default |
|---|---|---|
| `heightPx` | 4 to 120 | 16 |
| `showDivider` | `true` draws a line | `false` |
| `dividerColor` | Color | Theme |
| `shape` | A shape to draw instead of the space, see below | |

`shape` turns a spacer into a rectangle, circle, line or other simple shape. Older SDKs don't know it and leave `heightPx` of space instead, so set `heightPx` to 4 and pin the shape (`layout.verticalAlign`) unless it should push other elements away.

| Field of the shape | Values | Default |
|---|---|---|
| **kind** | `rectangle`, `ellipse`, `triangle`, `diamond`, `hexagon`, `star`, `line`, `arrow` | |
| width | 4 to 800 | 120 |
| height | 4 to 900 | 120 |
| rotate | -180 to 180 degrees | 0 |
| radius | Round corners of a rectangle, 0 to 450 | 0 |
| color | The inside, or the line itself. Always solid: use `layout.opacity` to see through it | Theme accent |
| gradient | Like a screen's `backgroundFill`. For rectangles and ellipses | |
| filled | `false` leaves the inside empty | `true` |
| strokeColor | The outline's color | `color` |
| strokeWidth | The outline, or how thick a line is, 0 to 40 | 0 (lines: 3) |

```json
{
  "id": "sun",
  "type": "spacer",
  "heightPx": 4,
  "shape": { "kind": "ellipse", "width": 220, "height": 220, "color": "#FFB454" },
  "layout": { "verticalAlign": "top", "offsetY": 40, "layer": -1 }
}
```

## Questions

The answer is saved under `answerKey`. Your app gets all answers in `onComplete`. Choices and numbers are also sent with your analytics; typed text isn't.

### quiz_single

One choice.

| Field | Values | Default |
|---|---|---|
| **`answerKey`** | Up to 64 characters | |
| **`options`** | 2 to 8, see below | |
| `question` | Up to 160 characters | |
| `subtitle` | Up to 240 characters | |
| `required` | People must choose to continue | `true` |
| `autoAdvance` | Go to the next screen right after a choice | `false` |
| `display` | `list`, `tiles` (big pictures) or `chips` (small pills) | |

An option has an **`id`**, a **`label`**, and optionally a `subtitle`, `emoji`, `media` or `sticker`. The answer is the option's `id`.

### quiz_multi

Several choices. The answer is a list of option ids.

| Field | Values | Default |
|---|---|---|
| **`answerKey`** | Up to 64 characters | |
| **`options`** | 2 to 10, the same as in `quiz_single` | |
| `question` | Up to 160 characters | |
| `subtitle` | Up to 240 characters | |
| `minSelect` | 0 to 8 | 1 |
| `maxSelect` | 1 to 8 | No limit |
| `display` | `list`, `tiles` or `chips` | |

### text_input

A text field, or something to drag for a number.

| Field | Values | Default |
|---|---|---|
| **`answerKey`** | Up to 64 characters | |
| `label` | Up to 120 characters | |
| `subtitle` | Up to 220 characters | |
| `placeholder` | Up to 120 characters | `Type here…` |
| `required` | People must fill it in to continue | `false` |
| `picker` | Asks for a number instead of text, see below. Older SDKs show the text field | |

`picker` has a `style` (`ruler`, `tall_ruler` or `slider`), `min`, `max`, `step`, `initial` and `unit`. `altUnit` lets people switch to `ft_in` or `lb`; the answer stays in `unit`. `stickers`, `minLabel` and `maxLabel` decorate it.

```json
{
  "id": "height", "type": "text_input", "answerKey": "height",
  "picker": { "style": "tall_ruler", "min": 120, "max": 220, "initial": 170, "unit": "cm", "altUnit": "ft_in" }
}
```

### switch

| Field | Values | Default |
|---|---|---|
| `label` | Up to 80 characters | `Dark Mode` |
| `subtitle` | Up to 160 characters | |
| `action` | `toggle_theme`, `set_answer` or `permission` | `toggle_theme` |
| `answerKey` | Where `set_answer` saves `true` or `false` | |
| `permissionType` | `push`, `att` or `location`, for `permission` | |
| `defaultChecked` | On from the start | `false` |
| `compact` | A smaller version | `false` |
| `align` | `left`, `center`, `right` | `center` |
| `activeTrackColor`, `inactiveTrackColor`, `thumbColor`, `textColor`, `bgColor` | Colors | Theme |

## Buttons and permissions

Every screen already has a main button (`ctaLabel`, `ctaStyle`, or `hideCta` to remove it). Use these for anything extra.

`action` is one of `next`, `back`, `skip`, `complete`, `permission`, `open_url`, `toggle_theme`, `set_light_mode`, `set_dark_mode` or `none`.

### button

| Field | Values | Default |
|---|---|---|
| **`label`** | Up to 60 characters | |
| `action` | See above | `next` |
| `url` | For `open_url` | |
| `permissionType` | `push`, `att` or `location`, for `permission` | |
| `variant` | `primary`, `secondary`, `ghost` | `primary` |
| `size` | `sm`, `md`, `lg` | |
| `icon` | An icon name | |
| `iconUrl` | See [Icons](#icons) | |
| `align` | `left`, `center`, `right` | |
| `bgColor`, `textColor`, `borderColor` | Colors | Theme |
| `textStyle` | See [Fonts and letters](#fonts-and-letters) | |

### icon

A round or square icon button.

| Field | Values | Default |
|---|---|---|
| `icon` | An icon name, such as `close`, `bell` or `arrow_right` | `theme_auto` |
| `iconUrl` | See [Icons](#icons) | |
| `action` | See above | `toggle_theme` |
| `url` | For `open_url` | |
| `permissionType` | `push`, `att` or `location`, for `permission` | |
| `size` | 12 to 56 | 18 |
| `containerSize` | 28 to 84 | 36 |
| `variant` | `filled`, `tinted`, `outline`, `ghost` | `tinted` |
| `shape` | `circle`, `rounded`, `square` | `circle` |
| `align` | `left`, `center`, `right` | `right` |
| `label` | Up to 40 characters. Screen readers say it, so always set it | |
| `showLabel` | Also show the label | `false` |
| `iconColor`, `bgColor`, `borderColor` | Colors | Theme |

### permission

Explains a permission and asks for it. Your app shows the system dialog through `onRequestPermission`.

| Field | Values | Default |
|---|---|---|
| **`permissionType`** | `push`, `att` (tracking, iOS) or `location` | |
| `title` | Up to 140 characters | |
| `description` | Up to 320 characters | |
| `emoji`, `media` | The picture | |
| `allowLabel` | Up to 48 characters | `Enable` |
| `skipLabel` | Up to 48 characters | `Not now` |

## Showing what your app does

### feature_list

| Field | Values | Default |
|---|---|---|
| **`items`** | 1 to 6 | |
| `headline` | Up to 140 characters | |
| `subtitle` | Up to 240 characters | |
| `display` | `list`, `grid`, `carousel` (swipe), `marquee` (drifts sideways) or `columns` (drifts up) | |

An item has an **`id`**, a **`title`**, and optionally a `description`, `icon`, `sticker`, `photo` (an https address) or `color`.

### comparison

A before and after table.

| Field | Values | Default |
|---|---|---|
| **`rows`** | 2 to 5. Each has an `id`, `metric`, `before` and `after` | |
| `headline` | Up to 140 characters | |
| `beforeLabel` | Up to 40 characters | `Without App` |
| `afterLabel` | Up to 40 characters | `With App` |

### social_proof

A star rating and reviews. Use real ones.

| Field | Values | Default |
|---|---|---|
| **`testimonials`** | 1 to 4. Each has an `author` and `quote`, and optionally a `role`, `sticker` or `color` | |
| `rating` | 1 to 5 | 4.9 |
| `ratingCountLabel` | Up to 64 characters | `12,400+ reviews` |
| `headline` | Up to 140 characters | |
| `display` | `list`, `carousel`, `marquee` or `columns` | |
| `sample` | `true` marks made-up examples. A flow with samples can't be published | |

**Always set `rating` and `ratingCountLabel`.** Their defaults are only placeholders.

### loader

Shows steps being ticked off, for example while your app prepares a plan.

| Field | Values | Default |
|---|---|---|
| **`steps`** | 2 to 6 lines of text | |
| `title` | Up to 120 characters | |
| `media` | A picture above the steps | |
| `durationMs` | 1200 to 12000 | 3200 |
| `autoAdvance` | Go on when it's done | `true` |
| `display` | `steps`, or `percent` to count up to 100 | |

## Your own component

### custom

Shows a React Native component from your app.

| Field | Values | Default |
|---|---|---|
| **`componentName`** | Its name in the SDK's `customScreens` | |
| `props` | Anything you want to pass to it | |

The component gets `answers`, `props`, `onNext()` and `onSetAnswer(key, value)`.

## Pictures and animations

`media` takes one of these:

| `kind` | Fields |
|---|---|
| `emoji` | `value` |
| `icon3d` | `name`: `rocket`, `shield`, `sparkle`, `trophy`, `bell`, `brain`, `flame`, `heart`, `compass`, `crown`, `chart` or `lock`. And `size` |
| `illustration` | `name`: `focus_orbit`, `growth_wave`, `calm_meadow`, `celebration_burst`, `security_vault` or `roadmap_steps`. And `height` |
| `image_url` | `url`, `alt`, `width`, `height`, `fit` (`cover` or `contain`). And `video`, see below |
| `device_asset` | `assetKey`, a picture inside your app from the SDK's `assetResolver`. And `alt`, `width`, `height` |
| `lottie_url`, `lottie_asset` | `url` or `assetKey`, `loop`, `speed`, `height`. Your app draws it with `renderLottie`. And `stillUrl`, see below |

Describe pictures in `alt`, because screen readers say it.

### Motion that doesn't slow a screen

A picture can hold a short video, also as a screen's background:

```json
{
  "id": "hero",
  "type": "media",
  "media": {
    "kind": "image_url",
    "url": "https://cdn.example.com/run-still.webp",
    "alt": "Someone running at sunrise",
    "width": 320,
    "height": 260,
    "video": { "url": "https://cdn.example.com/run.mp4", "loop": true }
  }
}
```

The screen opens with the picture. The video starts to load only after the picture is there, and takes its place when it can play. The picture stays when the video can't be loaded, when the background is blurred, when the phone's "reduce motion" setting is on, and in apps with an older SDK. So use a frame of the video as the picture: Studio makes one when you add a video.

- Use MP4 with H.264, which every phone plays, and keep clips short. The iOS and Android SDKs leave out videos above 20 MB. Videos play without sound.
- The iOS and Android SDKs play videos themselves. In React Native and Flutter, your app passes a player: `renderVideo` or `video`. Without one, people see the picture.

For an animation, `stillUrl` is the address of a picture that's shown until the animation has loaded, and in its place when it can't be loaded, when "reduce motion" is on, or when the app has no Lottie player. Without `stillUrl`, a looping animation plays once when "reduce motion" is on.

### Stickers

A sticker is a built-in name (such as `avocado`), an emoji, or a picture's https address. Built-in names are in [`stickers.ts`](../packages/core/src/stickers.ts). A screen's `decor` puts stickers and a drawn pattern behind the blocks, and can make them float, fall or rise.
