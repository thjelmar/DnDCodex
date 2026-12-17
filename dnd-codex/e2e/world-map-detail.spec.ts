import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// World map detail maps (T-94): a pin opens a more detailed map with a zoom, and a
// Close button returns. Editor tests run on the demo (the Caldemar pin opens a town map);
// the player test serves a shared map through mocked Supabase responses.

const CID = 'demo-campaign-0001'
const MAP_PATH = `/#/campaign/${CID}/worldmap`
const DETAIL = 'demo-worldmap-caldemar'
const SETTLE = 1500

async function openDemoMap(page: Page, path = MAP_PATH) {
  await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
  await page.goto(path)
  await expect(page.locator('.wm-stage')).toBeVisible()
}

const crumbs = (page: Page) => page.locator('.wm-crumbs')
const detailPin = (page: Page) => page.locator('.wm-layer .worldmap-pin.has-detail').first()
const topPins = (page: Page) => page.locator('.wm-layer:not(.is-covered) .worldmap-pin')

/** The page position of the first pin in the larger map, to prove pan and zoom return. */
const firstPinPos = (page: Page) =>
  page.locator('.wm-layer').first().locator('.worldmap-pin').first().evaluate((el) => {
    // Relative to the stage, so a page scroll between reads does not matter.
    const r = el.getBoundingClientRect()
    const s = document.querySelector('.wm-stage')!.getBoundingClientRect()
    return [Math.round(r.x - s.x), Math.round(r.y - s.y)]
  })

/** Record the keyframe properties of every animation the app starts. Call before the click. */
const recordAnimations = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __animProps: string[] }
    w.__animProps = []
    const orig = Element.prototype.animate
    Element.prototype.animate = function (this: Element, kf: Keyframe[] | PropertyIndexedKeyframes | null, o?: number | KeyframeAnimationOptions) {
      const keys = Array.isArray(kf) ? kf.flatMap((k) => Object.keys(k)) : Object.keys(kf ?? {})
      w.__animProps.push(...keys)
      return orig.call(this, kf, o)
    }
  })
const animProps = (page: Page) => page.evaluate(() => (window as unknown as { __animProps: string[] }).__animProps)

const demoMaps = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Array<{ id: string; pins: Array<{ detailMapId?: string }> }>>((res, rej) => {
        const r = indexedDB.open('dnd-codex-demo')
        r.onerror = () => rej(r.error)
        r.onsuccess = () => {
          const q = r.result.transaction('worldMaps').objectStore('worldMaps').getAll()
          q.onsuccess = () => res(q.result)
        }
      }),
  )

