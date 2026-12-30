import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'
import { ALICE, openApp, signInAs } from './account-safety'

// Phone revamp stage 1 (T-285): the side menu and top bar on a phone. Signed in is mocked: a
// session in localStorage, Supabase aborted by the fixtures, and the owner probe answered here.
// Not covered: a real iPhone's Safari (fonts, safe areas).

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    __load: (path: string) => Promise<any>
  }
}

const SIZES = [
  { width: 320, height: 568 },
  { width: 375, height: 812 },
  { width: 393, height: 852 },
  { width: 844, height: 390 },
  { width: 667, height: 375 },
]

type Who = 'signed-out' | 'signed-in' | 'owner'

test.use({ isMobile: true, hasTouch: true })

async function open(page: Page, size: { width: number; height: number }, who: Who): Promise<void> {
  await page.setViewportSize(size)
  // Absolute address: mobile WebKit can't resolve a root path from an injected script (T-312).
  await page.addInitScript(() => (window.__load = (p: string) => import(/* @vite-ignore */ new URL(p, location.origin).href)))
  await page.route('**/api/bug-reports?probe=1', (r) => r.fulfill({ json: { admin: who === 'owner' } }))
  await openApp(page)
  if (who !== 'signed-out') await signInAs(page, ALICE)
  await page.evaluate(async () => {
    const repo = await window.__load('/src/db/repo.ts')
    const c = await repo.createCampaign({ name: 'The Very Long Name of the Hollow Crown' })
    location.hash = `#/campaign/${c.id}`
  })
  if (who !== 'signed-out') await page.reload()
  await expect(page.locator('.topbar')).toBeVisible()
  if (who === 'signed-out') await expect(page.locator('.topbar-signin')).toBeVisible()
}

async function openMenu(page: Page, who: Who): Promise<void> {
  await page.getByRole('button', { name: 'Open menu' }).click()
  const buttons = who === 'owner' ? 6 : who === 'signed-in' ? 5 : 4
  await expect(page.locator('.sidebar-icons .icon-btn')).toHaveCount(buttons)
  // Wait for the drawer to finish sliding in.
  await expect.poll(() => page.evaluate(() => document.querySelector('.sidebar')!.getBoundingClientRect().left)).toBe(0)
}

/** Everything about the bar and the drawer that is too small, clipped or overlapping. */
function problems(page: Page) {
  return page.evaluate(() => {
    const out: string[] = []
    const shown = (sel: string) =>
      Array.from(document.querySelectorAll<HTMLElement>(sel)).filter((el) => el.getClientRects().length > 0)
    const name = (el: HTMLElement) => `${el.tagName}.${el.className} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').slice(0, 30)}"`
    const r = (el: Element) => el.getBoundingClientRect()
    const overlap = (a: DOMRect, b: DOMRect) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5

    const bar = shown('.topbar a, .topbar button')
    for (const el of bar) {
      const b = r(el)
      if (b.width < 43.5 || b.height < 43.5) out.push(`bar target ${name(el)} ${b.width}x${b.height}`)
      if (b.left < 0 || b.right > innerWidth) out.push(`bar off screen ${name(el)}`)
      for (const other of bar) if (other !== el && overlap(b, r(other))) out.push(`bar overlap ${name(el)} / ${name(other)}`)
    }

    const menu = document.querySelector<HTMLElement>('.sidebar')!
    if (menu.scrollWidth > menu.clientWidth) out.push(`menu scrolls sideways ${menu.scrollWidth} > ${menu.clientWidth}`)
    for (const el of shown('.sidebar a, .sidebar button')) {
      const b = r(el)
      if (b.width < 43.5 || b.height < 43.5) out.push(`menu target ${name(el)} ${b.width}x${b.height}`)
    }
    for (const el of shown('.sidebar .nav-link')) {
      const tool = !!el.closest('.menu-tools')
      if (r(el).height < 47.5) out.push(`row under 48 ${name(el)} ${r(el).height}`)
      const size = parseFloat(getComputedStyle(el).fontSize)
      if (size !== (tool ? 13 : 16)) out.push(`font ${name(el)} ${size}`)
    }
    for (const el of shown('.sidebar *')) {
      const text = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent!.trim())
      if (text && parseFloat(getComputedStyle(el).fontSize) < 12) out.push(`small text ${name(el)}`)
    }
    const labels = shown('.sidebar .icon-btn-lbl')
    for (const el of labels) {
      const btn = r(el.closest('.icon-btn')!)
      const b = r(el)
      if (b.left < btn.left - 0.5 || b.right > btn.right + 0.5) out.push(`label wider than its button ${el.textContent}`)
      for (const other of labels) if (other !== el && overlap(b, r(other))) out.push(`labels overlap ${el.textContent}`)
    }
    return out
  })
}

