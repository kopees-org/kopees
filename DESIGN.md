---
version: alpha
name: Framer-design-analysis
description: "A confident dark-canvas builder marketing site that treats the page like a working artboard — pure black surfaces, white display type set in GT Walsheim Medium with aggressive negative tracking, and a single confident blue (#0099ff) reserved for hyperlinks and selection states. The page rhythm is broken by oversized vibrant gradient atmosphere panels — magenta, violet, orange spotlights — that act as living showcase tiles, not decoration. Every CTA is a white pill on dark; every card is a translucent or charcoal surface; every section title pulls letter-spacing tight enough to feel like a poster."

colors:
  primary: "#ffffff"
  on-primary: "#000000"
  accent-blue: "#0099ff"
  ink: "#ffffff"
  ink-muted: "#999999"
  canvas: "#090909"
  surface-1: "#141414"
  surface-2: "#1c1c1c"
  hairline: "#262626"
  hairline-soft: "#1a1a1a"
  inverse-canvas: "#ffffff"
  inverse-ink: "#000000"
  gradient-magenta: "#d44df0"
  gradient-violet: "#6a4cf5"
  gradient-orange: "#ff7a3d"
  gradient-coral: "#ff5577"
  semantic-success: "#22c55e"

typography:
  display-xxl:
    fontFamily: GT Walsheim Framer Medium
    fontSize: 110px
    fontWeight: 500
    lineHeight: 0.85
    letterSpacing: -5.5px
  display-xl:
    fontFamily: GT Walsheim Medium
    fontSize: 85px
    fontWeight: 500
    lineHeight: 0.95
    letterSpacing: -4.25px
    fontFeature: ss02
  display-lg:
    fontFamily: GT Walsheim Medium
    fontSize: 62px
    fontWeight: 500
    lineHeight: 1.00
    letterSpacing: -3.1px
    fontFeature: ss02
  display-md:
    fontFamily: GT Walsheim Medium
    fontSize: 32px
    fontWeight: 500
    lineHeight: 1.13
    letterSpacing: -1.0px
  headline:
    fontFamily: Inter
    fontSize: 22px
    fontWeight: 700
    lineHeight: 1.20
    letterSpacing: -0.8px
    fontFeature: cv05
  subhead:
    fontFamily: Inter Variable
    fontSize: 24px
    fontWeight: 400
    lineHeight: 1.30
    letterSpacing: -0.01px
    fontFeature: cv11
  body-lg:
    fontFamily: Inter Variable
    fontSize: 18px
    fontWeight: 400
    lineHeight: 1.30
    letterSpacing: -0.18px
    fontFeature: cv11
  body:
    fontFamily: Inter Variable
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.30
    letterSpacing: -0.15px
    fontFeature: cv11
  body-sm:
    fontFamily: Inter Variable
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.40
    letterSpacing: -0.14px
    fontFeature: cv11
  caption:
    fontFamily: Inter Variable
    fontSize: 13px
    fontWeight: 500
    lineHeight: 1.20
    letterSpacing: -0.13px
    fontFeature: cv11
  micro:
    fontFamily: Inter Variable
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.20
    letterSpacing: -0.12px
    fontFeature: cv11
  button:
    fontFamily: Inter Variable
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.0
    letterSpacing: -0.14px
    fontFeature: cv11

rounded:
  xs: 4px
  sm: 6px
  md: 10px
  lg: 15px
  xl: 20px
  xxl: 30px
  pill: 100px
  full: 9999px

spacing:
  hair: 1px
  xxs: 4px
  xs: 8px
  sm: 12px
  md: 15px
  lg: 20px
  xl: 30px
  xxl: 40px
  section: 96px

components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: 10px 15px
  button-primary-pressed:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
  button-secondary:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: 10px 15px
  button-translucent:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.xxl}"
    padding: 8px 14px
  button-icon-circular:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.full}"
    size: 40px
  pricing-tab-default:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: 8px 14px
  pricing-tab-selected:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: 8px 14px
  text-input:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: 10px 14px
  text-input-focused:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: 10px 14px
  pricing-card:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.xl}"
    padding: 24px
  pricing-card-featured:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.xl}"
    padding: 24px
  template-card:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.lg}"
    padding: 12px
  gradient-spotlight-card:
    backgroundColor: "{colors.gradient-violet}"
    textColor: "{colors.ink}"
    typography: "{typography.subhead}"
    rounded: "{rounded.xl}"
    padding: 32px
  gradient-spotlight-card-magenta:
    backgroundColor: "{colors.gradient-magenta}"
    textColor: "{colors.ink}"
    typography: "{typography.subhead}"
    rounded: "{rounded.xl}"
    padding: 32px
  gradient-spotlight-card-orange:
    backgroundColor: "{colors.gradient-orange}"
    textColor: "{colors.ink}"
    typography: "{typography.subhead}"
    rounded: "{rounded.xl}"
    padding: 32px
  product-mockup-tile:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.xl}"
    padding: 16px
  feature-row:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.xs}"
  comparison-row:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.xs}"
  top-nav:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.xs}"
    height: 56px
  faq-row:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: 24px
  footer:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.caption}"
    rounded: "{rounded.xs}"
    padding: 64px 32px
---

## Overview

Framer's marketing canvas is a near-pure black artboard. The dominant surface is `{colors.canvas}` — almost pure black with a faint warmth — and on top of it sits oversized white display type set in **GT Walsheim Medium** with letter-spacing pulled to extreme negative values (-5.5px on the 110px display, -4.25px on the 85px hero). The page reads like a poster: one assertive statement per band, generous breathing room above and below.

The single accent is `{colors.accent-blue}` — used scarcely, mostly for hyperlinks, selection halos, and a subtle blue-tinted shadow ring on focused inputs. The brand chrome itself is monochrome: white pill buttons, charcoal cards, gray secondary text. What makes Framer distinctive is the rhythm break — every few sections the page drops in a **vibrant gradient atmosphere card**: a magenta-violet spotlight, a sunset-orange wash, a coral-pink panel. These aren't section backgrounds; they're individual cards arranged in a card grid, each one a small living poster that shows what Framer can produce.

