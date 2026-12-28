# IngUn Photos website

Static site, no build step. Vercel serves this folder. It follows the layout of the IngUn Explorer website.

- `release.js`: version, download URLs, sizes, system versions and the per-platform feature table. While `published` is `false`, the site shows "in development", the plan for the first version, and no links.
- `index.html`: Thai text. English text is in `EN` in `app.js`, matched by `data-i`.
- `manual.html`, `manual.css`, `manual.js`: the user guide at `/manual`. Its words, Thai and English, are in `manual-text.js`. Until the app is published, it teaches ideas only; add app steps, button names and screenshots from the published version.
- `demos.js`: the light, crop and trim demos on both pages. They run in the browser and are not the app.
- `base.css`: font, colour tokens and the demos' styles, shared by both pages.

When the app is released: fill in `release.js`, replace the drawn app at the top of `index.html` with screenshots, check the plan texts `f0` to `f6b` and `w2` to `w6`, and update the guide (`status`, `help` and the "steps will follow" notes).

The app is called IngUn Photos in the text. The supplied logo reads "IngUn Photo"; `img/og.jpg` shows that logo.

`img/logo.png`, `img/cat.webp` (the emblem with an empty face, for the guide's mascot) and the favicons are cut from the logo PlayCH supplied. `img/apps/` comes from the company website. Photos and the bee video come from flutter_gallery_assets (`licenses/flutter-gallery-assets.txt`; the video is CC0). Font: Anuphan, SIL Open Font License (`fonts/OFL.txt`).

`vercel.json` sets a Content-Security-Policy. The theme script in each page's `<head>` is allowed by its hash, so a changed script needs a new hash.
