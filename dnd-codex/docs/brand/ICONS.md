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

Published files. Every icon is fully opaque with a solid `#14121a` background
filling the whole canvas (no transparency, no rounded corners), because Safari
shows a white outline around transparent or semi-transparent edges and ignores
`prefers-color-scheme` inside favicons. The drawing (without bubbles at small sizes) fills the height with a 7
percent margin, and the strokes are thickened by 12 units (of 1024) at small
sizes so the die stays readable at 16 px.

| File | Source | Notes |
| --- | --- | --- |
| `dnd-codex/public/favicon.svg`, `site/public/favicon.svg` | small | Solid background rect over the whole viewBox, light ink. |
| `.../favicon.ico` | small | 16, 32, and 48 px frames, opaque. |
| `.../apple-touch-icon.png` | small | 180x180. |
| `.../icon-192.png` | small | 192x192. |
| `.../icon-512.png` | master | 512x512, with numbers. |

`tools/4-icons.py` builds option B by default: the bubbles are cropped off the
favicon, `apple-touch-icon.png`, and `icon-192.png` so the die fills the square
and stays readable at 16 px. The owner chose this. `icon-512.png`,
`logo-master.svg`, and `logo-small.svg` keep the bubbles. For the full drawing
at small sizes, call `build('A')`.

The manifest has no `maskable` icons, so none exist.

To rebuild, run the four scripts in order from a scratch directory.
