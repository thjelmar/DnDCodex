// Post-build step: puts the SHA-256 of the inline theme-boot script into dist/_headers.
// Runs after `vite build` (see the "build" script in package.json).
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const html = readFileSync('dist/index.html', 'utf8')
const inline = [...html.matchAll(/<script(?![^>]*\ssrc=)([^>]*)>([\s\S]*?)<\/script>/g)].filter((m) => !/type="module"/.test(m[1]))
if (inline.length !== 1) throw new Error(`Expected 1 inline script in dist/index.html, found ${inline.length}`)
const hash = 'sha256-' + createHash('sha256').update(inline[0][2]).digest('base64')
const headers = readFileSync('dist/_headers', 'utf8')
if (!headers.includes('__THEME_BOOT_HASH__')) throw new Error('dist/_headers has no __THEME_BOOT_HASH__ placeholder')
writeFileSync('dist/_headers', headers.replaceAll('__THEME_BOOT_HASH__', hash))
console.log(`dist/_headers: theme-boot script hash ${hash}`)
