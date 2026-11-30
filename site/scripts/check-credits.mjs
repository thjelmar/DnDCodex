// Fails when the icon-author list on the public Credits page drifts from the app's list.
// Compares site/src/data/tokenIconAuthors.ts with TOKEN_ICON_AUTHORS in the app's tokenIcons.ts.
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const appFile = new URL('../../dnd-codex/src/lib/tokenIcons.ts', import.meta.url)
const siteFile = new URL('../src/data/tokenIconAuthors.ts', import.meta.url)

function authors(src) {
  const block = src.match(/TOKEN_ICON_AUTHORS[^=]*=\s*\[([\s\S]*?)\n\]/)?.[1] ?? ''
  return [...block.matchAll(/name:\s*'([^']*)',\s*url:\s*'([^']*)'/g)].map((m) => `${m[1]} <${m[2]}>`)
}

if (!existsSync(fileURLToPath(appFile))) {
  console.warn(`Credits check skipped: ${appFile.pathname} not found (site built without the app folder).`)
  process.exit(0)
}
const app = authors(readFileSync(appFile, 'utf8'))
const site = authors(readFileSync(siteFile, 'utf8'))
if (app.length === 0 || site.length === 0) {
  console.error('Credits check failed: could not read TOKEN_ICON_AUTHORS from one of the files.')
  process.exit(1)
}
if (JSON.stringify(app) !== JSON.stringify(site)) {
  console.error(
    'Credits check failed: icon authors differ.\n' +
      `  app  (dnd-codex/src/lib/tokenIcons.ts): ${app.join('; ')}\n` +
      `  site (site/src/data/tokenIconAuthors.ts): ${site.join('; ')}`,
  )
  process.exit(1)
}
console.log(`Credits check passed: ${site.length} icon author(s) match the app.`)
