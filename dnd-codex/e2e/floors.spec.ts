import { deflateSync, crc32 } from 'node:zlib'
import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

function png(width: number, height: number): string {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type), data])
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body))
    return Buffer.concat([len, body, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 90)])
  const raw = Buffer.concat(Array.from({ length: height }, () => row))
  const file = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ])
  return file.toString('base64')
}

function dd2vtt(extra: Record<string, unknown> = {}) {
  return {
    format: 0.3,
    resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: 11, y: 8 }, pixels_per_grid: 40 },
    line_of_sight: [[{ x: 1, y: 1 }, { x: 6, y: 1 }, { x: 6, y: 5 }], [{ x: -1, y: -1 }, { x: 12, y: -1 }]],
    portals: [{ position: { x: 3, y: 1 }, bounds: [{ x: 2, y: 1 }, { x: 4, y: 1 }], rotation: 0, closed: true, freestanding: false }],
    lights: [{ position: { x: 3, y: 3 }, range: 4, intensity: 0.5, color: 'ffeccd8b', shadows: true }],
    environment: { baked_lighting: true, ambient_light: 'ffffffff' },
    image: png(440, 320),
    ...extra,
  }
}

async function newCampaign(page: Page): Promise<string> {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Start a campaign' }).click()
  await page.getByPlaceholder('Curse of the Shattered Crown').fill(`Import ${Date.now()}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page).toHaveURL(/#\/campaign\/[^/]+/)
  return new URL(page.url()).hash.split('/')[2]
}

const pick = (page: Page, name: string, body: unknown) =>
  page.getByTestId('dd2vtt-file').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)) })


// T-274: floors of one building. Import two files as two floors of one map, switch between
// them, move a token up, and rename, reorder and remove floors.

type Row = { name: string; group?: string; label?: string; order?: number; walls?: number; doors?: number; lights?: number; tokens: string[] }
const rows = (page: Page) => page.evaluate(async (): Promise<Row[]> => {
  const { db } = await import(/* @vite-ignore */ "/src/db/db.ts")
  return (await db.scenes.toArray()).sort((a: { createdAt: string }, b: { createdAt: string }) => a.createdAt.localeCompare(b.createdAt)).map((s: any) => ({
    name: s.name, group: s.floorGroupId, label: s.floorLabel, order: s.floorOrder,
    walls: s.walls?.length, doors: s.wallDoors?.length, lights: s.lights?.length, tokens: s.tokens.map((t: { label: string }) => t.label),
  }))
})

async function twoFloors(page: Page) {
  const cid = await newCampaign(page)
  await page.goto(`/#/campaign/${cid}/battlemap`)
  await page.getByTestId("dd2vtt-open").click()
  await pick(page, "Ground.dd2vtt", dd2vtt())
  await page.getByTestId("dd2vtt-go").click()
  await expect(page.getByTestId("bm-studio")).toBeVisible()
  // A single map has no switcher.
  await expect(page.getByTestId("floor-bar")).toHaveCount(0)
  await page.getByRole("button", { name: "More actions" }).click()
  await page.getByTestId("dd2vtt-open-menu").click()
  await pick(page, "Upstairs.dd2vtt", dd2vtt({ line_of_sight: [[{ x: 1, y: 1 }, { x: 5, y: 1 }]], portals: [], lights: [] }))
  await page.getByTestId("dd2vtt-as-floor").check()
  await page.getByTestId("dd2vtt-floor-name").fill("Upstairs")
  await page.getByTestId("dd2vtt-go").click()
  await expect(page.getByTestId("floor-bar")).toBeVisible()
}

test("two files import as two floors, each with its own walls, doors and lights", async ({ page }) => {
  await twoFloors(page)
  const r = await rows(page)
  expect(r).toHaveLength(2)
  expect(r[0].group).toBeTruthy()
  expect(r[1].group).toBe(r[0].group)
  expect([r[0].label, r[0].order, r[1].label, r[1].order]).toEqual(["Ground floor", 0, "Upstairs", 1])
  expect([r[0].walls, r[0].doors, r[0].lights]).toEqual([2, 1, 1])
  expect([r[1].walls, r[1].doors, r[1].lights]).toEqual([1, undefined, undefined])
  const tabs = page.getByTestId("floor-tab")
  await expect(tabs).toHaveText(["Ground floor", "Upstairs"])
  await expect(tabs.nth(1)).toHaveAttribute("aria-pressed", "true")
  await tabs.nth(0).click()
  await expect(tabs.nth(0)).toHaveAttribute("aria-pressed", "true")
  await expect(page.locator(".battlemap-switch, .bm-top").first()).toBeVisible()
})

test("a token moves to another floor and the floors can be renamed, reordered and removed", async ({ page }) => {
  await twoFloors(page)
  // Put a token on the open floor (Upstairs) straight into storage is not needed: add one through the screen.
  await page.evaluate(async () => {
    const { db } = await import(/* @vite-ignore */ "/src/db/db.ts")
    const s = (await db.scenes.toArray()).find((x: { name: string }) => x.name === "Upstairs")
    await db.scenes.update(s.id, { tokens: [{ id: "t1", label: "Vara", color: "#fff", col: 3, row: 2, size: 1, kind: "character" }] })
  })
  await page.getByTestId("floor-tab").nth(0).click()
  await page.getByTestId("floor-tab").nth(1).click()
  await page.locator(".tabletop-token", { has: page.locator("title", { hasText: /^Vara$/ }) }).first().click()
  await page.getByTestId("move-to-floor").selectOption({ label: "Ground floor" })
  await expect.poll(async () => (await rows(page)).map((x) => x.tokens)).toEqual([["Vara"], []])
  await expect.poll(() => page.evaluate(async () => {
    const { db } = await import(/* @vite-ignore */ "/src/db/db.ts")
    const t = (await db.scenes.toArray()).flatMap((s: { tokens: { col: number; row: number }[] }) => s.tokens)[0]
    return [t.col, t.row]
  })).toEqual([3, 2])

  // Rename, reorder, remove.
  await page.getByTestId("floor-manage").click()
  await page.getByTestId("floor-name").nth(1).fill("Attic")
  await page.getByTestId("floor-name").nth(1).blur()
  await expect(page.getByTestId("floor-tab").nth(1)).toHaveText("Attic")
  await page.getByTestId("floor-up").nth(1).click()
  await expect(page.getByTestId("floor-tab")).toHaveText(["Attic", "Ground floor"])
  await page.getByTestId("floor-remove").nth(0).click()
  // One floor left, so the switcher goes away and both maps are still there.
  await expect(page.getByTestId("floor-bar")).toHaveCount(0)
  const r = await rows(page)
  expect(r).toHaveLength(2)
  expect(r.every((x) => x.group === undefined && x.label === undefined)).toBe(true)
})

test("floor fields survive a backup and restore", async ({ page }) => {
  await twoFloors(page)
  const after = await page.evaluate(async () => {
    const repo = await import(/* @vite-ignore */ "/src/db/repo.ts")
    const { db } = await import(/* @vite-ignore */ "/src/db/db.ts")
    const snap = JSON.parse(JSON.stringify(await repo.exportSnapshot()))
    await db.scenes.clear()
    await repo.importSnapshot(snap, "merge")
    return (await db.scenes.toArray()).map((s: { floorLabel?: string; floorOrder?: number; floorGroupId?: string }) => [s.floorLabel, s.floorOrder, !!s.floorGroupId]).sort()
  })
  expect(after).toEqual([["Ground floor", 0, true], ["Upstairs", 1, true]])
})

test("a token lands on the same cell of the other floor, or the nearest free one", async () => {
  const { placeOnFloor } = await import("../src/lib/floorMove")
  const grid = { cellPx: 70, offsetX: 0, offsetY: 0, show: true, color: "#000" }
  const tk = (id: string, col: number, row: number, extra = {}) => ({ id, label: id, color: "#fff", col, row, size: 1, ...extra })
  const target = { id: "up", width: 700, height: 700, grid, tokens: [tk("statue", 2, 3)] }
  const v = placeOnFloor(target, tk("vara", 5, 5, { groupId: "x" })).find((t) => t.id === "vara")!
  expect([v.col, v.row, v.groupId]).toEqual([5, 5, null])
  const busy = placeOnFloor(target, tk("pip", 2, 3))
  const p = busy.find((t) => t.id === "pip")!
  expect([p.col, p.row]).not.toEqual([2, 3])
  expect(Math.max(Math.abs(p.col - 2), Math.abs(p.row - 3))).toBe(1)
  expect(busy.filter((t) => t.id === "statue")).toHaveLength(1)
})

// T-281: one multi-level file imports every level as a floor.
function levels() {
  const lvl = (name: string, n: number) => dd2vtt({
    level_name: name,
    line_of_sight: [Array.from({ length: n + 1 }, (_, i) => ({ x: 1 + (i % 2) * 3, y: 1 + i * 0.5 }))],
    portals: n === 3 ? [] : dd2vtt().portals,
    lights: n === 2 ? [] : dd2vtt().lights,
  })
  return { ...lvl("Basement", 1), Levels: { "2": lvl("2nd Floor", 3), "1": lvl("Ground", 2), multi_file: false, map_name: "Tavern", export_timestamp: 1 } }
}

test("a multi-level file imports every level as a floor", async ({ page }) => {
  const cid = await newCampaign(page)
  await page.goto(`/#/campaign/${cid}/battlemap`)
  await page.getByTestId("dd2vtt-open").click()
  await pick(page, "Tavern_Full.dd2vtt", levels())
  await expect(page.getByTestId("dd2vtt-levels").locator("li")).toHaveCount(3)
  await page.getByTestId("dd2vtt-go").click()
  await expect(page.getByTestId("import-note")).toContainText("Added 3 floors: Basement, Ground, 2nd Floor. Showing Basement.")
  await expect(page.getByTestId("floor-tab")).toHaveText(["Basement", "Ground", "2nd Floor"])
  await expect(page.getByTestId("floor-tab").nth(0)).toHaveAttribute("aria-pressed", "true")
  const r = await rows(page)
  expect(r).toHaveLength(3)
  expect(new Set(r.map((x) => x.group)).size).toBe(1)
  expect(r[0].group).toBeTruthy()
  expect(r.map((x) => [x.label, x.order])).toEqual([["Basement", 0], ["Ground", 1], ["2nd Floor", 2]])
  expect(r.map((x) => x.walls)).toEqual([1, 2, 3])
  expect(r.map((x) => x.doors)).toEqual([1, 1, undefined])
  expect(r.map((x) => x.lights)).toEqual([1, undefined, 1])
})

test("a multi-level file joins an open map after its floors", async ({ page }) => {
  await twoFloors(page)
  await page.getByRole("button", { name: "More actions" }).click()
  await page.getByTestId("dd2vtt-open-menu").click()
  await pick(page, "Tavern_Full.dd2vtt", levels())
  await page.getByTestId("dd2vtt-as-floor").check()
  await page.getByTestId("dd2vtt-go").click()
  await expect(page.getByTestId("floor-tab")).toHaveText(["Ground floor", "Upstairs", "Basement", "Ground", "2nd Floor"])
})