test.describe('world map detail maps: editor', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  test('double-click opens the detail map, Close restores the larger map pan and zoom', async ({ page, supabaseRequests }) => {
    await openDemoMap(page)
    await expect(detailPin(page)).toBeVisible()
    await expect(crumbs(page)).toHaveCount(0)

    // Zoom the larger map first, so a restored view is not just the default fit.
    await page.locator('.wm-layer').first().locator('.worldmap-canvas').hover()
    await page.mouse.wheel(0, -300)
    await page.waitForTimeout(150)
    const before = await firstPinPos(page)

    await detailPin(page).dblclick()
    await expect(page).toHaveURL(new RegExp(`worldmap\\?map=${DETAIL}$`))
    await expect(crumbs(page).locator('.wm-crumb-current')).toHaveText('Caldemar')
    await expect(page.getByRole('button', { name: /^Back to / })).toBeVisible()
    await expect(topPins(page)).toHaveCount(3, { timeout: SETTLE * 2 })

    await page.getByRole('button', { name: /^Back to / }).click()
    await expect(page).toHaveURL(new RegExp(`worldmap$`))
    await expect(page.locator('.wm-layer')).toHaveCount(1, { timeout: SETTLE * 2 })
    expect(await firstPinPos(page)).toEqual(before)
    expect(supabaseRequests).toEqual([])
  })

  test('a single click selects the pin; Open detailed map on its pop-up zooms in; Escape and browser back close', async ({ page }) => {
    await openDemoMap(page)
    await detailPin(page).click()
    await expect(page).toHaveURL(new RegExp(`worldmap$`))
    await expect(page.locator('.worldmap-inspector')).toContainText('Detail map')

    await page.locator('.worldmap-pin-popup').getByRole('button', { name: 'Open detailed map' }).click()
    await expect(page).toHaveURL(new RegExp(`map=${DETAIL}`))
    await expect(topPins(page)).toHaveCount(3, { timeout: SETTLE * 2 })

    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(new RegExp(`worldmap$`))
    await expect(page.locator('.wm-layer')).toHaveCount(1, { timeout: SETTLE * 2 })

    await detailPin(page).dblclick()
    await expect(topPins(page)).toHaveCount(3, { timeout: SETTLE * 2 })
    await page.goBack()
    await expect(page).toHaveURL(new RegExp(`worldmap$`))
    await expect(page.locator('.wm-layer')).toHaveCount(1, { timeout: SETTLE * 2 })
  })

  test('a direct load of ?map= opens the detail map, and Close returns to the larger map', async ({ page }) => {
    await openDemoMap(page, `${MAP_PATH}?map=${DETAIL}`)
    await expect(crumbs(page).locator('.wm-crumb-current')).toHaveText('Caldemar')
    await expect(topPins(page)).toHaveCount(3)
    await crumbs(page).getByRole('button', { name: /^Back to / }).click()
    await expect(page).toHaveURL(new RegExp(`worldmap$`))
    await expect(page.locator('.wm-layer')).toHaveCount(1, { timeout: SETTLE * 2 })
  })

  test('a pin inside a detail map links to a location and opens its sheet', async ({ page }) => {
    await openDemoMap(page, `${MAP_PATH}?map=${DETAIL}`)
    await topPins(page).filter({ hasText: 'Market square' }).click()
    await expect(page.locator('.worldmap-inspector input.input').first()).toHaveValue('Market square')
    await page.locator('.worldmap-inspector').getByRole('button', { name: /^Open / }).click()
    await expect(page).toHaveURL(/\/locations\?sel=/)
  })

  test('deleting the pin asks first, then deletes its detail map', async ({ page }) => {
    await openDemoMap(page)
    expect((await demoMaps(page)).map((m) => m.id)).toContain(DETAIL)
    await detailPin(page).click()
    await page.locator('.worldmap-inspector').getByRole('button', { name: /Delete/ }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('detail map')
    await dialog.getByRole('button', { name: 'Delete both' }).click()
    await expect.poll(async () => (await demoMaps(page)).map((m) => m.id)).not.toContain(DETAIL)
    await expect(page.locator('.worldmap-pin.has-detail')).toHaveCount(0)
  })

  test('cancelling the delete keeps the pin and its detail map', async ({ page }) => {
    await openDemoMap(page)
    await detailPin(page).click()
    await page.locator('.worldmap-inspector').getByRole('button', { name: /Delete/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: /Cancel/ }).click()
    expect((await demoMaps(page)).map((m) => m.id)).toContain(DETAIL)
    await expect(detailPin(page)).toBeVisible()
  })
})

test.describe('world map detail maps: motion', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  test('the open transition scales the layers', async ({ page }) => {
    await openDemoMap(page)
    await recordAnimations(page)
    await detailPin(page).dblclick()
    await expect(topPins(page)).toHaveCount(3, { timeout: SETTLE * 2 })
    const props = await animProps(page)
    expect(props).toContain('transform')
    expect(props).toContain('opacity')
  })

  test('with reduced motion the open transition only cross-fades', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openDemoMap(page)
    await recordAnimations(page)
    await detailPin(page).dblclick()
    await expect(topPins(page)).toHaveCount(3, { timeout: SETTLE * 2 })
    const props = await animProps(page)
    expect(props).toContain('opacity')
    expect(props).not.toContain('transform')
    await expect(topPins(page)).toHaveCount(3, { timeout: SETTLE * 2 })
  })
})

