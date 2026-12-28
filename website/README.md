# IngUn Photos website

Static site, no build step. Vercel serves this folder. It follows the layout of the IngUn Explorer website.

- `release.js`: version, download URLs, sizes, system versions and the per-platform feature table. While `published` is `false`, the site shows "in testing" and no download links.
- `index.html`: Thai text. English text is in `EN` in `app.js`, matched by `data-i` (text) and `data-alt` (picture descriptions).
- `manual.html`, `manual.css`, `manual.js`: the user guide at `/manual`. Its words, Thai and English, are in `manual-text.js`. Words in `{{ }}` are button names, written exactly as in the app's own text files.
- `demos.js`: the light, crop and trim demos on both pages, which run in the browser and are not the app, and `SHOT`, which picks a screenshot by language and theme.
- `img/shots/`: screenshots from `desktop/screenshots` (1600 px wide, `pc-*`) and `android/screenshots` (540 px wide, `android-*`), as WebP. Replace them when the apps change. If an Android picture gains a language, update `SHOT`.
- `base.css`: font, colour tokens and the demos' styles, shared by both pages.

When the app is released: fill in `release.js`, turn the `"untested"` rows into what was found, check the texts that say "in testing" (`cap`, `f00`, `w2`, `d2`, and in the guide `start`, `status`, `film`, `files` and `help`), and add a chapter on installing.

The app is called IngUn Photos in the text. The supplied logo reads "IngUn Photo"; `img/og.jpg` shows that logo.

`img/logo.png`, `img/cat.webp` (the emblem with an empty face, for the guide's mascot) and the favicons are cut from the logo PlayCH supplied. `img/apps/` comes from the company website. Photos and the bee video come from flutter_gallery_assets (`licenses/flutter-gallery-assets.txt`; the video is CC0). Font: Anuphan, SIL Open Font License (`fonts/OFL.txt`).

`vercel.json` sets a Content-Security-Policy. The theme script in each page's `<head>` is allowed by its hash, so a changed script needs a new hash.
