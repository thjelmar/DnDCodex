// Post-build step (T-166): on the dev site and preview builds, replace the live icons in dist/
// with the amber dev set from public-dev/ (same paths, so index.html and the manifest don't change).
// Cloudflare Pages sets CF_PAGES_BRANCH on every build; `main` (the live site) and local builds,
// where it's unset, keep the live icons. ICON_SET=dev or ICON_SET=live overrides, for testing.
import { cpSync } from 'node:fs'

const branch = process.env.CF_PAGES_BRANCH
const set = process.env.ICON_SET || (branch && branch !== 'main' ? 'dev' : 'live')
if (set === 'dev') {
  cpSync('public-dev', 'dist', { recursive: true })
  console.log(`icons: dev set (branch ${branch ?? 'unset'})`)
} else {
  console.log(`icons: live set (branch ${branch ?? 'unset'})`)
}