test.describe('world map detail maps: phone', () => {
  test.use({ viewport: { width: 390, height: 800 }, hasTouch: true })

  test('the Close button is at least 44px, the bar sits above the map, and it closes the detail map', async ({ page }) => {
    await openDemoMap(page, `${MAP_PATH}?map=${DETAIL}`)
    const close = page.getByRole('button', { name: /^Back to / })
    await expect(close).toBeVisible()
    const box = await close.boundingBox()
    expect(box!.height).toBeGreaterThanOrEqual(44)
    expect(box!.width).toBeGreaterThanOrEqual(44)
    const bar = (await crumbs(page).boundingBox())!
    const stage = (await page.locator('.wm-stage').boundingBox())!
    expect(bar.y + bar.height).toBeLessThanOrEqual(stage.y + 0.5)
    await close.tap()
    await expect(page).toHaveURL(new RegExp(`worldmap$`))
  })
})

// Close bar (T-242): the bar sits in its own row above the map, solid and compact.
test.describe('world map: Close bar above the map', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  test('the bar sits above the stage without overlapping it, is solid, and the Close button is 32px', async ({ page }) => {
    await openDemoMap(page, `${MAP_PATH}?map=${DETAIL}`)
    await expect(crumbs(page)).toBeVisible()
    const bar = (await crumbs(page).boundingBox())!
    const stage = (await page.locator('.wm-stage').boundingBox())!
    expect(bar.y + bar.height).toBeLessThanOrEqual(stage.y + 0.5)
    const style = await crumbs(page).evaluate((el) => {
      const c = getComputedStyle(el)
      return { position: c.position, bg: c.backgroundColor }
    })
    expect(style.position).not.toBe('absolute')
    // A solid colour has no alpha channel (rgb(...), not rgba(...) or a transparent mix).
    expect(style.bg).toMatch(/^rgb\(/)
    const close = (await page.getByRole('button', { name: /^Back to / }).boundingBox())!
    expect(close.height).toBeGreaterThanOrEqual(30)
    expect(close.height).toBeLessThanOrEqual(34)
  })

  test('the page does not scroll with the bar open, and Close still closes', async ({ page }) => {
    await openDemoMap(page, `${MAP_PATH}?map=${DETAIL}`)
    const stage = (await page.locator('.wm-stage').boundingBox())!
    expect(stage.y + stage.height).toBeLessThanOrEqual(900)
    await page.getByRole('button', { name: /^Back to / }).click()
    await expect(page).toHaveURL(/worldmap$/)
    await expect(crumbs(page)).toHaveCount(0)
  })
})

// Pan and pin toggle (T-241): left-drag pans; pins are only added while "Add pins" is on.
test.describe('world map: pan and the Add pins toggle', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  const topCanvas = (page: Page) => page.locator('.wm-layer:not(.is-covered) .worldmap-canvas')
  const addToggle = (page: Page) => page.getByRole('button', { name: 'Add pins' })
  const pinCount = (page: Page) => page.locator('.wm-layer .worldmap-pin').count()

  test('left-drag pans the map and adds no pin; the toggle starts off', async ({ page }) => {
    await openDemoMap(page)
    await expect(addToggle(page)).toHaveAttribute('aria-pressed', 'false')
    const before = await firstPinPos(page)
    const n = await pinCount(page)
    const box = await topCanvasBox(page)
    await page.mouse.move(box.x + 40, box.y + 40)
    await page.mouse.down()
    await page.mouse.move(box.x + 140, box.y + 90, { steps: 5 })
    await page.mouse.up()
    const after = await firstPinPos(page)
    expect(after[0] - before[0]).toBe(100)
    expect(after[1] - before[1]).toBe(50)
    expect(await pinCount(page)).toBe(n)
  })

  test('with the toggle off, clicking an empty spot adds nothing', async ({ page }) => {
    await openDemoMap(page)
    const n = await pinCount(page)
    const box = await topCanvasBox(page)
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 + 150)
    expect(await pinCount(page)).toBe(n)
  })

  test('with the toggle on, clicking the map adds a pin; turning it off stops that', async ({ page }) => {
    await openDemoMap(page)
    const n = await pinCount(page)
    await addToggle(page).click()
    await expect(addToggle(page)).toHaveAttribute('aria-pressed', 'true')
    const box = await topCanvasBox(page)
    const spot = { x: box.x + box.width / 2, y: box.y + box.height / 2 + 150 }
    await page.mouse.click(spot.x, spot.y)
    expect(await pinCount(page)).toBe(n + 1)
    await addToggle(page).click()
    await page.mouse.click(spot.x + 80, spot.y)
    expect(await pinCount(page)).toBe(n + 1)
  })

  test('a pin with a detail map shows Open detailed map on its pop-up; the inspector has no such button', async ({ page }) => {
    await openDemoMap(page)
    await expect(page.locator('.worldmap-pin-popup')).toHaveCount(0)
    await detailPin(page).click()
    await expect(page.locator('.worldmap-pin-popup').getByRole('button', { name: 'Open detailed map' })).toBeVisible()
    await expect(page.locator('.worldmap-inspector').getByRole('button', { name: 'Open', exact: true })).toHaveCount(0)
    await expect(page.locator('.worldmap-inspector').getByRole('button', { name: 'Open detailed map' })).toHaveCount(0)
  })

  test('a pin without a detail map has no pop-up', async ({ page }) => {
    await openDemoMap(page)
    await page.locator('.wm-layer .worldmap-pin:not(.has-detail)').first().click()
    await expect(page.locator('.worldmap-pin-popup')).toHaveCount(0)
  })
})

