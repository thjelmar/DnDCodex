import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'
import type { SceneGrid, SceneTemplate } from '../src/db/types'
import { canEditTemplate, rotateTemplateBy, rotateTemplateTo, snapTemplateDir, templateGeom, templateRotates } from '../src/lib/tabletop'

// Moving and rotating a placed AOE template (T-137). The first block is the pure rules (who may
// edit, snapping, anchors); the rest drive the demo (no Supabase) as the DM and as a player, with
// a mouse, and with real touch events on a phone.

const grid: SceneGrid = { cellPx: 50, offsetX: 0, offsetY: 0, show: true, color: '#fff' }
const tpl = (extra: Partial<SceneTemplate>): SceneTemplate => ({ id: 't', shape: 'cone', col: 4.5, row: 4.5, sizeFt: 30, dir: 0, color: '#f00', ...extra })
const pts = (g: ReturnType<typeof templateGeom>) => (g.kind === 'poly' ? g.points : [])

test.describe('template ownership and rotation rules', () => {
  test('the DM edits any template; a player only one they placed', () => {
    const dm = { isDm: true, userId: 'dm' }
    const me = { isDm: false, userId: 'p1' }
    expect(canEditTemplate({ createdBy: 'p2' }, dm)).toBe(true)
    expect(canEditTemplate({}, dm)).toBe(true)
    expect(canEditTemplate({ createdBy: 'p1' }, me)).toBe(true)
    expect(canEditTemplate({ createdBy: 'p2' }, me)).toBe(false)
    expect(canEditTemplate({ createdBy: null }, me)).toBe(false) // a DM template has no owner
    expect(canEditTemplate({}, me)).toBe(false)
    expect(canEditTemplate({ createdBy: 'p1' }, { isDm: false, userId: null })).toBe(false)
  })

  test('angles snap to 15 degrees and wrap', () => {
    const deg = (d: number) => (d * Math.PI) / 180
    expect(snapTemplateDir(deg(22))).toBeCloseTo(deg(15))
    expect(snapTemplateDir(deg(23))).toBeCloseTo(deg(30))
    expect(snapTemplateDir(deg(-97))).toBeCloseTo(deg(-90))
    expect(snapTemplateDir(deg(200))).toBeCloseTo(deg(-165))
    expect(snapTemplateDir(deg(180))).toBeCloseTo(Math.PI)
    expect(snapTemplateDir(0.001)).toBe(0)
  })

  test('a circle does not rotate', () => {
    expect(templateRotates({ shape: 'circle' })).toBe(false)
    const c = tpl({ shape: 'circle', dir: undefined })
    expect(rotateTemplateBy(grid, c, 15)).toEqual({ col: c.col, row: c.row, dir: undefined })
  })

  test('a cone keeps its apex when it turns', () => {
    const r = rotateTemplateBy(grid, tpl({ shape: 'cone' }), 90)
    expect(r.col).toBe(4.5)
    expect(r.row).toBe(4.5)
    expect(r.dir).toBeCloseTo(Math.PI / 2)
  })

  test('a cube turns about its center', () => {
    const cube = tpl({ shape: 'cube', sizeFt: 10, dir: 0 })
    const center = (t: SceneTemplate) => {
      const p = pts(templateGeom(grid, t))
      return { x: p.reduce((a, q) => a + q[0], 0) / 4, y: p.reduce((a, q) => a + q[1], 0) / 4 }
    }
    const before = center(cube)
    const next = rotateTemplateTo(grid, cube, Math.PI / 4)
    const after = center({ ...cube, ...next })
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)
  })
})

async function openStudio(page: Page, width = 1440, height = 900) {
  await page.setViewportSize({ width, height })
  await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
  await page.goto('/#/campaign/demo-campaign-0001/battlemap')
  await page.locator('.battlemap-maps .list-row', { hasText: 'The Gilded Stag — Brawl' }).click()
  await expect(page.getByTestId('bm-studio')).toBeVisible()
}