Body type is **Inter Variable**, with Framer leaning hard into Inter's character variants (`cv01`, `cv05`, `cv09`, `cv11`, `ss03`, `ss07`, `dlig`) — the result is a body voice that feels custom-tuned, with single-storey "a", straight-leg "l", and tabular figures. There's no light mode on the marketing site; the brand IS dark.

**Key Characteristics:**
- Black-canvas marketing system: `{colors.canvas}` is the surface for hero, body, pricing, FAQ, and footer alike — no light interludes.
- Massive negative letter-spacing on display sizes (-5.5px / -4.25px / -3.1px) creates a poster-grade headline cadence.
- White pill (`{components.button-primary}`) is the only primary CTA shape across the site; secondary actions live as charcoal pills (`{components.button-secondary}`) or text links.
- Oversized **gradient spotlight cards** (violet, magenta, orange, coral) act as showcase tiles inside the dark grid; they are individual cards, not section backgrounds.
- Inter Variable with bespoke OpenType character variants (`cv01/05/09/11`, `ss03/ss07`, `dlig`) used everywhere body type appears — the typographic voice is unmistakable.
- Border radius scale runs from 4px utility chips up to 100px pills and full circles, with 15–20px the default for cards and 30px for atmospheric gradient cards.
- A single chromatic accent `{colors.accent-blue}` reserved for hyperlinks, focus, and selection — never decorative.

## Colors

> Source pages: framer.com (home), /ai/, /startups/, /marketplace/templates/nudge/, /gallery/a16z-speedrun-×-tonik, /pricing.

### Brand & Accent
- **Pure White** ({colors.primary}): The brand primary surface. Every primary CTA pill, every display headline, every body line on canvas.
- **Sky Blue** ({colors.accent-blue}): The single chromatic accent. Hyperlinks, focused-input rings, and a few selection states. Never used for backgrounds or as a brand fill.

### Surface
- **Canvas** ({colors.canvas}): Default page background — near-black with a faint warmth. Footer, pricing, hero, and FAQ all sit on it.
- **Surface 1** ({colors.surface-1}): One step above canvas — pricing cards, secondary buttons, mockup tiles.
- **Surface 2** ({colors.surface-2}): Two steps above — featured pricing card, hero pill backdrop, selected pricing tab.
- **Hairline** ({colors.hairline}): 1px borders on input groups, comparison-table dividers.
- **Hairline Soft** ({colors.hairline-soft}): Subtler dividers — between FAQ rows and footer column rules.
- **Inverse Canvas** ({colors.inverse-canvas}): Pure white — used as the surface of light-on-dark pill CTAs and a small set of light-mode template thumbnails embedded in the showcase grid.

