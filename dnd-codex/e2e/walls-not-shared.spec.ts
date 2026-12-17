import { test, expect } from './fixtures'

// T-246: walls, wall doors and lights stay on the DM's device in step 1. Players receive
// only what the live scene row names, so a scene that has them must not leak them.
// Runs in the page so it uses the app's own modules (they need Vite's environment).

test('the live scene row carries no walls, wall doors or lights, only safe door art', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
  await page.goto('/')
  const anim = (img: string) => ({ img, origin: [2, 1], axisX: [1, 0], axisY: [0, 0.4], hinge: 'a', swing: 90, dir: 1, ms: 777 })
  const out = await page.evaluate(async (animText) => {
    const load = (u: string) => import(/* @vite-ignore */ u)
    const dm = await load('/src/pages/useDmLiveScene.ts')
    const live = await load('/src/auth/liveScene.ts')
    const anim = (img: string) => JSON.parse(animText.replace('IMG', img))
    // A draft that picked up the scene's wall fields by mistake still must not reach the row.
    const draft = {
      sceneId: 's1', name: 'Tavern', grid: { cellPx: 100, offsetX: 0, offsetY: 0, show: true, color: '#000' },
      width: 1600, height: 1000, imageId: 'img', tokens: [], fog: null, templates: null,
      combat: { combatants: [] },
      walls: [{ id: 'WALLID', a: [1, 1], b: [5, 1], kind: 'window' }],
      wallDoors: [
        { id: 'DOORID', a: [2, 1], b: [3, 1], open: false, locked: true, anim: anim('data:image/png;base64,DOORPICTURE') },
        { id: 'SECRETID', a: [4, 1], b: [5, 1], open: false, secret: true, anim: anim('data:image/png;base64,SECRETPICTURE') },
        { id: 'PLAINID', a: [6, 1], b: [7, 1], open: true },
        { id: 'BIGID', a: [8, 1], b: [9, 1], open: false, anim: anim('data:image/png;base64,' + 'A'.repeat(160000)) },
      ],
      lights: [{ id: 'LIGHTID', col: 2, row: 2, brightFt: 20, dimFt: 40, on: false }],
    }
    const row = live.sceneToRow(dm.liveSceneOf('c1', draft))
    return { keys: Object.keys(row), text: JSON.stringify(row), doors: row.doors }
  }, JSON.stringify(anim('IMG')))
  for (const k of ['walls', 'wallDoors', 'wall_doors', 'lights', 'kind', 'secret', 'locked']) expect(out.keys).not.toContain(k)
  for (const id of ['WALLID', 'LIGHTID', 'SECRETID', 'SECRETPICTURE', 'PLAINID', 'BIGID']) expect(out.text).not.toContain(id)
  expect(out.text).not.toMatch(/"(kind|secret|locked)"/)
  // A closed, locked door looks like any closed door; its art is sent. Nothing says it is locked.
  expect(out.keys).toContain('doors')
  expect(out.doors).toHaveLength(1)
  expect(out.doors[0].id).toBe('DOORID')
  expect(out.doors[0].open).toBe(false)
  expect(Object.keys(out.doors[0]).sort()).toEqual(['a', 'anim', 'b', 'id', 'open'])
  expect(out.text).toContain('DOORPICTURE')
  expect(out.keys).toContain('grid')
})

test('a map with no animated doors writes doors as null, so an earlier map\'s doors are cleared', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
  await page.goto('/')
  const doors = await page.evaluate(async () => {
    const load = (u: string) => import(/* @vite-ignore */ u)
    const dm = await load('/src/pages/useDmLiveScene.ts')
    const live = await load('/src/auth/liveScene.ts')
    const draft = {
      sceneId: 's2', name: 'Plain', grid: { cellPx: 100, offsetX: 0, offsetY: 0, show: true, color: '#000' },
      width: 800, height: 600, imageId: 'img', tokens: [], fog: null, templates: null, combat: { combatants: [] },
      wallDoors: [{ id: 'P', a: [1, 1], b: [2, 1], open: false }],
    }
    const row = live.sceneToRow(dm.liveSceneOf('c1', draft))
    return 'doors' in row ? row.doors : 'missing'
  })
  expect(doors).toBeNull()
})