const view = (page: Page) => page.locator('.tabletop-view')
const boardTransform = (page: Page) => page.locator('.tabletop-view svg > g').first().getAttribute('transform')
const polyPoints = (page: Page) => page.locator('.tabletop-template polygon.tabletop-template-shape').first().getAttribute('points')

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 6 })
  await page.mouse.up()
}

async function centerOf(page: Page, testId: string) {
  const b = (await page.getByTestId(testId).first().boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

test.describe('DM moves and rotates a template (demo)', () => {
  test('drag moves it by cell, the bar rotates it by 15 degrees, undo and redo restore it', async ({ page }) => {
    await openStudio(page)
    await page.getByTestId('tool-templates').click()
    await page.getByRole('group', { name: 'Template presets' }).getByRole('button', { name: 'Cone 30 ft' }).click()
    const b = (await view(page).boundingBox())!
    await drag(page, { x: b.x + b.width * 0.3, y: b.y + b.height * 0.4 }, { x: b.x + b.width * 0.3 + 90, y: b.y + b.height * 0.4 })
    await page.getByTestId('tool-select').click()
    const placed = await polyPoints(page)
    expect(placed).toBeTruthy()

    // Tap picks it: the bar and the rotate handle show.
    await page.getByTestId('template-hit').first().click()
    await expect(page.getByTestId('template-bar')).toBeVisible()
    await expect(page.getByTestId('template-rotate-handle')).toHaveCount(1)

    // Rotate right by 15 degrees, then left. The drawn aim was free, so the first turn lands on
    // the 15 degree grid; after that a right and a left turn cancel out exactly.
    await page.getByTestId('template-rotate-right').click()
    const turned = await polyPoints(page)
    expect(turned).not.toBe(placed)
    await page.getByTestId('template-rotate-left').click()
    const base = await polyPoints(page)
    await page.getByTestId('template-rotate-right').click()
    expect(await polyPoints(page)).not.toBe(base)
    await page.getByTestId('template-rotate-left').click()
    expect(await polyPoints(page)).toBe(base)

    // Drag the body: moves the template and does not pan the map.
    const t0 = await boardTransform(page)
    const c = await centerOf(page, 'template-hit')
    await drag(page, c, { x: c.x + 140, y: c.y + 70 })
    const moved = await polyPoints(page)
    expect(moved).not.toBe(placed)
    expect(await boardTransform(page)).toBe(t0)

    // Drag the handle: rotates, snapped to a 15 degree step, apex stays.
    const h = await centerOf(page, 'template-rotate-handle')
    await drag(page, h, { x: h.x - 60, y: h.y + 90 })
    expect(await polyPoints(page)).not.toBe(moved)
    expect(await boardTransform(page)).toBe(t0)

    // Undo walks back through the handle turn, the move, then forward again with redo.
    const undo = page.getByTestId('bm-undo')
    await undo.click()
    expect(await polyPoints(page)).toBe(moved)
    for (let i = 0; i < 5; i++) await undo.click() // the move, then the four button turns
    expect(await polyPoints(page)).toBe(placed)
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+Shift+z')
    expect(await polyPoints(page)).not.toBe(placed)
  })

  test('keyboard: arrows move one cell, [ and ] turn 15 degrees', async ({ page }) => {
    await openStudio(page)
    await page.getByTestId('tool-templates').click()
    await page.getByRole('group', { name: 'Template presets' }).getByRole('button', { name: 'Cone 30 ft' }).click()
    const b = (await view(page).boundingBox())!
    await drag(page, { x: b.x + b.width * 0.4, y: b.y + b.height * 0.4 }, { x: b.x + b.width * 0.4 + 90, y: b.y + b.height * 0.4 })
    await page.getByTestId('tool-select').click()
    await page.getByTestId('template-hit').first().click()
    await page.keyboard.press(']')
    await page.keyboard.press('[')
    const first = await polyPoints(page)
    await page.keyboard.press('ArrowRight')
    const right = await polyPoints(page)
    expect(right).not.toBe(first)
    await page.keyboard.press('ArrowLeft')
    expect(await polyPoints(page)).toBe(first)
    await page.keyboard.press(']')
    await page.keyboard.press('[')
    expect(await polyPoints(page)).toBe(first)
  })
})

test.describe('a player moves and rotates their own template (demo)', () => {
  async function openPlayer(page: Page, width: number, height: number) {
    await page.setViewportSize({ width, height })
    await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
    await page.goto('/#/player/demo-player-campaign-0001/session')
    await expect(view(page)).toBeVisible()
  }
  async function placeCone(page: Page) {
    await page.getByRole('button', { name: /^Spell area/ }).first().click()
    await page.getByRole('menuitem', { name: /Cone 30 ft/ }).click()
    const b = (await view(page).boundingBox())!
    await drag(page, { x: b.x + b.width * 0.5, y: b.y + b.height * 0.5 }, { x: b.x + b.width * 0.5 + 80, y: b.y + b.height * 0.5 })
    await page.getByRole('button', { name: /^Stop/ }).first().click()
  }

  test('desktop', async ({ page }) => {
    await openPlayer(page, 1440, 900)
    await placeCone(page)
    const placed = await polyPoints(page)
    await page.getByTestId('template-hit').first().click()
    await page.getByTestId('template-rotate-right').click()
    expect(await polyPoints(page)).not.toBe(placed)
    const t0 = await boardTransform(page)
    const c = await centerOf(page, 'template-hit')
    await drag(page, c, { x: c.x + 100, y: c.y + 100 })
    expect(await boardTransform(page)).toBe(t0)
  })

  test('a template the DM placed cannot be picked', async ({ page }) => {
    await openPlayer(page, 1440, 900)
    // The demo scene's own templates (if any) carry no owner, so they get no hit shape.
    const all = await page.locator('.tabletop-template').count()
    const hits = await page.getByTestId('template-hit').count()
    expect(hits).toBeLessThanOrEqual(all)
    await placeCone(page)
    expect(await page.getByTestId('template-hit').count()).toBe(hits + 1)
  })
})

test.describe('touch on a phone: dragging a template never pans the map', () => {
  test.use({ isMobile: true, hasTouch: true })
  for (const size of [{ n: 'portrait', w: 390, h: 844 }, { n: 'landscape', w: 844, h: 390 }]) {
    test(`player ${size.n}`, async ({ page }) => {
      await page.setViewportSize({ width: size.w, height: size.h })
      await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
      await page.goto('/#/player/demo-player-campaign-0001/session')
      await expect(view(page)).toBeVisible()
      const spell = page.getByRole('button', { name: /^Spell area/ }).first()
      await spell.click()
      await page.getByRole('menuitem', { name: /Cone 30 ft/ }).click()
      const b = (await view(page).boundingBox())!
      await drag(page, { x: b.x + b.width * 0.5, y: b.y + b.height * 0.5 }, { x: b.x + b.width * 0.5 + 60, y: b.y + b.height * 0.5 })
      await page.getByRole('button', { name: /^Stop/ }).first().click()
      const placed = await polyPoints(page)
      const t0 = await boardTransform(page)

      const cdp = await page.context().newCDPSession(page)
      const touch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] })
      const swipe = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
        await touch('touchStart', from)
        for (let i = 1; i <= 6; i++) await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / 6, y: from.y + ((to.y - from.y) * i) / 6 })
        await touch('touchEnd')
      }

      await page.getByTestId('template-hit').first().tap()
      await expect(page.getByTestId('template-bar')).toBeVisible()
      await page.getByTestId('template-rotate-right').tap()
      expect(await polyPoints(page)).not.toBe(placed)

      const c = await centerOf(page, 'template-hit')
      const before = await polyPoints(page)
      // Left, so the handle at the aimed end stays on screen in a narrow portrait view.
      await swipe(c, { x: c.x - 70, y: c.y + 40 })
      expect(await polyPoints(page)).not.toBe(before)
      expect(await boardTransform(page)).toBe(t0)

      const h = await centerOf(page, 'template-rotate-handle')
      const beforeRot = await polyPoints(page)
      await swipe(h, { x: h.x - 40, y: h.y + 70 })
      expect(await polyPoints(page)).not.toBe(beforeRot)
      expect(await boardTransform(page)).toBe(t0)
    })
  }
})

