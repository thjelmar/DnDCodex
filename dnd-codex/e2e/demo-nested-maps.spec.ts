import { test, expect } from './fixtures'
import { DEMO_SNAPSHOT } from '../src/data/demoSeed'

// T-223: the demo ships a town map and a building map for trying nested battle maps.
// The town's door leads to the building and starts hidden from players.

function doorScenes() {
  const town = DEMO_SNAPSHOT.scenes.find((s) => s.id === 'demo-scene-town')
  const inside = DEMO_SNAPSHOT.scenes.find((s) => s.id === 'demo-scene-stag-inside')
  const door = town?.tokens.find((t) => t.kind === 'door')
  return { town, inside, door }
}

test('the demo seed has a town map with a hidden door linked to the building map', () => {
  const { town, inside, door } = doorScenes()
  expect(town).toBeTruthy()
  expect(inside).toBeTruthy()
  expect(door?.hidden).toBe(true)
  expect(door?.doorSceneId).toBe(inside?.id)
})

test('an entered demo has both maps, and the door is linked and hidden', async ({ page }) => {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Try the live demo' }).click()
  await expect(page.locator('.demo-banner')).toBeVisible()
  const result = await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<{ ids: string[]; hidden: boolean; link: string | null } | null>((resolve) => {
            const open = indexedDB.open('dnd-codex-demo')
            open.onerror = () => resolve(null)
            open.onsuccess = () => {
              const d = open.result
              const req = d.transaction('scenes', 'readonly').objectStore('scenes').getAll()
              req.onsuccess = () => {
                const scenes = req.result as { id: string; tokens: { kind?: string; hidden?: boolean; doorSceneId?: string }[] }[]
                const door = scenes.find((s) => s.id === 'demo-scene-town')?.tokens.find((t) => t.kind === 'door')
                d.close()
                resolve({ ids: scenes.map((s) => s.id), hidden: !!door?.hidden, link: door?.doorSceneId ?? null })
              }
              req.onerror = () => resolve(null)
            }
          }),
      ),
    )
    .toMatchObject({ hidden: true, link: 'demo-scene-stag-inside' })
  void result
  const ids = await page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const open = indexedDB.open('dnd-codex-demo')
        open.onsuccess = () => {
          const req = open.result.transaction('scenes').objectStore('scenes').getAllKeys()
          req.onsuccess = () => resolve(req.result as string[])
        }
      }),
  )
  expect(ids).toEqual(expect.arrayContaining(['demo-scene-town', 'demo-scene-stag-inside']))
})