test.describe('world map: touch', () => {
  test.use({ viewport: { width: 820, height: 1000 }, hasTouch: true })

  test('tapping a pin opens its pop-up', async ({ page }) => {
    await openDemoMap(page)
    await detailPin(page).tap()
    await expect(page.locator('.worldmap-pin-popup').getByRole('button', { name: 'Open detailed map' })).toBeVisible()
  })
})

// --- Editor on a real (non-demo) campaign: the demo blocks image uploads ---------

const DM_CID = 'dm-camp-1'
const TS = '2026-01-01T00:00:00Z'

async function putRows(page: Page, rows: Array<[string, object]>) {
  await page.goto('/')
  await page.waitForFunction(async () => (await indexedDB.databases()).some((d) => d.name === 'dnd-codex'))
  await page.evaluate(async (all) => {
    await new Promise<void>((res, rej) => {
      const r = indexedDB.open('dnd-codex')
      r.onerror = () => rej(r.error)
      r.onsuccess = () => {
        const stores = [...new Set(all.map(([s]) => s))]
        const tx = r.result.transaction(stores, 'readwrite')
        for (const [store, row] of all) tx.objectStore(store).put(row)
        tx.oncomplete = () => res()
        tx.onerror = () => rej(tx.error)
      }
    })
  }, rows)
}

