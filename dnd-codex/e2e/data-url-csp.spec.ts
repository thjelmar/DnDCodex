import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

// Security audit 2, I-A (T-162): entity image "Adjust" and the battle map upload
// turned a data URL into a Blob with `fetch`, which an enforced CSP blocks
// (`connect-src` has no `data:`). These tests run both features with the app's
// `connect-src` ENFORCED and expect no CSP violation. The rest of the policy stays
// out: the Vite dev server needs inline scripts that the built app doesn't.
// Local campaigns only: the demo blocks image writes.

const CONNECT_SRC = /connect-src [^;]+/.exec(readFileSync(new URL('../public/_headers', import.meta.url), 'utf8'))![0]

/** A 64x64 PNG: left half red, right half blue. */
function png(): Buffer {
  const w = 64
  const h = 64
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) raw[y * (w * 3 + 1) + 1 + x * 3 + (x < w / 2 ? 0 : 2)] = 255
  }
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    return c >>> 0
  })
  const crc = (b: Buffer) => {
    let c = 0xffffffff
    for (const x of b) c = table[(c ^ x) & 0xff] ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const td = Buffer.concat([Buffer.from(type), data])
    const c = Buffer.alloc(4)
    c.writeUInt32BE(crc(td))
    return Buffer.concat([len, td, c])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/** Serves the app page with `connect-src` enforced, and records every CSP violation. */
async function enforceConnectSrc(page: Page): Promise<string[]> {
  const violations: string[] = []
  page.on('console', (m) => {
    if (/Content Security Policy/i.test(m.text())) violations.push(m.text())
  })
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      console.error(`Content Security Policy violation: ${e.violatedDirective} ${e.blockedURI}`)
    })
  })
  await page.route(
    (url) => url.pathname === '/' || url.pathname === '/index.html',
    async (route) => {
      if (route.request().resourceType() !== 'document') return route.fallback()
      const res = await route.fetch()
      await route.fulfill({ response: res, headers: { ...res.headers(), 'content-security-policy': CONNECT_SRC } })
    },
  )
  return violations
}

async function newCampaign(page: Page): Promise<string> {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Start a campaign' }).click()
  await page.getByPlaceholder('Curse of the Shattered Crown').fill(`CSP ${Date.now()}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page).toHaveURL(/#\/campaign\/[^/]+/)
  return new URL(page.url()).hash.split('/')[2]
}

test('the injected policy is enforced: fetch on a data URL is blocked', async ({ page }) => {
  const violations = await enforceConnectSrc(page)
  await page.goto('/#/')
  const blocked = await page.evaluate(async () => {
    try {
      await fetch('data:text/plain,hi')
      return false
    } catch {
      return true
    }
  })
  expect(blocked).toBe(true)
  await expect.poll(() => violations.length).toBeGreaterThan(0)
})

test('entity image: upload a Location cover, then Adjust re-crops the stored image', async ({ page }) => {
  const violations = await enforceConnectSrc(page)
  const cid = await newCampaign(page)
  await page.goto(`/#/campaign/${cid}/locations`)
  await page.getByRole('button', { name: /New Location/ }).first().click()
  await page.locator('.entity-image-empty').first().waitFor()
  await page.locator('.entity-image input[type=file]').first().setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: png() })
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.locator('img.entity-image-img')).toBeVisible()

  // Adjust converts the stored data URL back into a File for the crop dialog.
  await page.getByRole('button', { name: 'Adjust', exact: true }).first().click()
  await expect(page.getByTestId('crop-frame')).toBeVisible()
  await expect(page.locator('.crop-img')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByTestId('crop-frame')).toHaveCount(0)
  await expect(page.locator('img.entity-image-img')).toBeVisible()
  expect(violations).toEqual([])
})

test('battle map: upload stores the map and sends the same bytes to Storage', async ({ page }) => {
  const violations = await enforceConnectSrc(page)
  // Storage upload (the sharing copy) succeeds; every other Supabase call is refused.
  let uploaded: Buffer | null = null
  await page.route(/\.supabase\.co\//, async (route) => {
    const req = route.request()
    if (req.method() === 'POST' && /\/storage\/v1\/object\/battlemaps\//.test(req.url())) {
      uploaded = req.postDataBuffer()
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ Key: 'battlemaps/x', Id: 'x' }) })
    }
    return route.abort()
  })

  const cid = await newCampaign(page)
  await page.goto(`/#/run/${cid}`)
  await page.getByRole('button', { name: 'New battle map' }).click()
  await expect(page.locator('.run-mapname')).toHaveText('Battle Map 1')
  await page.locator('input[type=file][accept="image/*"]').first().setInputFiles({ name: 'map.png', mimeType: 'image/png', buffer: png() })
  await expect(page.locator('svg image[href^="data:"]').first()).toBeAttached()

  // The upload body holds exactly the bytes of the stored data URL.
  await expect.poll(() => uploaded !== null).toBe(true)
  const stored = await page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const open = indexedDB.open('dnd-codex')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const all = open.result.transaction('images').objectStore('images').getAll()
          all.onsuccess = () => resolve((all.result as { dataUrl: string }[]).at(-1)!.dataUrl)
        }
      }),
  )
  const bytes = Buffer.from(stored.split(',')[1], 'base64')
  expect(bytes.length).toBeGreaterThan(0)
  expect(uploaded!.includes(bytes)).toBe(true)

  // Loading: the map is still there after a reload (past the scene's 400 ms save debounce).
  await page.waitForTimeout(1000)
  await page.reload()
  await expect(page.locator('svg image[href^="data:"]').first()).toBeAttached()
  expect(violations).toEqual([])
})
