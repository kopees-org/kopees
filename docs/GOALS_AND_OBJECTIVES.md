# Kopees — Goals & Objectives

## Product Vision
Build a **100% practical, production-ready, real-time Server-Driven UI (SDUI) mobile onboarding studio** rivaling Superwall and Figma in ergonomics, speed, and polish—while staying billing-agnostic and native-first for React Native / Expo teams.

## Core Goals
1. **True Element-Level Composability (No Rigid Monoliths):**
   Every onboarding screen is a composable stack of independent elements (`Heading`, `Subtext`, `Badge`, `Visual Media`, `Quiz`, `Text Input`, `Social Proof`, `Feature List`, `Comparison`, `Loader`, `Permission`, `Trial Timeline`, `Inline Button`, `Spacer / Divider`). Users can add, reorder, duplicate, delete, align, style, and position *any* element on *any* screen—even screens created from templates.
2. **Direct Manipulation & Zero-Friction Editing:**
   Tapping any individual element on the live phone preview (a title, a subtitle, a 3D icon, a quiz list, or the footer CTA) selects that exact layer, highlights it with a Figma-style selection frame, and focuses its properties in the right Inspector. Users can move elements with X/Y inputs, keyboard arrow nudging, or direct drag.
3. **Figma-Grade Visual Craft & Accessibility:**
   - Neutral graphite-grey dark mode (`#1E1E1E` / `#2C2C2C`) and clean light mode (`#E8E8E8` / `#FFFFFF`) with Forest Green (`#2E7D4F` / `#54C07F`) accent.
   - Strict compliance with Vercel Web Interface Guidelines (semantic HTML, keyboard navigation, visible `:focus-visible`, ARIA live regions, non-destructive confirmation + undo, `prefers-reduced-motion`).
4. **End-to-End Parity (Schema → Edge API → Studio → React Native SDK):**
   Every block, typography token, layout offset, gradient fill, animation, Next.js-cached image URL, device bundle asset, and Lottie animation defined in `@kopees/core` renders faithfully in both the Studio preview and `@kopees/react-native`.