### Text
- **Ink** ({colors.ink}): All headline and emphasized body type — pure white.
- **Ink Muted** ({colors.ink-muted}): Secondary type — gray (#999999) used for meta info, footer columns, comparison-row labels, deselected pricing tabs. Hierarchy on the dark canvas is carried by ink → ink-muted contrast, not by weight changes.

### Semantic
- **Success Green** ({colors.semantic-success}): Pricing comparison-table checkmarks. Glyph fill, not surface.

### Brand Gradient (signature)
- **Gradient Magenta** ({colors.gradient-magenta}): Spotlight card variant.
- **Gradient Violet** ({colors.gradient-violet}): Spotlight card variant — most common.
- **Gradient Orange** ({colors.gradient-orange}): Spotlight card variant — sunset wash.
- **Gradient Coral** ({colors.gradient-coral}): Spotlight card variant — coral/pink.

These four sit as oversized atmospheric tiles inside otherwise monochrome card grids — a dark canvas with one or two glowing spotlight cards is a recurring page signature.

## Typography

### Font Family

- **GT Walsheim Framer Medium** / **GT Walsheim Medium** — Framer's display typeface. Geometric, slightly humanist, very confident at large sizes with extreme negative tracking. Fallbacks: `GT Walsheim Medium Placeholder` system font.
- **Inter Variable** — System body typeface. Used with extensive OpenType character variants: `cv01` (alternate "1"), `cv05` (alternate "g"), `cv09` (alternate "i" / "l"), `cv11` (alternate "0"), `ss03` / `ss07` stylistic sets, `dlig` discretionary ligatures, and `tnum` for numerics in tabular contexts. The result is a body voice that feels bespoke without commissioning a custom face.
- **Inter** — Used selectively for `{typography.headline}` (the 22px / 20px tier). The non-variable cut catches small tracking targets that the variable file rounds.

### Hierarchy

| Token | Size | Weight | Line Height | Letter Spacing | Use |
|---|---|---|---|---|---|
| `{typography.display-xxl}` | 110px | 500 | 0.85 | -5.5px | Largest hero headline (home, AI page) |
| `{typography.display-xl}` | 85px | 500 | 0.95 | -4.25px | Section opener headlines |
| `{typography.display-lg}` | 62px | 500 | 1.00 | -3.1px | Sub-section openers |
| `{typography.display-md}` | 32px | 500 | 1.13 | -1.0px | Card titles, smaller display |
| `{typography.headline}` | 22px | 700 | 1.20 | -0.8px | Pricing tier headlines, FAQ category titles |
| `{typography.subhead}` | 24px | 400 | 1.30 | -0.01px | Lead body next to display headlines |
| `{typography.body-lg}` | 18px | 400 | 1.30 | -0.18px | Hero subhead, lead paragraphs |
| `{typography.body}` | 15px | 400 | 1.30 | -0.15px | Default body, card descriptions |
| `{typography.body-sm}` | 14px | 500 | 1.40 | -0.14px | Pricing comparison rows, dense data |
| `{typography.caption}` | 13px | 500 | 1.20 | -0.13px | Eyebrows, footer columns, meta |
| `{typography.micro}` | 12px | 400 | 1.20 | -0.12px | Disclaimer, footnote |
| `{typography.button}` | 14px | 500 | 1.0 | -0.14px | Pill buttons |

### Principles

- **Letter-spacing scales with size, hard.** Display-xxl pulls -5.5px (5% of size); body sticks to about -1% (-0.15px on 15px). The result: posters at the top, comfortable reading at body.
- **OpenType character variants are the brand voice.** Switching off `cv11`, `ss03`, etc. visibly changes the body voice — the brand depends on them.
- **Weight stays in a narrow band.** Display sits at 500, body at 400, body-sm/caption at 500. Hierarchy is carried by size + tracking, not by 700/900 ramps.
- **Tight line-heights everywhere.** Even body runs at 1.30 — Framer's editorial tone is denser than typical SaaS marketing.

### Note on Font Substitutes

If implementing without GT Walsheim Medium, suitable open-source substitutes include **Mona Sans**, **Geist**, or **Inter** at weight 600–700 with manually tightened tracking. Mona Sans's hairline weights at 100–300 are particularly close to Framer's cleaner section openers. Inter Variable is open-source — keep it as-is and preserve the documented OpenType variants.

## Layout

### Spacing System

- **Base unit**: 5px (Framer uses non-standard 5/10/15/20/30 increments rather than the more common 4/8/16/24).
- **Tokens (front matter)**: `{spacing.hair}` 1px · `{spacing.xxs}` 4px · `{spacing.xs}` 8px · `{spacing.sm}` 12px · `{spacing.md}` 15px · `{spacing.lg}` 20px · `{spacing.xl}` 30px · `{spacing.xxl}` 40px · `{spacing.section}` 96px.
- Card interior padding: `{spacing.lg}` 20px on pricing cards; `{spacing.xl}` 30px on gradient spotlight cards.
- Pill button padding: 10px vertical · 15px horizontal — `{components.button-primary}`.
- Section padding (vertical): roughly `{spacing.section}` 96px on home; tighter (~64px) on pricing comparison.

### Grid & Container

- Max content width sits around the 1199px breakpoint, with side gutters that scale toward `{spacing.xl}` on desktop.
- Card grids on the home gallery use 2-up at desktop, collapsing to 1-up below 810px.
- Pricing tier grid is 4-up across the documented breakpoints; comparison table beneath it uses fixed-width left column with horizontally scrolling tier columns at narrow widths.

### Whitespace Philosophy

The dark canvas IS the whitespace. Where lighter brands lean on white air to separate sections, Framer leans on long stretches of black with a single oversized statement floating in the middle. Sections separate by mode change: a band of charcoal cards, then a band of black with a gradient spotlight, then back to charcoal — like cuts in a dark film.

## Elevation & Depth

| Level | Treatment | Use |
|---|---|---|
| 0 (flat) | No shadow, no border | Default for canvas-mounted display type, FAQ rows, footer |
| 1 (charcoal) | `{colors.surface-1}` lift on canvas | Pricing cards, mockup tiles, secondary buttons |
| 2 (light-edge) | `rgba(255,255,255,0.10)` 0.5px top edge + `rgba(0,0,0,0.25)` 0px 10px 30px drop | Floating product cards, modal cards |
| 3 (selected) | `rgba(0,153,255,0.15)` 0px 0px 0px 1px ring | Focused inputs, selected option |

Four shadow signatures recur across the homepage: a 1px subtle drop, a translucent blue ring, a thick near-black 2px outline (used as the active-element marker on sub-nav), and the layered light-edge + drop-shadow used for floating cards.

### Decorative Depth

- **Gradient spotlight cards** are the dominant depth device — color saturation against black canvas substitutes for shadow-driven elevation.
- **Layered product mockups** (browser frames containing live Framer-built sites) sit inside `{colors.surface-1}` cards with the level-2 light-edge treatment.
- **Subtle blue ring (focus / selected)** is the only chromatic depth signal — used to mark the active state of input groups and pricing tier toggles without changing the underlying surface.

## Shapes

### Border Radius Scale

Framer's extracted radius set is unusually granular (1px, 4px, 5px, 6px, 8px, 10px, 12px, 15px, 20px, 30px, 40px, 100px). The named scale below picks the levels the marketing surface actually consumes.

| Token | Value | Use |
|---|---|---|
| `{rounded.xs}` | 4px | Small chip / utility radius |
| `{rounded.sm}` | 6px | Inline tag, badge |
| `{rounded.md}` | 10px | Form input, list item |
| `{rounded.lg}` | 15px | Template card thumbnails |
| `{rounded.xl}` | 20px | Pricing cards, mockup tiles |
| `{rounded.xxl}` | 30px | Gradient spotlight cards, oversized panels |
| `{rounded.pill}` | 100px | All primary text CTAs |
| `{rounded.full}` | 9999px | Circular icon buttons, avatar circles |

### Photography & Illustration Geometry

- Embedded site mockups (browser-chromed previews of Framer-built sites) sit in `{rounded.xl}` 20px tiles with `{spacing.md}` 15px interior padding.
- Gradient spotlight cards use `{rounded.xxl}` 30px corners — softer than the 20px content cards by design, to make them feel like atmospheric panels rather than tighter UI.
- Icon glyphs and sub-nav glyphs render in `{rounded.full}` circles at 32–40px sizes.

## Components

### Buttons

**`button-primary`** — White pill on dark canvas. The primary CTA across home, pricing, AI, and gallery pages.
- Background `{colors.primary}`, text `{colors.on-primary}`, type `{typography.button}`, padding 10px 15px, rounded `{rounded.pill}`.
- Pressed state lives in `button-primary-pressed` (the live site uses a transform-scale shrink rather than a darkened fill).

**`button-secondary`** — Charcoal pill. Used for secondary navigation actions ("Sign in", "Talk to sales") and as the visual counterpart to the primary pill.
- Background `{colors.surface-1}`, text `{colors.ink}`, type `{typography.button}`, padding 10px 15px, rounded `{rounded.pill}`.

**`button-translucent`** — Translucent / lifted secondary used on top of busy backgrounds (gallery hero, gradient cards).
- Background `{colors.surface-2}`, text `{colors.ink}`, type `{typography.button}`, rounded `{rounded.xxl}`, padding 8px 14px.

**`button-icon-circular`** — 40px circle for inline icon actions (carousel arrows, social links).
- Background `{colors.surface-1}`, text `{colors.ink}`, rounded `{rounded.full}`, size 40px.

### Pricing Tabs

**`pricing-tab-default`** + **`pricing-tab-selected`** — The pill-toggle that switches between Basic / Pro / Business / Enterprise on `/pricing`.
- Default: `{colors.canvas}` background, `{colors.ink-muted}` text, rounded `{rounded.pill}`.
- Selected: `{colors.surface-2}` background, `{colors.ink}` text — selected = lift, not color. Surface depth communicates "active" without needing a chromatic fill.

### Inputs & Forms

**`text-input`** + **`text-input-focused`** — Form fields on `/pricing` (seat-count, currency switcher) and the in-product preview surfaces.
- Background `{colors.surface-1}`, text `{colors.ink}`, type `{typography.body}`, rounded `{rounded.md}`, padding 10px 14px.
- Focused state retains the same surface; the focus ring is the level-3 blue-tinted shadow `rgba(0,153,255,0.15)` 0 0 0 1px.

### Cards & Containers

**`pricing-card`** — Each tier on `/pricing`.
- Background `{colors.surface-1}`, text `{colors.ink}`, type `{typography.body}`, rounded `{rounded.xl}`, padding 24px.

**`pricing-card-featured`** — The Pro tier (visually emphasized).
- Background `{colors.surface-2}`, otherwise identical structure. The lift is one surface step up — no chromatic outline.

**`template-card`** — Thumbnail tile in the home "Built with Framer" gallery and `/marketplace`.
- Background `{colors.surface-1}`, text `{colors.ink}`, type `{typography.body-sm}`, rounded `{rounded.lg}`, padding 12px.

**`product-mockup-tile`** — Larger tile that frames a live product UI mock (Framer canvas, Workshop video, AI translate panel).
- Background `{colors.surface-1}`, text `{colors.ink}`, type `{typography.body-sm}`, rounded `{rounded.xl}`, padding 16px.

### Gradient Spotlight Cards (signature)

The defining decorative surface of Framer's marketing — oversized atmospheric tiles dropped into otherwise monochrome card grids. Variants:

**`gradient-spotlight-card`** — violet ground (most common).
- Background `{colors.gradient-violet}`, text `{colors.ink}`, type `{typography.subhead}`, rounded `{rounded.xl}`, padding 32px. (The on-site card often pushes to `{rounded.xxl}` 30px when it spans a wider tile.)

**`gradient-spotlight-card-magenta`** — magenta-pink ground.
- Background `{colors.gradient-magenta}`, otherwise identical.

**`gradient-spotlight-card-orange`** — sunset-orange wash.
- Background `{colors.gradient-orange}`, otherwise identical.

(Coral pink follows the same shape with `{colors.gradient-coral}`.)

### Comparison & FAQ

**`feature-row`** + **`comparison-row`** — Single rows inside the pricing comparison table.
- `feature-row`: `{colors.canvas}` background, `{colors.ink}` text. Header rows.
- `comparison-row`: `{colors.canvas}` background, `{colors.ink-muted}` text. Data rows with `{typography.body-sm}` and 1px `{colors.hairline-soft}` underlines.

**`faq-row`** — Each accordion line in the pricing-page FAQ.
- Background `{colors.canvas}`, text `{colors.ink}`, type `{typography.body}`, rounded `{rounded.md}`, padding 24px.

### Navigation

**`top-nav`** — Sticky bar on `{colors.canvas}` with the Framer wordmark left, primary nav links centered, and a `button-secondary` ("Sign in") + `button-primary` ("Get started for free") pair right.
- Background `{colors.canvas}`, text `{colors.ink}`, type `{typography.body-sm}`, height 56px.
- Mobile: collapses primary links into a hamburger; the two pill CTAs collapse into a single primary pill on the bar.

### Footer

**`footer`** — Dense link grid on `{colors.canvas}` with the Framer wordmark left and 5–6 columns of caption-sized links.
- Background `{colors.canvas}`, text `{colors.ink-muted}`, type `{typography.caption}`, padding 64px 32px.

## Do's and Don'ts

### Do

- Reserve `{colors.primary}` (white) and `{colors.canvas}` (near-black) as the system's two anchor surfaces. Every band of the page chooses one or the other.
- Push display-size letter-spacing aggressively negative — `{typography.display-xxl}` at -5.5px is the brand signature, not a stylistic accident.
- Use `{colors.accent-blue}` only for hyperlinks, focus rings, and selected indicators. Never as a background or button fill.
- Drop one or two `gradient-spotlight-card` variants into a card grid; they are the brand's atmosphere device. Don't overdo it — three or more in the same viewport reads as a moodboard, not a system.
- Compose every CTA as a pill (`{rounded.pill}`); secondary actions live as charcoal pills, never as bordered ghost buttons.
- Keep body type Inter Variable with character variants `cv01`, `cv05`, `cv09`, `cv11`, `ss03`, `ss07` enabled — the brand voice depends on them.
- Use surface lift (canvas → surface-1 → surface-2) to mark hierarchy on dark, not opacity changes on white type.

### Don't

- Don't ship a light-mode marketing page. Framer's identity is dark.
- Don't introduce mid-tone gray text outside `{colors.ink-muted}`. The hierarchy is binary: `ink` or `ink-muted`.
- Don't use `{colors.accent-blue}` as a brand fill (e.g., a blue CTA pill). The blue is a signal color, not a surface.
- Don't square off CTAs. Pill (`{rounded.pill}`) or full circle is the brand vocabulary.
- Don't reduce the negative letter-spacing on display sizes "for accessibility". The compression is intrinsic to the brand voice; reduce the SIZE if needed, but keep the percentage.
- Don't apply gradient backgrounds to whole sections. Gradients are CARDS, not section grounds.
- Don't combine more than one chromatic accent. The palette is monochrome plus one blue plus the gradient family — not "blue, green, and red".

## Responsive Behavior

### Breakpoints

| Name | Width | Key Changes |
|---|---|---|
| Desktop | 1199px | Default desktop layout |
| Tablet | 810px | Card grids collapse 4-up → 2-up; nav becomes hamburger |
| Mobile-Lg | 809px | Pricing comparison table becomes per-tier accordion |
| Mobile-XS | 98px | Smallest documented breakpoint — single-column everything |

### Touch Targets

- Pill buttons (`button-primary`, `button-secondary`) maintain a minimum 44px tap height across all viewports — combine `{typography.button}` 14px line-height with the documented 10px vertical padding.
- Circular icon buttons (`button-icon-circular`) are 40px on desktop and grow to 44px on touch viewports.
- Pricing-tab pills hold ≥40px tap height; below 810px they may collapse into a horizontal-scroll row instead of stacking.

### Collapsing Strategy

- **Nav**: horizontal nav with a centered link group + right-anchored pill pair collapses to a hamburger overlay below 810px. The `button-primary` stays visible on the bar.
- **Card grids**: the gallery and template-card grids go 2-up on desktop → 1-up on mobile. Gradient spotlight cards retain `{rounded.xxl}` corners at every viewport — they don't bleed.
- **Pricing comparison table**: collapses into per-tier accordions below 810px to avoid horizontal scroll.
- **Display type**: `{typography.display-xxl}` 110px scales down toward `{typography.display-lg}` 62px on tablet and `{typography.display-md}` 32px on mobile, preserving the percentage-negative letter-spacing.

### Image Behavior

- Embedded product mockups (browser frames containing live Framer-built sites) maintain their aspect ratio and never crop.
- Gradient spotlight cards keep their gradient orientations across breakpoints — the gradient direction is part of the brand spec.

## Iteration Guide

1. Focus on ONE component at a time and reference it by its `components:` token name (e.g., `{components.button-primary}`, `{components.gradient-spotlight-card}`).
2. When introducing a new section on the dark canvas, decide first which surface lift it lives on — `{colors.canvas}` for hero/FAQ, `{colors.surface-1}` for cards, `{colors.surface-2}` for featured cards. The depth choice is the most consequential decision.
3. Default body to `{typography.body}` with all the documented OpenType variants; reach for `{typography.subhead}` only inside spotlight cards.
4. Run `npx @google/design.md lint DESIGN.md` after edits — `broken-ref`, `contrast-ratio`, and `orphaned-tokens` warnings flag issues automatically.
5. Add new variants as separate component entries (`-pressed`, `-featured`, `-selected`) — do not bury them in prose.
6. Treat `{colors.accent-blue}` as a single-shot signal color: hyperlinks, focus, and selection — that's it. If you find yourself reaching for a second blue, the brand is drifting.
7. Gradient spotlight cards are scarce by design. One or two per long page is the spec; three is a moodboard.

## Known Gaps

- The exact gradient stops for the spotlight cards are derived from screenshot pixels rather than from CSS variables — the production gradients are likely defined as `linear-gradient` strings on individual elements rather than as design tokens. Treat the documented `{colors.gradient-*}` hex values as base anchors, not as exact gradient specs.
- Form-field validation / error styling is not visible on the inspected pages because no error states render in the static screenshots.
- Dark mode is the only mode — no light-mode adaptation is documented because the marketing site does not ship one.
- The marketplace template detail page returned sparser CSS variable data than the other pages; surface tokens for that page were inferred from the matching home / gallery treatment rather than extracted directly.

---

# Studio editor (product UI)

Everything above describes the brand: colours, type and the marketing voice. This part specifies the **editor** at app.kopees.com, which has to feel familiar to Figma and Framer users while staying the Kopees brand. Tokens live in `apps/studio/src/shell/tokens.css`. The colour tokens are in `apps/studio/src/styles/theme.css`; the rest of the editor styles are split by component in `apps/studio/src/styles/` (cascade order in `index.css`).

## Layout

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Top bar (48px): ◩ Editor ▾ · file v1 │ Device | Canvas · Edit | Preview │ ↶ ↷ ✓ Publish │
├──────────────┬───────────────────────────────────────────────┬───────────────┤
│ Left (248px) │ Canvas (infinite, dotted)                     │ Right (288px) │
│ Screens      │   ┌──────┐  ┌──────┐  ┌──────┐                │ Properties of │
│ ──────────── │   │phone │→ │phone │→ │phone │  artboards     │ the selection │
│ Layers       │   └──────┘  └──────┘  └──────┘                │ in sections   │
│              │                                               │ (Design/Flow/ │
│              │                                               │  Data tabs)   │
└──────────────┴───────────────────────────────────────────────┴───────────────┘
```

- **Tools stay in a fixed top bar.** Figma's UI3 moved its toolbar to a floating bar at the bottom, and its forum feedback was largely negative: the bar covers the canvas and pulls attention away from the design. Insert and editing tools stay in the top bar. Studio UX v2 adds only a small floating bar for *view* controls (select, hand, light/dark preview, zoom); see below.
- **The left panel** stacks **Screens** above **Layers**, like Figma's Pages above Layers:
  - Screens: the flow's screens in order. The section sizes to its content, up to 45% of the panel.
  - Layers: the block tree of the selected screen, grouped by Header, Page content and Footer.

  Row actions (move, duplicate, delete) appear on hover or keyboard focus.
- **The canvas** shows every screen as a phone artboard, with its name above the frame and flow arrows between frames. Click an artboard to select its screen; click a block inside it to select the block.
- **The right panel** shows the properties of the selection, grouped in collapsible sections with the most-used controls first. A header row holds actions for the selection (duplicate, delete, move). It doesn't jump around between selections of the same kind.
- **Studio's other pages** open from the sidebar (Studio UX v2). The editor is full screen; “Flows” at the top left goes back.
- **The canvas has two views** in the top bar: **Device**, one phone at a time with Edit and Preview, and **Canvas**, every screen as an artboard on the flow map.

## Density

| Token | Value | Use |
|---|---|---|
| `--ui-row-h` | 32px | layer and screen rows, property rows |
| `--ui-control-h` | 28px | inputs, selects, segmented controls |
| `--ui-text-xs` / `sm` / `md` | 12 / 12 / 13px | labels / values / panel titles. Nothing in the interface is smaller |
| `--ui-radius` | 6px | controls inside the chrome |
| `--ui-gap-*` | 4px grid | all spacing in the chrome |

**Publish** is the one blue-filled button (`--accent`), because it changes live apps (Studio UX v2). White pill CTAs stay for primary dialog actions. Inside the chrome, buttons are 28px, quiet and ghost-styled.

## Selection and focus

- Blue text uses `--accent-ink`, which passes AA on every surface in both themes. `--accent` is for fills and lines.
- Selection is the one blue (`--accent`): a 1.5px outline on the canvas, and a tinted row in Layers and Screens.
- Hover shows a 1px outline at 50% accent on the canvas, and `--panel-hover` on rows.
- Keyboard focus uses `--shadow-focus` everywhere; never remove outlines without a replacement.

## Keyboard shortcuts (Figma-compatible where they overlap)

| Keys | Action |
|---|---|
| `⌘K` (also `⌘/`) | Command palette: every action, page and screen, searchable. Also the search button in the top bar |
| `V` / `H` | Canvas view: Move (select) / Hand tool; hold `Space` to pan temporarily |
| `⌘Z` / `⇧⌘Z` | Undo / redo |
| `⌘D` | Duplicate the selected layer, or the screen when the screen itself is selected |
| `R` / `O` / `L` / `⇧L` | Draw a rectangle, circle, line or arrow on the phone |
| `T` | Add a text |
| `]` / `[` | Bring the selected element to the front, or send it to the back |
| `⌘]` / `⌘[` | Bring it one step forward, or send it one step back |
| `⌫` / `⌦` | Delete the selected layer; a selected screen asks first |
| `↑ ↓ ← →` (`⇧` for 10px) | Nudge the selected layer |
| `⌘+` / `⌘−` | Zoom in / out (Device view) |
| `⇧1` / `⇧0` | Zoom to fit / to 100% (Device view) |
| `⌘\` | Hide or show the side panels |
| `⌘↵` | Preview the flow, or stop previewing |
| `Esc` | Select the screen (parent of the selected layer); closes menus and the palette |

On Windows and Linux, `⌘` is `Ctrl`; the palette and tooltips show the right key for the platform. Publishing is deliberately not in the palette: it changes live apps, so it stays a visible button.

Shortcuts never fire while typing in an input, and every action also has a visible control (`docs/STUDIO_SKILLS.md`).

## Motion and performance

- Panel and hover transitions are 90–160ms, with named properties only (never `transition: all`). Durations drop to 0 under `prefers-reduced-motion`.
- Fonts are self-hosted (Inter and Mona Sans variable woff2, SIL OFL 1.1), and Studio makes no third-party requests to render.
- Heavy pages (Templates, Integrations and its pages, media picker) load on demand. Long lists (layers, templates) only render rows on screen.
- Edits apply locally first and sync in one debounced save. The canvas never waits on the network.

## Studio UX v2 (Phase 2b)

The maintainer signed off the clickable mockup on 2026-12-21. It borrows interaction patterns from pro design tools, but nothing that is theirs: no names, logos or assets. Everything above in this part still applies. Where they differ, this section wins. Steps U.2–U.11 in `docs/DELIVERABLES_AND_ACCEPTANCE.md` (Deliverable 11) build it.

**Scope: onboarding only.** Kopees renders onboarding flows. It does not configure paywalls, prices or purchases, and Studio copy, sample data, metrics and templates never talk about them. A flow ends by returning control to the host app. What the app shows next is its own business.

### Shell

```
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ ◩ Editor ▾ │ + ▢ T │      Focus app onboarding · ● main_onboarding · A/B running     │ KS ▷ Share [Publish] │
├────────────────┬────────────────────────────────────────────────────┬────────────────┤
│ Screens Layers │  ▷ Welcome  iPhone 16 · 393  +                     │ Agent  Style   │
│ Assets         │  ┌────────┐   ┌────────┐   ┌────────┐               │                │
│ [Search…]      │  │ phone  │   │ phone  │   │ phone  │               │                │
│ Flow        +  │  └────────┘   └────────┘   └────────┘               │                │
│ 1 Welcome      │          ┌──────────────────────────┐              │                │
│ 2 Goal quiz    │          │ ↖  ✋  ☾ │ 64% ⌄          │              │                │
│                │          └──────────────────────────┘              │                │
└────────────────┴────────────────────────────────────────────────────┴────────────────┘
```

- **Top bar (48px, `--shell-topbar-h`):**
  - Left: "‹ Flows", a link back to the library, then the insert tools: screen, element (the insert panel), shape, text.
  - Centre: the flow name, then how many campaigns show it ("In 2 campaigns" with a green dot, or "Not in use"), which links to them, and the version.
  - Right: search (`⌘K`), the account, undo and redo, an issue count when the flow can't be published, Preview (`⌘↵`), Share (U.7) and Publish.
  - Publish is the only blue fill. It uses `#0074e0` rather than the brand `#0099ff`, because white text on `#0099ff` is only 3.0:1; `#0074e0` gives 4.6:1 (WCAG AA).
- **Sidebar (`shell/AppSidebar.tsx`),** on every page except the editor, which needs the full width:
  - From the top: the workspace switcher, Search (`⌘K`), Overview, Flows (Library, Templates), Campaigns, Analytics (its charts), Integrations (All, Connect app, AI tools, API keys), Settings (its sections). At the bottom: Docs, the interface theme, Collapse and the account.
  - An item shows its pages underneath while one of them is open. A page never has a second navigation of its own for them.
  - 240px wide. It collapses to a 56px rail of icons (remembered per browser), and is a drawer under 860px.
  - Every item is a link, so it opens in a new tab and shows its address. The open page has `aria-current="page"`, a neutral fill and brighter, heavier text. No colored edge or glow.
- **Addresses (`shell/route.ts`):** going to another page, section, chart or flow is a step that browser Back undoes. Changing the view inside the editor isn't. After a step, focus goes to the page's `<h1>` (`shell/PageTitle.tsx`), which also names the browser tab. Older links still work: `page=home`, `page=tests`, and the Settings sections `keys` (now a page under Integrations) and `danger` (now `privacy`).
- **Shortcuts:** Editor `⌥1`, Campaigns `⌥2`, Analytics `⌥3`, Integrations `⌥4`, Settings `⌥5`. The numbers never change. They work on every page, but not while typing.
- **Left panel (248px by default, 200–420px):** Screens, Layers and Assets tabs (arrow keys move between tabs, and the last tab is remembered), then one search field that filters the open tab by every word typed.
  - Screens: the flow's screens with their actions. Double-click a screen to open its layers.
  - Layers: the selected screen's layers by region (Header, Page content, Footer).
  - Assets: the media the flow uses (click to select where it's used) and the theme colors for the previewed mode (click to copy the hex).
- **Resizing:** both side panels resize from their inner edge (`role="separator"`). Dragging writes the width once per frame without re-rendering the editor. Arrow keys resize by 8px (`⇧` 32px), and Home or a double-click resets. Widths are remembered per browser, and the right panel goes from 260 to 460px (288px by default).
- **Right panel:** Agent, Style, Prototype, Theme and Code tabs. Agent comes first, and only when the server has an AI key (`GET /v1/agent/status`).
  - Every section is collapsible (a caret button with `aria-expanded`), and its state is remembered per browser (`shell/FigSection.tsx`). Optional sections with nothing set show only their title and a "+": Element Animation does this today, and Effects and Visibility will when they become their own sections.
  - Style starts with a row of alignment icons. Below it are the selection's name and its Region (Header, Page, Footer), Size (Fixed, Fill, Fit) and Position (live X and Y), then Appearance. Sections such as Effects, Motion and Visibility stay empty until "+" adds a property.
  - Agent (`agent/AgentPanel.tsx`) is hidden when no AI key is configured. It holds the daily quota ("12 of 50 today"), "New chat", the conversation (your messages right-aligned, the agent's tool steps as small check rows, then its answer), and a composer (Enter sends, Shift+Enter adds a line, Stop while it works). **Attach** (or paste, or drop on the panel) adds up to 4 images, PDFs or text files, shown as removable chips with thumbnails. **Memory** opens the notes the agent keeps for the workspace, each with "Forget", plus "Forget everything". After a reply that changed the flow: "Undo all" and "Publish…", which asks for confirmation inline. The chat is remembered per browser; a picker for older chats comes later. Screen readers hear one status line per reply instead of every streamed word.
- **Floating view bar (44px, centred 18px above the bottom):** Device / Canvas, light/dark preview and, in Device view, the grid for moving elements and zoom. In Canvas view, select (`V`) and hand (`H`) stay in the flow map's own toolbar. A 14px radius, the elevated panel color, a 1px border and a soft shadow. It holds view controls only.

### Adding elements

- **Insert panel (`InsertPanel.tsx`):** opens over the left panel from `+`, and stays open so several elements can be added. Categories with a search on the left, picture cards on the right, drawn in the flow's own theme. A click adds the element, and a drag puts it where it's dropped: a line shows the place between two elements, and a shape lands under the pointer. `Esc` closes it.
- **Shape tool:** the top bar's button draws the last used shape, and its arrow lists all eight. Drag on the phone to draw, or click for a standard size. `⇧` keeps it even (a square, a circle, a line at a multiple of 45°) and `⌥` draws from the middle. Then the tool is put away and the shape is selected.
- **Handles:** a selected shape has one at each corner and one below to turn it. A line has one at each end. Other elements have one at each side for their width. One drag is one undo step.

### Layers

- `layout.layer` says which element lies in front, within the header, the page or the footer. Without it, pinned elements lie in front of moved ones, and those in front of the rest (`elementLayer` in core).
- The same four moves are in the Style panel, in the right-click menu on the phone and in the Layers list, in the palette and on the keyboard. A move that changes nothing is off.

### Moving elements on the phone

Dragging is the core editing gesture, so it has to feel immediate and calm.

- **Drag:**
  - Pointer events with pointer capture, so the drag survives leaving the element.
  - Position is written as `transform: translate3d()` once per animation frame. No layout properties change during a drag.
  - No transition while dragging. On drop the element settles with `transform 160ms cubic-bezier(.2,.8,.2,1)`, or with no animation under `prefers-reduced-motion`.
- **While moving:** the element keeps its real size, with a `grabbing` cursor and a 1px accent box exactly on its edges. It isn't scaled up or given a shadow, so lines and distances touch what they measure.
- **Snapping:**
  - Edges snap to edges and middles to middles: of the other elements, of the screen, and of its margins. The nearest wins, within 4px on the user's screen at any zoom.
  - The moving element's edges and middles always show as lines, across and down, inside the phone's screen only. They are dashed and faint, and turn into a solid 1px `#ff5577` guide when they line up with something.
  - Equal distances to the neighbours snap too. I-shaped bars mark them, from one element's edge to the other's, with the distance in pixels beside each. The elements it measures to get a thin outline in the same color. Edges are what people see: the letters of a text, and a drawing or badge without the empty space around it.
  - An 8px grid shows on the phone during a drag, and catches the element only when no guide is near. The grid button in the view bar turns it off, and the browser remembers it.
  - `⇧` keeps the element on a straight line. `⌘` or `Ctrl` moves it freely, without snapping.
  - Elements are clamped to the screen's safe area, clear of the status bar and the footer. Shapes may go over the edges, with 16px left to grab.
- **Feedback:** a small accent label under the element shows `x  y` while dragging. The Style panel follows the selection and shows the same numbers live.
- **Keyboard:** arrow keys nudge the focused element by 1px, or 10px with `⇧`. Elements are real `<button>`s with an `aria-label` ("Move Heading (arrow keys nudge)").
- **Undo:** one drag, or one run of nudges, is one undo snapshot.
- **Schema:** stored positions need a schema change. That goes through the `sdui-block-change` parity checklist in U.6, and old flows keep their stacked layout through a `.default(...)`.

### Campaigns (mode `⌥2`)

A campaign is one place in the app (a placement) with a name. It's the only page that decides who sees which flow, and any flow can be in any campaign.

- **List:** name, placement, status (Live, Not live, No flows), audiences, flows, started, completed and rate. Filters All, Live and No flows, and search. The whole row opens the campaign, and only its name is a link.
- **Create campaign:** a name and a placement. The placement follows the name until someone types one, and the form shows it in the line of app code that uses it. A placement that's taken links to its campaign.
- **Campaign page:** the sidebar becomes its icon rail. On the left are the name, the placement (with copy) and the **audiences**, checked top to bottom. "Everyone else" is always last: it can't be moved, paused or removed. An open audience has Move up and Move down, and audiences can be dragged.
- **Tabs of an audience:**
  - **Flows:** a preview of each flow with its share. "Add flow" lists every flow of the library and "New flow", then asks for the split, even to start with. "Edit split" offers separate iOS and Android splits for Everyone else. The first flow of a campaign goes live for everyone, and the dialog says so.
  - **Results:** a verdict in one sentence, then a table with each flow's people, starts, goal count, rate and chance to beat the first flow. Until every flow has 1,600 people it says "Too early to tell", and never names a leader. One flow has nothing to compare with. Below are a **screen funnel** per flow, next to each other (the three busiest, then "Show all"), and **quiz answers**: one table per question, with a column per flow that asks it. Flows ask the same question when they share the answer key and an option. Everyone else covers the whole campaign ("Everyone in this campaign") for a period: filters for dates, platform and app version, a chart over time with a line per flow, a table that compares the flows, then the funnels and quiz answers. It gives no verdict, because its flows didn't start together.
  - **Settings:** name, Pause or Resume, End. Who it's for and the goal are fixed once it starts, so results stay comparable.
- **When an earlier audience gets the same people,** a note says so, on the form and on the audience.
- **Confirming:** everything that changes live apps says who is affected, on a button labeled "Update live apps" (invariant 6).
- **Later:** a chart over time for one audience, new installs only, notification opt-in as a goal, audiences by country or app version.

### Analytics (mode `⌥3`)

Every campaign, added up and compared. What belongs to one campaign (its screen funnel, quiz answers and flows) is in that campaign's Results tab. The layout follows a product-analytics pattern: pick a chart type on the left, read one big chart on the right.

- **Left:** the charts: Flow starts, Completed flows, Completion rate, Time to complete, Notifications allowed, Loading time, Fallback rate.
- **Filters:** one row above the chart: dates (7 days, 4, 13 or 52 weeks), platform, app version once apps send one, and "Break down by" (campaign, nothing, platform, app version). With several campaigns it starts on campaign. Up to four weeks shows days, longer ranges show weeks.
- **Chart:**
  - The total with its change against the period before.
  - A line per series, with a light fill when there's only one. A day nobody started leaves a gap in the rate, not a zero.
  - Pointing at the chart, or the arrow keys, shows the date and every line's value. "Show as a table" has every number.
  - With more than four campaigns (or flows, in Results), the four with the most starts get a line and the rest share "Other campaigns".
- **Campaigns compared:** a table with each campaign's flows, starts, change, completed, rate, typical time and notifications. Each row opens the campaign's Results tab.
- **Funnel (in Results):** a horizontal bar per screen of a flow. It names the screen most people leave on only when everyone sees the same screens in order.
- **No sample data:** without numbers the page says so and links to Connect app.
- **Dataviz rules:** series are blue, orange, aqua and yellow in that order, and grey for everything else (`--series-*` in `analytics-page.css`). Each interface has its own steps, checked for color blindness. The earlier blue and violet pair looked the same to people with protanopia. A color belongs to a flow, campaign or platform, not its rank. Gridlines are quiet and numbers use `tabular-nums`.
- **App versions:** the four newest get a line, the newest in blue. Older ones and people whose app sends none share one grey line, named for what's in it.
- **Later:** an Ask bar for questions in plain words.

### Popovers and pages

- **Publish:** live version and age (the author later); how many installs it reaches; every campaign that gets the new version; a line that says so when a first publish goes to everyone, or when nobody gets the flow yet; warnings that open the issues; a note that apps pick it up the next time they open the flow; "Copy flow URL"; a blue "Publish v8", which waits until the campaigns are known.
- **Share:** an email invite with a role, then the members with their role (presence later). Owners and admins see the invite form and pending invites with Revoke. When the server sends no email, the form offers "Copy invite link" instead of "Invite sent".
- **Color picker:**
  - Solid, Linear and Radial tabs, a saturation square and a hue slider.
  - HEX and alpha fields and an eyedropper.
  - The flow's colors as saved styles, and "New color style".
- **Overview** (`OverviewPage.tsx`), Studio's first page:
  - Dates and platform, then a tile each for flow starts, completed flows and completion rate: the number, its change against the period before, and a small trend line. A tile links to its chart, which has every value and a table.
  - Live campaigns with their numbers in the same period (the five with the most starts), then the four flows edited last.
  - A new workspace gets a checklist: create a flow, add it to a campaign, connect the app. Only the next step has the main button. The checklist goes away once all three are done, and the tiles appear once someone starts a flow.
- **Flows** (`FlowsPage.tsx`): the library. Who sees a flow is decided in Campaigns, never here.
  - Filters All, In use, Not in use and Archived, search, and a grid or a list (remembered per browser). "New flow" asks only for a name.
  - Folders: once a flow is in one, a second row filters by folder (All folders, each folder with its count, No folder). A folder is only a name on its flows, so an empty one disappears. "New flow" adds to the folder that's open. Folders never change what apps show.
  - A card is a large preview, the name, when it was edited, and one status: "In 2 campaigns" or "Not in use". "Unpublished changes" shows next to it when true.
  - The card opens the editor. Everything else is in its "⋯" menu (`shell/MenuButton.tsx`): Add to a campaign, Results, Rename, Move to a folder, Duplicate, Archive. Add to a campaign continues on the campaign's page, with the flow ready in the split.
  - Results adds up the flow's campaigns, and says that someone in two of them counts twice.
- **Integrations:** everything Kopees connects to, as logo cards that open their setup.
  - All: "Your app" (a card per SDK, and whether an app is live), "AI tools" (a card per tool, and what one did last) and "API keys".
  - Connect app and AI tools have the same shape: pick a card, follow numbered steps on the left, and watch it work on the right. Setup makes the key for you, and puts it in the code.
  - AI tools also lists what the tools can do, by topic and closed at first. Names people read come first, tool ids second.
- **Settings:**
  - Your account; General (name, what the AI agent remembers, more workspaces, leaving and deleting it); Members; Billing (only where plans are sold, with the usage) or Usage (everywhere else); Data and privacy (one person's data, raw events).
  - Billing: the plan in one sentence with "Manage plan", then one table that compares the plans. The buttons are in its header. Paying, cards and invoices are on Stripe's pages.
  - Controls someone's role doesn't allow are left out, not disabled. Removing a person, clearing memory and leaving ask first.
  - Rows in boxes, under a short title. Buttons that delete are outlined and quiet until pointed at. Rows have the label and description on the left and the control on the right.

## Third-party logos

Wherever Studio names a third-party platform or tool (Expo, React Native, Swift, Android, Flutter, GitHub, Google, MCP clients), it shows the official mark next to the name. The marks live in one module, `apps/studio/src/BrandIcons.tsx`; platform marks come from Simple Icons (CC0). They're used only to show compatibility, never to imply endorsement. Logos are `aria-hidden`, so the text label stays the accessible name. Important choices, such as the platform in first-run setup, are large, selectable logo cards with a clear selected state, not small chips.

