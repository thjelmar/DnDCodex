// Renders the text-only social card (public/og-card.png, 1200x630) with Playwright's Chromium.
// Run from site/: npm run og (needs @playwright/test installed, for example from ../dnd-codex).
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
const require = createRequire(join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', 'dnd-codex', 'package.json'))
const { chromium } = require('@playwright/test')

const html = `<body style="margin:0;width:1200px;height:630px;background:#14121a;color:#ece9f1;display:flex;flex-direction:column;justify-content:center;padding:0 90px;box-sizing:border-box;font-family:Georgia,serif">
<div style="font-size:92px;font-weight:700">Squonk's Table<sup style="font-size:36px">™</sup></div>
<div style="font-size:40px;color:#a49fb5;margin-top:24px;font-family:system-ui,sans-serif">Notes, maps, and tools for your tabletop game.</div>
<div style="height:6px;width:160px;background:#a78bfa;margin-top:40px"></div></body>`
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
await page.setContent(html)
await page.screenshot({ path: fileURLToPath(new URL('../public/og-card.png', import.meta.url)) })
await browser.close()
