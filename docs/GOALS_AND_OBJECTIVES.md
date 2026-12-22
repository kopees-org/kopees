# Kopees — Goals & Objectives

## Product Vision
Build a **100% practical, production-ready, real-time Server-Driven UI (SDUI) mobile onboarding studio** with the ergonomics, speed and polish of professional design tools, native-first for React Native / Expo teams. Kopees is onboarding only: no paywalls, prices or billing.

## Core Goals
1. **True Element-Level Composability (No Rigid Monoliths):**
   Every onboarding screen is a composable stack of independent elements (`Heading`, `Subtext`, `Badge`, `Visual Media`, `Quiz`, `Text Input`, `Social Proof`, `Feature List`, `Comparison`, `Loader`, `Permission`, `Inline Button`, `Spacer / Divider`). Users can add, reorder, duplicate, delete, align, style, and position *any* element on *any* screen—even screens created from templates.
2. **Direct Manipulation & Zero-Friction Editing:**
   Tapping any individual element on the live phone preview (a title, a subtitle, a 3D icon, a quiz list, or the footer CTA) selects that exact layer, highlights it with a Figma-style selection frame, and focuses its properties in the right Inspector. Users can move elements with X/Y inputs, keyboard arrow nudging, or direct drag.
3. **Figma-Grade Visual Craft & Accessibility:**
   - Dark and light interfaces with one blue accent, as specified in [`DESIGN.md`](../DESIGN.md).
   - Strict compliance with Vercel Web Interface Guidelines (semantic HTML, keyboard navigation, visible `:focus-visible`, ARIA live regions, non-destructive confirmation + undo, `prefers-reduced-motion`).
4. **End-to-End Parity (Schema → Edge API → Studio → React Native SDK):**
   Every block, typography token, layout offset, gradient fill, animation, Next.js-cached image URL, device bundle asset, and Lottie animation defined in `@kopees/core` renders faithfully in both the Studio preview and `@kopees/react-native`.

5. **Many Flows, Measured:**
   A workspace holds many flows. Teams make one live, split users by percentage per platform, or compare flows in campaigns, and every flow has its own results. People keep the flow they got.
