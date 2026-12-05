# Logo and icons

The Squonk's Table logo is a hand drawing by the site owner: a d20 shaped like
a teardrop, with two bubbles above it. The owner drew it in Procreate. No
generative AI tool made, redrew, or upscaled any part of it.

Credits text: "Logo and icons: hand-drawn by the site owner."

## How the drawing became vector files

`tools/` holds the scripts. They use only deterministic image processing, in
this order:

1. `1-clean.py`: composites the PNG onto white, upsamples 4x (Lanczos), applies
   a small Gaussian blur, thresholds, closes gaps of about 1 px, and removes
   specks. The shapes, numbers, and proportions stay as drawn.
2. `potrace` traces the result into a single outline path (`-a 1.1 -O 0.5`).
3. `2-simple.py`: builds the favicon variant. It drops the numbers (separate
   ones by component, the ones fused to the outline by erasing their area),
   skeletonizes the lines, bridges the gaps the erased numbers leave, prunes
   short spurs and specks, fills tiny holes, and re-thickens the lines to an
   even width. It traces with `potrace -a 1.2 -O 0.8 -t 60`.
4. `3-svg.py` and `4-icons.py`: write the SVG files and render the PNG and ICO
   files.

Dependencies: `potrace`, `rsvg-convert` (librsvg), and Python with Pillow,
NumPy, SciPy, and scikit-image.

## Files

| File | Use |
| --- | --- |
| `logo-original.png` | The owner's drawing, 1024x1024, untouched. |
| `logo-master.svg` | Cleaned vector master with numbers, one path, `currentColor`. |
| `logo-small.svg` | Simplified variant for small sizes (no numbers). |
| `comparison.png` | Original, master, and small variant at 1024 px and 32 px. |

Published files. There are two kinds, because Safari 26 draws a white frame
around opaque full-bleed tab icons (see the Safari note below).

| File | Background | Notes |
| --- | --- | --- |
| `favicon-light-{16,32,48,96,192}.png` (ink `#6d4bd8`), `favicon-dark-{...}.png` (ink `#a78bfa`) | transparent | Scheme-aware tab icons, linked with `media="(prefers-color-scheme: ...)"` and `?v=2`. PNG only in the app `<head>`; no SVG or ICO link. Built by `tools/5-tab-icons.py` (call `build(ink, name)`). |
| `favicon-16.png`, `favicon-32.png`, `favicon-48.png`, `favicon.ico` (16/32/48), `favicon.svg` | transparent | Tab icons. The die only (no bubbles), accent ink `#8b6cf0` (at least 3:1 on light and dark tab bars). Built by `tools/5-tab-icons.py`. |
| `apple-touch-icon.png` (180), `icon-192.png`, `icon-512.png` | solid `#14121a`, opaque | Home screen and install icons. 180 and 192 are the die without bubbles; 512 is the full drawing with numbers. Built by `tools/4-icons.py`. |

Safari note: a Safari 26 report ([version-aotearoa PR 52](https://github.com/version-aotearoa/Community-Radio-Website-CMS/pull/52))
measured a roughly 2 px white frame around an opaque full-bleed tab icon and
fixed it with transparent PNG tab icons. Apple's own docs do not describe this.
Keep `apple-touch-icon` opaque: iOS shows a transparent one on black.

The manifest has no `maskable` icons, so none exist.

To rebuild, run the four scripts in order from a scratch directory.

## Dev-site icons (T-166)

The dev site and preview builds use an amber copy of the icons, so they're
easy to tell apart from the live site in Safari tabs and on the Home Screen.

- `public-dev/` mirrors the icon paths in `public/`. Home-screen icons
  (`apple-touch-icon`, `icon-192`, `icon-512`) swap the `#14121a` background
  for amber `#b45309`. Tab icons stay transparent and swap the ink: light
  `#b45309`, dark `#f59e0b`, neutral `#d97706`.
- `tools/6-dev-icons.py` makes `public-dev/` from the published files in
  `public/`. Run it from `dnd-codex/` after any change to the live icons.
- `scripts/apply-dev-icons.mjs` runs last in `npm run build`. It copies
  `public-dev/` over `dist/` when `CF_PAGES_BRANCH` is set and isn't `main`.
  Local builds and the `main` build keep the live icons. Set `ICON_SET=dev` or
  `ICON_SET=live` to force one.