test.describe('world map detail maps: editor on a real campaign', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  test('a pin gets a detail map by upload, opens it, and Remove detail map deletes it', async ({ page }) => {
    await putRows(page, [
      ['campaigns', { id: DM_CID, name: 'Real camp', color: '#8b5cf6', relatedCampaignIds: [], archived: false, coverImageId: null, role: 'dm', externalLinks: [], linkedCampaignId: null, createdAt: TS, updatedAt: TS }],
      ['images', { id: 'img-root', campaignId: DM_CID, name: 'root.png', mime: 'image/png', dataUrl: PNG, width: 800, height: 500, bytes: 100, createdAt: TS, updatedAt: TS }],
      ['worldMaps', { id: 'map-root', campaignId: DM_CID, name: 'Realm of Test', imageId: 'img-root', width: 800, height: 500, pins: [{ id: 'pin-a', x: 0.5, y: 0.5, label: 'Harbor', color: '#e2504a', ref: null }], createdAt: TS, updatedAt: TS }],
    ])
    await page.goto(`/#/campaign/${DM_CID}/worldmap`)
    await page.locator('.wm-layer .worldmap-pin', { hasText: 'Harbor' }).click()
    const inspector = page.locator('.worldmap-inspector')
    await inspector.locator('input[type=file]').first().setInputFiles({
      name: 'harbor.png',
      mimeType: 'image/png',
      buffer: Buffer.from(PNG.split(',')[1], 'base64'),
    })
    await expect(inspector.getByLabel('Detail map name')).toHaveValue('Harbor')
    await expect(page.locator('.worldmap-pin.has-detail')).toHaveCount(1)

    await page.locator('.worldmap-pin-popup').getByRole('button', { name: 'Open detailed map' }).click()
    await expect(page).toHaveURL(/map=/)
    await expect(crumbs(page).locator('.wm-crumb-current')).toHaveText('Harbor')
    // Inside a detail map, a pin gets no "Add detail map" (one level in the UI).
    const box = await topCanvasBox(page)
    await page.mouse.click(box.x + 60, box.y + 120)
    await expect(inspector.getByRole('button', { name: 'Add detail map' })).toHaveCount(0)

    await page.keyboard.press('Escape')
    await expect(page.locator('.wm-layer')).toHaveCount(1, { timeout: SETTLE * 2 })
    await page.locator('.wm-layer .worldmap-pin', { hasText: 'Harbor' }).click()
    await inspector.getByRole('button', { name: 'Remove detail map' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click()
    await expect(page.locator('.worldmap-pin.has-detail')).toHaveCount(0)
    const left = await page.evaluate(
      () =>
        new Promise<number>((res) => {
          const r = indexedDB.open('dnd-codex')
          r.onsuccess = () => {
            const q = r.result.transaction('worldMaps').objectStore('worldMaps').count()
            q.onsuccess = () => res(q.result)
          }
        }),
    )
    expect(left).toBe(1)
  })
})

const topCanvasBox = async (page: Page) => (await page.locator('.wm-layer:not(.is-covered) .worldmap-canvas').boundingBox())!

// --- Player view -----------------------------------------------------------

const LINKED = '8f1c0b7e-0000-4000-8000-00000000a001'
const PLAYER_CID = 'player-camp-1'
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

async function mockSharedMap(page: Page, withDetail = true) {
  await page.route('**/rest/v1/shared_world_maps*', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        name: 'Realm of Test',
        image_id: 'root-img',
        width: 800,
        height: 500,
        pins: [
          { id: 'p1', x: 0.4, y: 0.4, label: 'Townsend', color: '#e2504a', ref: null, ...(withDetail ? { detailMapId: 'detail-1' } : {}) },
          { id: 'p2', x: 0.7, y: 0.6, label: 'Plain pin', color: '#378add', ref: null },
        ],
        detail_maps: withDetail
          ? [{ id: 'detail-1', parentMapId: 'dm-root', name: 'Townsend', imageId: 'detail-img', width: 600, height: 400, pins: [{ id: 'd1', x: 0.5, y: 0.5, label: 'Inn', color: '#1d9e75', ref: null }] }]
          : [],
      }),
    }),
  )
  await page.route('**/rest/v1/shared_images*', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify([
        { id: 'root-img', data_url: PNG, caption: null, width: 800, height: 500, kind: 'worldmap', session_id: null, session_title: null, session_date: null, created_at: '2026-01-01T00:00:00Z' },
        { id: 'detail-img', data_url: PNG, caption: null, width: 600, height: 400, kind: 'worldmap', session_id: null, session_title: null, session_date: null, created_at: '2026-01-01T00:00:00Z' },
      ]),
    }),
  )
}

async function seedPlayerCampaign(page: Page) {
  await page.goto('/')
  await page.waitForFunction(async () => (await indexedDB.databases()).some((d) => d.name === 'dnd-codex'))
  await page.evaluate(
    async ([id, linked]) => {
      await new Promise<void>((res, rej) => {
        const r = indexedDB.open('dnd-codex')
        r.onerror = () => rej(r.error)
        r.onsuccess = () => {
          const tx = r.result.transaction('campaigns', 'readwrite')
          tx.objectStore('campaigns').put({
            id, name: 'Player copy', role: 'player', linkedCampaignId: linked,
            createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
          })
          tx.oncomplete = () => res()
          tx.onerror = () => rej(tx.error)
        }
      })
    },
    [PLAYER_CID, LINKED],
  )
}

