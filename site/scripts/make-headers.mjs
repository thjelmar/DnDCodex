// Post-build step: fills __SCRIPT_HASHES__ in dist/_headers with the SHA-256 of every inline
// script (not JSON-LD data blocks) found in dist/**/*.html. Fails if the placeholder is missing.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]))
const hashes = new Set()
for (const f of walk('dist').filter((f) => f.endsWith('.html'))) {
  for (const m of readFileSync(f, 'utf8').matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/\ssrc=/.test(m[1])) throw new Error(`${f}: external script found; add its origin to the policy`)
    if (/type="application\/ld\+json"/.test(m[1])) continue
    hashes.add(`'sha256-${createHash('sha256').update(m[2]).digest('base64')}'`)
  }
}
const headers = readFileSync('dist/_headers', 'utf8')
if (!headers.includes('__SCRIPT_HASHES__')) throw new Error('dist/_headers has no __SCRIPT_HASHES__ placeholder')
writeFileSync('dist/_headers', headers.replace('__SCRIPT_HASHES__', hashes.size ? [...hashes].join(' ') : "'none'"))
console.log(`dist/_headers: ${hashes.size} inline script hash(es)`)