const labels = (page: Page) => page.locator('.sidebar .icon-btn-lbl')
const rows = (page: Page) =>
  page.evaluate(() => {
    const tops = Array.from(document.querySelectorAll('.sidebar-icons .icon-btn')).map((e) => Math.round(e.getBoundingClientRect().top))
    return Array.from(new Set(tops)).map((t) => tops.filter((x) => x === t).length)
  })

for (const size of SIZES) {
  for (const who of ['signed-out', 'signed-in', 'owner'] as const) {
    test(`${size.width}x${size.height} ${who}: the top bar and menu are big enough and fit`, async ({ page, supabaseRequests: _blocked }) => {
      await open(page, size, who)
      await openMenu(page, who)
      expect(await problems(page)).toEqual([])
      await expect(page.locator('.sidebar .sidebar-search')).toBeHidden()
      for (const l of await labels(page).all()) await expect(l).toBeVisible()
      expect(await rows(page)).toEqual(who === 'owner' ? [3, 3] : who === 'signed-in' ? [3, 2] : [4])
      // The drawer sits right under the bar.
      const bar = (await page.locator('.topbar').boundingBox())!
      const menu = (await page.locator('.sidebar').boundingBox())!
      expect(Math.abs(menu.y - (bar.y + bar.height))).toBeLessThanOrEqual(1)
      expect(bar.height).toBe(size.height <= 500 ? 45 : 55)
    })
  }
}

test('a narrow bar hides the app name while Sign in is there; the logo still goes Home', async ({ page, supabaseRequests: _blocked }) => {
  await open(page, { width: 320, height: 568 }, 'signed-out')
  const name = page.locator('.topbar-brand > span').last()
  await expect(name).toBeHidden()
  await page.getByRole('link', { name: /go to Home/ }).click()
  await expect(page).toHaveURL(/#\/$/)
  await page.setViewportSize({ width: 375, height: 812 })
  await expect(name).toBeHidden()
  await page.setViewportSize({ width: 393, height: 852 })
  await expect(name).toBeVisible()
})

test('a signed-in phone keeps the app name at 320px', async ({ page, supabaseRequests: _blocked }) => {
  await open(page, { width: 320, height: 568 }, 'signed-in')
  await expect(page.locator('.topbar-brand > span').last()).toBeVisible()
})

test.describe('a computer', { tag: '@not-phone' }, () => {
  test.use({ isMobile: false, hasTouch: false })

  // T-319: icons only, in one row, as in v1.4. The names show on hover.
  test('shows the app buttons as one row of icons with tooltips, open or collapsed', async ({ page, supabaseRequests: _blocked }) => {
    await page.setViewportSize({ width: 1366, height: 768 })
    await openApp(page)
    const buttons = page.locator('.sidebar-icons .icon-btn')
    const names = ['Notifications', 'Preferences', 'What’s New', 'Roadmap', 'Report something']
    // Signed out there is no bell.
    const shown = names.slice(1)
    await expect(buttons).toHaveCount(shown.length)
    await expect(labels(page).first()).toBeHidden()
    expect(await rows(page)).toEqual([shown.length])
    for (const [i, name] of shown.entries()) {
      await expect(buttons.nth(i)).toHaveAccessibleName(name)
      await expect(buttons.nth(i)).toHaveAttribute('data-tip', name)
    }
    await page.getByRole('button', { name: 'Collapse menu' }).click()
    await expect(labels(page).first()).toBeHidden()
    for (const [i, name] of shown.entries()) await expect(buttons.nth(i)).toHaveAttribute('title', name)
  })

  test('signed in, the collapsed bell has a tooltip too', async ({ page, supabaseRequests: _blocked }) => {
    await page.setViewportSize({ width: 1366, height: 768 })
    await openApp(page)
    await signInAs(page, ALICE)
    await page.reload()
    const bell = page.getByRole('button', { name: 'Notifications' })
    await expect(bell).toHaveAttribute('data-tip', 'Notifications')
    await expect(labels(page).first()).toBeHidden()
    await page.getByRole('button', { name: 'Collapse menu' }).click()
    await expect(bell).toHaveAttribute('title', 'Notifications')
  })
  test('keeps Search in the menu and has no top bar', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 })
    await page.goto('/#/')
    await expect(page.locator('.sidebar .sidebar-search')).toBeVisible()
    await expect(page.locator('.topbar')).toBeHidden()
    expect((await page.locator('.sidebar').boundingBox())!.width).toBe(220)
  })
})
