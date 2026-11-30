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

Published files:

| File | Source | Notes |
| --- | --- | --- |
| `dnd-codex/public/favicon.svg`, `site/public/favicon.svg` | small | Transparent. Dark ink in light mode, light ink in dark mode (`prefers-color-scheme`). |
| `.../favicon.ico` | small | 16, 32, and 48 px. Light ink on `#14121a`. |
| `.../apple-touch-icon.png` | small | 180x180. Solid `#14121a` background, drawing in the center 80 percent. |
| `.../icon-192.png` | small | 192x192, same treatment. |
| `.../icon-512.png` | master | 512x512, same treatment, with numbers. |

The manifest has no `maskable` icons, so none exist. The icons keep the drawing
inside the center 80 percent anyway, so a later maskable entry can reuse them.

To rebuild, run the four scripts in order from a scratch directory.
