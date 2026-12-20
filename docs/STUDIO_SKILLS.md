# Studio Engineering & Design Skills Playbook

Use these rules during every build and self-review loop:

## 1. Composable SDUI Architecture Skill
- Never hardcode `screen.blocks[0]` in editors or inspectors; always address elements by `block.id`.
- Keep all defaults safe (`Zod .default(...)`) so older saved JSON flows never break when new properties are introduced.
- Every visual property added to the Studio Inspector MUST be implemented in `@kopees/core` AND rendered in `@kopees/react-native`.

## 2. Figma / Superwall Ergonomics Skill
- **Direct Selection:** Clicking any visual element on the canvas selects that exact `blockId` (or `header` / `cta` / `frame`).
- **Predictable Positioning:** Alignment buttons (Left/Center/Right, Top/Middle/Bottom) affect ONLY the selected element; X/Y offsets always show a 1-click "Reset" when non-zero.
- **No Hidden Fields:** If a field is rendered on the phone (e.g. subtitle, option description, testimonial quote, timeline day, feature icon), it MUST have an editable input in the Inspector.
- **Fast Creation:** Adding an element to a screen takes 1–2 clicks with clear labels and icons, never raw JSON editing.

## 3. Vercel Web Interface Guidelines Compliance Skill
- Semantic `<button>`, `<nav>`, `<main>`, `<aside>`, `<h1>`–`<h3>`; zero `<div onClick>` for primary controls.
- Every icon button has `aria-label`; decorative SVGs have `aria-hidden="true"`.
- Every form control has an explicit `<label htmlFor>` or `aria-label`, `autoComplete="off"`, and `spellCheck={false}` on keys/URLs.
- Explicit CSS transitions (never `transition: all`); honor `@media (prefers-reduced-motion: reduce)`.
- Confirmation modal on destructive screen deletion + full Undo/Redo (`⌘Z` / `⌘⇧Z`) across all edits.
- Dual appearance: neutral graphite grey Dark Mode (`#1E1E1E` / `#2C2C2C`) and clean Light Mode (`#E8E8E8` / `#FFFFFF`) with Forest Green (`#2E7D4F`) accent.

## 4. Load Speed Skill
- **Budget:** at most 250 kB of gzipped JS before the sign-in screen, and 250 kB before the editor appears. CI runs `npm run size --workspace=@kopees/studio` after the build and fails over budget.
- **Load on demand:** pages and panels most sessions never open load with `React.lazy`, wrapped in `<LazyBoundary label="…">` (`src/shell/LazyBoundary.tsx`). It shows a loading state and, if the chunk fails (offline, or a new deploy), a Reload button instead of a blank page.
- **Preload on idle:** add new lazy loaders to `preloadLazyPages()` in `App.tsx`, so opening them stays instant.
- **Heavy libraries only when used:** load them inside the handler with `await import(...)`, as `executeMcpTool` does.