test.describe('world map detail maps: player view', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  test('tapping a pin with a detail map opens it; Close returns; a plain pin does nothing', async ({ page }) => {
    await seedPlayerCampaign(page)
    await mockSharedMap(page)
    await page.goto(`/#/player/${PLAYER_CID}/worldmap`)
    const pins = page.locator('.wm-layer .worldmap-pin')
    await expect(pins).toHaveCount(2)

    await pins.filter({ hasText: 'Plain pin' }).click()
    await expect(page).toHaveURL(/worldmap$/)
    await expect(crumbs(page)).toHaveCount(0)

    await pins.filter({ hasText: 'Townsend' }).click()
    await expect(page).toHaveURL(/worldmap\?map=detail-1$/)
    await expect(crumbs(page).locator('.wm-crumb-current')).toHaveText('Townsend')
    await expect(topPins(page)).toHaveCount(1, { timeout: SETTLE * 2 })
    await expect(topPins(page)).toContainText('Inn')

    await page.getByRole('button', { name: /^Back to / }).click()
    await expect(page).toHaveURL(/worldmap$/)
    await expect(page.locator('.wm-layer')).toHaveCount(1, { timeout: SETTLE * 2 })
  })

  test('a shared map from before detail maps (no detail_maps column) still works', async ({ page }) => {
    await seedPlayerCampaign(page)
    await mockSharedMap(page, false)
    await page.goto(`/#/player/${PLAYER_CID}/worldmap`)
    await expect(page.locator('.wm-layer .worldmap-pin')).toHaveCount(2)
    await expect(page.locator('.worldmap-pin.has-detail')).toHaveCount(0)
  })
})

// Pin label readability (T-101): the label sits on a light chip with dark text, so it reads on any map image.
/** Contrast of the first pin's label text against its chip, plus the chip's alpha. */
const chipContrast = (page: Page) =>
  page.locator('.worldmap-pin').first().evaluate((el) => {
    const parse = (c: string) => {
      const m = c.match(/[\d.]+/g)!.map(Number)
      return { r: m[0], g: m[1], b: m[2], a: m[3] ?? 1 }
    }
    const lum = ({ r, g, b }: { r: number; g: number; b: number }) => {
      const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    const bg = parse(getComputedStyle(el).backgroundColor)
    const fg = parse(getComputedStyle(el.querySelector('.worldmap-pin-label')!).color)
    // Worst case: the chip sits on a black map, so blend it over black.
    const over = { r: bg.r * bg.a, g: bg.g * bg.a, b: bg.b * bg.a }
    const [a, b] = [lum(over), lum(fg)]
    return { alpha: bg.a, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) }
  })

test.describe('world map pin labels are readable', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  test('editor: the label chip is opaque enough and meets 4.5:1 contrast', async ({ page }) => {
    await openDemoMap(page)
    const { alpha, ratio } = await chipContrast(page)
    expect(alpha).toBeGreaterThanOrEqual(0.85)
    expect(ratio).toBeGreaterThanOrEqual(4.5)
  })

  test('player view: the label chip is opaque enough and meets 4.5:1 contrast', async ({ page }) => {
    await seedPlayerCampaign(page)
    await mockSharedMap(page)
    await page.goto(`/#/player/${PLAYER_CID}/worldmap`)
    await expect(page.locator('.worldmap-pin')).toHaveCount(2)
    const { alpha, ratio } = await chipContrast(page)
    expect(alpha).toBeGreaterThanOrEqual(0.85)
    expect(ratio).toBeGreaterThanOrEqual(4.5)
  })
})

