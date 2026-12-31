# kopees.com

The landing page. Self-hosters don't need it.

```bash
npm run dev --workspace=@kopees/site   # http://localhost:5174
```

- It's also what people see at app.kopees.com when they aren't signed in. A new file in `public/` needs its path in `apps/studio/wrangler.kopees.toml`; a test checks that.
- `index.html` holds all the text. `src/main.ts` adds the template picker and the split slider.
- `404.html` is what a wrong address shows (`not_found_handling` in `wrangler.kopees.toml`).
- `play.html` is one playable phone, drawn by Studio's own `PhonePreview`. The page opens it in a frame when someone taps **Tap through it**, so visitors who don't never download it.
- `privacy.html`, `terms.html` and `data-processing.html` are the legal pages. Change the date when you change the text. Put `<mark>` around anything that isn't settled: while a mark is left, the build leaves out these pages and the links to them, and `npm run deploy:site` checks that. Text about paying is between `<!-- paid -->` and `<!-- /paid -->`, and is only there with `PRICING=1`. What it replaces is between `<!-- free -->` and `<!-- /free -->`. So the free version can go live before the facts about payments are known.
- `pricing.html` stays out of the build, with the links to it, until you build with `PRICING=1`. A test compares it with the plans in `apps/api/src/billing/plans.ts`.
- `blog/` holds the blog posts, one Markdown file each. The file name is the address. A post without a `date` is a draft: you see it at http://localhost:5174/blog, and the build leaves it out. To publish, give it a date such as `2027-01-31`, merge and deploy. Until a first post has a date, the built site has no blog and no links to it.
- Each post needs a picture for its card and for links to it: 1200 by 630, in `public/social`. `card`, `color` and `screens` at the top of the post say what's on it. Make it with `CHROME_PATH=/path/to/chrome npm run social --workspace=@kopees/site`.
- The build also writes `sitemap.xml`, `robots.txt` and the blog's feed (`scripts/blog.mjs`).
- `src/sdks.ts` holds the install steps and example code for each SDK in the Developers section. A test compares the install steps with Studio's.
- `src/motion.ts` holds everything that moves, with [Motion](https://motion.dev). It loads after the page, and not at all for people who asked for less motion, so the page has to work without it.
- `src/apps.ts` lists the template apps with their stage colors and pictures.
- The pictures in `public/screens` come from the real templates. After changing a template, take them again with `scripts/capture.mjs` (instructions inside).
- The photos in them are from Unsplash, under the [Unsplash License](https://unsplash.com/license).
- The 3D and landscape pictures are our own (`scripts/template-art`).