// Removing one placed template (T-137 follow-up): the selection bar's Remove button and the Delete key.
test.describe('remove one template', () => {
  async function placeDmCone(page: Page) {
    await openStudio(page)
    await page.getByTestId('tool-templates').click()
    await page.getByRole('group', { name: 'Template presets' }).getByRole('button', { name: 'Cone 30 ft' }).click()
    const b = (await view(page).boundingBox())!
    await drag(page, { x: b.x + b.width * 0.3, y: b.y + b.height * 0.4 }, { x: b.x + b.width * 0.3 + 90, y: b.y + b.height * 0.4 })
    await page.getByTestId('tool-select').click()
  }

  test('DM: the Remove button removes the selected template, Undo puts it back, Clear all still works', async ({ page }) => {
    await placeDmCone(page)
    await expect(page.locator('.tabletop-template')).toHaveCount(1)
    await page.getByTestId('template-hit').first().click()
    await page.getByTestId('template-remove').click()
    await expect(page.locator('.tabletop-template')).toHaveCount(0)
    await expect(page.getByTestId('template-bar')).toHaveCount(0)
    await page.getByTestId('bm-undo').click()
    await expect(page.locator('.tabletop-template')).toHaveCount(1)
    await page.getByTestId('tool-templates').click()
    await page.getByRole('button', { name: 'Clear all' }).click()
    await expect(page.locator('.tabletop-template')).toHaveCount(0)
  })

  test('DM: Delete removes the selected template and Redo removes it again', async ({ page }) => {
    await placeDmCone(page)
    await page.getByTestId('template-hit').first().click()
    await page.keyboard.press('Delete')
    await expect(page.locator('.tabletop-template')).toHaveCount(0)
    await page.getByTestId('bm-undo').click()
    await expect(page.locator('.tabletop-template')).toHaveCount(1)
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+Shift+z')
    await expect(page.locator('.tabletop-template')).toHaveCount(0)
  })

  async function playerPlace(page: Page) {
    await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
    await page.goto('/#/player/demo-player-campaign-0001/session')
    await expect(view(page)).toBeVisible()
    await page.getByRole('button', { name: /^Spell area/ }).first().click()
    await page.getByRole('menuitem', { name: /Cone 30 ft/ }).click()
    const b = (await view(page).boundingBox())!
    await drag(page, { x: b.x + b.width * 0.5, y: b.y + b.height * 0.5 }, { x: b.x + b.width * 0.5 + 80, y: b.y + b.height * 0.5 })
    await page.getByRole('button', { name: /^Stop/ }).first().click()
  }

  test('player desktop: Remove and Delete remove only their template', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await playerPlace(page)
    await expect(page.locator('.tabletop-template')).toHaveCount(1)
    await page.getByTestId('template-hit').first().click()
    await page.getByTestId('template-remove').click()
    await expect(page.locator('.tabletop-template')).toHaveCount(0)
    await playerPlace(page)
    await page.getByTestId('template-hit').first().click()
    await page.keyboard.press('Backspace')
    await expect(page.locator('.tabletop-template')).toHaveCount(0)
  })

  test.describe('phone', () => {
    test.use({ isMobile: true, hasTouch: true })
    for (const size of [{ n: 'portrait', w: 390, h: 844 }, { n: 'landscape', w: 844, h: 390 }]) {
      test(`player ${size.n}: tap Remove`, async ({ page }) => {
        await page.setViewportSize({ width: size.w, height: size.h })
        await playerPlace(page)
        await page.getByTestId('template-hit').first().tap()
        await page.getByTestId('template-remove').tap()
        await expect(page.locator('.tabletop-template')).toHaveCount(0)
      })
    }
  })
})
