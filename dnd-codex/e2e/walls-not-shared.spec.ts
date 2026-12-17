import { test, expect } from './fixtures'

// T-246: walls, wall doors and lights stay on the DM's device in step 1. Players receive
// only what the live scene row names, so a scene that has them must not leak them.
// Runs in the page so it uses the app's own modules (they need Vite's environment).

test('the live scene row carries no walls, doors or lights', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
  await page.goto('/')
  const out = await page.evaluate(async () => {
    const load = (u: string) => import(/* @vite-ignore */ u)
    const dm = await load('/src/pages/useDmLiveScene.ts')
    const live = await load('/src/auth/liveScene.ts')
    // A draft that picked up the scene's wall fields by mistake still must not reach the row.
    const draft = {
      sceneId: 's1', name: 'Tavern', grid: { cellPx: 100, offsetX: 0, offsetY: 0, show: true, color: '#000' },
      width: 1600, height: 1000, imageId: 'img', tokens: [], fog: null, templates: null,
      combat: { combatants: [] },
      walls: [{ id: 'WALLID', a: [1, 1], b: [5, 1], kind: 'window' }],
      wallDoors: [{ id: 'DOORID', a: [2, 1], b: [3, 1], open: false, anim: { img: 'data:image/png;base64,DOORPICTURE', origin: [2, 1], axisX: [1, 0], axisY: [0, 0.4], hinge: 'a', swing: 90, dir: 1, ms: 777 } }],
      lights: [{ id: 'LIGHTID', col: 2, row: 2, brightFt: 20, dimFt: 40, on: false }],
    }
    const row = live.sceneToRow(dm.liveSceneOf('c1', draft))
    return { keys: Object.keys(row), text: JSON.stringify(row) }
  })
  for (const k of ['walls', 'wallDoors', 'wall_doors', 'lights', 'kind', 'secret', 'locked', 'anim']) expect(out.keys).not.toContain(k)
  for (const id of ['WALLID', 'DOORID', 'LIGHTID', 'DOORPICTURE', 'data:image']) expect(out.text).not.toContain(id)
  expect(out.text).not.toMatch(/"(kind|secret|locked|anim|swing)"/)
  expect(out.keys).toContain('grid')
})
