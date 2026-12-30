// T-323: a missing file under /assets/ must answer 404, never the app page with 200.
// Cloudflare Pages does that only when it finds a 404.html at or above the path. It has to
// sit inside assets/: a top-level one would also turn off the index.html fallback for
// every other address.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const inPublic = (path) => existsSync(fileURLToPath(new URL(`../public/${path}`, import.meta.url)))

test('missing files under /assets/ get a real 404', () => {
  assert.ok(inPublic('assets/404.html'), 'public/assets/404.html is missing')
})

test('the rest of the site keeps the app-page fallback', () => {
  assert.ok(!inPublic('404.html'), 'a top-level 404.html turns off the fallback everywhere')
})
