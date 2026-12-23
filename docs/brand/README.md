# Kopees logo

A phone screen drawn as an outline, with the arms of a K beside it.

| File | Use |
|---|---|
| `kopees-logo-white.svg`, `kopees-logo-black.svg` | Mark and name, for dark and light backgrounds |
| `kopees-mark-white.svg`, `kopees-mark-black.svg` | The mark alone, 64 pixels and up |
| `kopees-mark-small-white.svg`, `kopees-mark-small-black.svg` | The mark below 64 pixels, and in every icon |
| `kopees-icon-1024.png` | App icon and profile pictures. Platforms round the corners themselves |

- **Use the small version when it's small.** Its line is heavier and the arms touch the screen. The large version reads as "OK" when it shrinks.
- Keep it one color: white on dark, near-black (`#090909`) on light or bright backgrounds.
- Leave space around it at least as wide as the screen in the mark.
- Don't use it below 16 pixels, and don't stretch, fill, rotate or add shadows to it.

Studio draws the mark from `.brand-mark` in `apps/studio/src/styles/workspace.css`. The landing page's menu bar uses the small version with the name (`apps/site/public/logo.svg`). The name is set in Mona Sans (SIL Open Font License), converted to outlines.
