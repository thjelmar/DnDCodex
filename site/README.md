# Squonk's Table public site

The crawlable site for `squonkstable.com`. It's a static [Astro](https://astro.build) site, separate from the app in `../dnd-codex/` (which lives on `app.squonkstable.com`).

```bash
npm install
npm run dev      # local dev server
npm run build    # builds dist/ and runs the SEO check
npm run check    # SEO check only (needs dist/)
npm run og       # re-render public/og-card.png (needs ../dnd-codex/node_modules)
```

Every page uses `src/layouts/Layout.astro`, which sets the title, description, canonical URL (bare domain), Open Graph tags, and JSON-LD. `scripts/check-seo.mjs` fails the build if a page has no single h1, a duplicate or missing title, no description, or a wrong canonical, or if `robots.txt` or the sitemap is missing.

Naming rules for all public copy:

- Write the full name "Squonk's Table". Use the TM symbol only, never the registered mark.
- Say "Game Master" or "GM". Don't write "Dungeon Master" or "DM"; Wizards of the Coast likely holds a trademark on it.
- Write "Dungeons & Dragons" and "D&D" only in the not-affiliated footer notice, or descriptively, for example "for D&D and other tabletop games". Don't use Wizards of the Coast logos or product names as branding.
- Keep the Wizards of the Coast not-affiliated notice in the footer.
- Say "free", but never "always free" or "forever free" (a paid tier may come later).
- Don't describe the product as IT consulting.
