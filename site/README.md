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
- Keep the Wizards of the Coast notice only in the footer, never in a page body.
- The footer on every page says "This app was built and is maintained with the assistance of AI." and links "assistance of AI" to `/ai/`. Keep that line, and keep the page-level details on `/ai/`.
- Don't mention ideas or plans that aren't committed, such as a possible AI feature, on any page. State present facts.
- Say "openly licensed and credited" for art. Never say "copyright free".

## Layout

`Layout.astro` shows a left side navigation at 900 px wide and up, and a compact top bar (brand, links, **Open the app**) on phones. The top bar wraps to two rows at 390 px, so the site has no menu button. Body text stays at about 75 characters per line; wide screens use the extra width for two-column panels (`.panels` and `.panel`).

## Deploy

The site deploys as a Cloudflare Worker with static assets. `wrangler.jsonc` holds the settings. Build command: `npm run build`. Deploy command: `npx wrangler deploy`. Root directory: `site/`.