// Back button (T-243): arrow only, expands on hover or focus to name the map it goes back to.
test.describe('world map: back button', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  const back = (page: Page) => page.getByRole('button', { name: /^Back to / })
  const label = (page: Page) => crumbs(page).locator('.wm-back-label')

  test('rests as an arrow with no Close text and a Back to name', async ({ page }) => {
    await openDemoMap(page, `${MAP_PATH}?map=${DETAIL}`)
    await expect(back(page)).toHaveAccessibleName('Back to The Realm of Caldemar')
    await expect(back(page)).toHaveAttribute('title', 'Back to The Realm of Caldemar')
    expect(await back(page).innerText()).not.toContain('Close')
    const box = (await back(page).boundingBox())!
    expect(box.width).toBeLessThanOrEqual(40)
    expect(box.height).toBeGreaterThanOrEqual(30)
    expect(box.height).toBeLessThanOrEqual(34)
  })

  test('hover shows the parent map name', async ({ page }) => {
    await openDemoMap(page, `${MAP_PATH}?map=${DETAIL}`)
    const rest = (await back(page).boundingBox())!.width
    await back(page).hover()
    await expect.poll(async () => (await back(page).boundingBox())!.width).toBeGreaterThan(rest + 40)
    await expect(label(page)).toBeVisible()
    await expect(label(page)).toHaveText('The Realm of Caldemar')
  })

  test('keyboard focus shows the parent map name, and Enter goes back', async ({ page }) => {
    await openDemoMap(page, `${MAP_PATH}?map=${DETAIL}`)
    const rest = (await back(page).boundingBox())!.width
    await back(page).focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    await expect.poll(async () => (await back(page).boundingBox())!.width).toBeGreaterThan(rest + 40)
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/worldmap$/)
  })

  test('the expand animation lasts 0.185s', async ({ page }) => {
    await openDemoMap(page, `${MAP_PATH}?map=${DETAIL}`)
    expect(await back(page).evaluate((el) => getComputedStyle(el.querySelector('.wm-back-label')!).transitionDuration)).toContain('0.185s')
  })

  test('the width change is instant with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openDemoMap(page, `${MAP_PATH}?map=${DETAIL}`)
    expect(await back(page).evaluate((el) => getComputedStyle(el.querySelector('.wm-back-label')!).transitionDuration)).toMatch(/^0s/)
  })
})

// T-244: the bar shows only the open map's name, not the path.
test.describe('world map: bar shows only the current map name', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  test('two levels deep, the bar has the current name only, and the arrow goes back one level', async ({ page }) => {
    await openDemoMap(page)
    // Add a map under Caldemar, then reload on it.
    await page.evaluate(
      () =>
        new Promise<void>((res, rej) => {
          const r = indexedDB.open('dnd-codex-demo')
          r.onerror = () => rej(r.error)
          r.onsuccess = () => {
            const tx = r.result.transaction('worldMaps', 'readwrite')
            const st = tx.objectStore('worldMaps')
            const g = st.get('demo-worldmap-caldemar')
            g.onsuccess = () => st.put({ ...g.result, id: 'demo-worldmap-deep', name: 'The Docks', parentMapId: 'demo-worldmap-caldemar', pins: [] })
            tx.oncomplete = () => res()
            tx.onerror = () => rej(tx.error)
          }
        }),
    )
    await page.goto(`${MAP_PATH}?map=demo-worldmap-deep`)
    await page.reload()
    await expect(page.locator('.wm-stage')).toBeVisible()
    const current = crumbs(page).locator('.wm-crumb-current')
    await expect(current).toHaveText('The Docks')
    await expect(current).toHaveAttribute('aria-current', 'page')
    await expect(crumbs(page).locator('.wm-breadcrumb')).toHaveCount(0)
    await expect(crumbs(page).getByText('/')).toHaveCount(0)
    await expect(crumbs(page).getByRole('button')).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'Back to Caldemar' })).toBeVisible()
    await page.getByRole('button', { name: 'Back to Caldemar' }).click()
    await expect(current).toHaveText('Caldemar')
    await expect(page.getByRole('button', { name: 'Back to The Realm of Caldemar' })).toBeVisible()
  })
})

test.describe('world map: back button on a touch screen', () => {
  test.use({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true })

  test('the parent name is always visible, the button is 44px tall, and a tap goes back', async ({ page }) => {
    await openDemoMap(page, `${MAP_PATH}?map=${DETAIL}`)
    const b = page.getByRole('button', { name: /^Back to / })
    await expect(b.locator('.wm-back-label')).toBeVisible()
    await expect(b.locator('.wm-back-label')).toHaveText('The Realm of Caldemar')
    expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await b.tap()
    await expect(page).toHaveURL(/worldmap$/)
  })
})
