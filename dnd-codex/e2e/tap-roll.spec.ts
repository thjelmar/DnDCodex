import { test, expect } from './fixtures'
import type { Page, WebSocketRoute } from '@playwright/test'
import { campaignRow, openApp, putRows, signInAs } from './account-safety'

// Tap to roll from a character sheet and a stat block (T-267). Dice are random, so each
// check reads the dice off the result and tests that total = kept die + the bonus on the
// button. The bonuses themselves come from the numbers set up below, worked out by hand.
// Live-session part: Supabase is mocked the same way as in shared-dice.spec.ts.

test.describe.configure({ timeout: 90000 })

const T = '2026-01-01T00:00:00.000Z'
const LINKED = '8f1c0b7e-0000-4000-8000-0000000071c1'
const DM = 'aaaaaaaa-0000-4000-8000-000000000001'
const PLAYER = 'bbbbbbbb-0000-4000-8000-000000000002'
const PLAYER_COPY = 'player-camp-tap'
const TOPIC = `realtime:pings:${LINKED}`

// DEX 16 (+3), proficiency +2: Stealth (proficient) +5, DEX save (proficient) +5, STR check +0.
const SHEET = {
  species: 'Half-elf', classes: [{ name: 'Rogue', level: 3 }], background: '', alignment: '', level: 3,
  abilities: { str: 10, dex: 16, con: 13, int: 12, wis: 11, cha: 14 },
  saveProficiencies: ['dex'], skillProficiencies: ['Stealth'], proficiencyBonus: 2,
  ac: 14, maxHp: 22, currentHp: 22, tempHp: 0, speeds: { walk: 30 }, senses: '',
  attacks: [
    { name: 'Rapier', range: 'Melee', toHit: 5, damage: '1d8 + 3 piercing' },
    { name: 'Mystery wand', toHit: null, damage: 'see the notes' },
  ],
}

// DEX 14 (+2), CR 1 so proficiency +2: DEX save +4, STR check +0.
const GOBLIN = {
  size: 'Small', alignment: '', initiative: '', pb: '', resistances: '', immunities: '', vulnerabilities: '', senses: '', languages: '',
  habitat: '', gear: '', treasure: '', traits: [], spellcasting: [], bonusActions: [], reactions: [], legendaryActions: [], referenceLinks: [],
  creatureType: 'Humanoid', ac: '15', hp: '21', speed: '30 ft.', cr: '1', skills: 'Stealth +6, Perception +2',
  abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 }, saveProficiencies: ['dex' as const],
  actions: [
    { id: 'a1', name: 'Scimitar', text: 'Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) slashing damage.' },
    { id: 'a2', name: 'Multiattack', text: 'The goblin makes two attacks.' },
  ],
}
const npcRow = (campaignId: string) => ({
  id: 'npc-goblin', campaignId, name: 'Goblin Boss', role: '', race: '', description: '', locationId: null,
  statBlock: '', disposition: 'hostile', tags: [], statBlockData: GOBLIN, createdAt: T, updatedAt: T,
})

/** The result on screen: its label, total and the dice of each group. */
async function result(page: Page) {
  const toast = page.getByTestId('tap-roll-toast')
  await expect(toast).toBeVisible()
  const total = Number(await page.getByTestId('tap-roll-total').innerText())
  const label = await toast.locator('b').innerText()
  const groups = await toast.getByTestId('tap-roll-dice').evaluateAll((els) =>
    els.map((el) => [...el.querySelectorAll('span')].map((s) => ({ n: Number(s.textContent!.replace(/[^\d]/g, '')), dropped: s.className.includes('dropped') }))),
  )
  return { total, label, groups }
}

/** Taps a roll button and checks total = kept die + the button's bonus. Returns the result. */
async function tap(page: Page, name: string, bonus: number) {
  const btn = page.getByRole('button', { name: `Roll ${name} ${bonus >= 0 ? '+' : ''}${bonus}`, exact: true })
  await btn.scrollIntoViewIfNeeded()
  await btn.click()
  const r = await result(page)
  const kept = r.groups[0].filter((d) => !d.dropped)
  expect(kept, 'one die counts').toHaveLength(1)
  expect(r.total).toBe(kept[0].n + bonus)
  return r
}

async function openSheet(page: Page) {
  await openApp(page)
  await putRows(page, 'characters', [{ id: 'lib-thalia', title: 'Thalia', body: '', tags: [], characterData: SHEET, createdAt: T, updatedAt: T }])
  await page.goto('/#/characters')
  await page.reload()
  await page.getByTestId('lib-row').first().click()
  await expect(page.locator('.char-view')).toBeVisible()
}

function expectTargets(page: Page) {
  return page.locator('.tap-roll').evaluateAll((els) =>
    els.filter((el) => el.getClientRects().length).map((el) => {
      const r = el.getBoundingClientRect()
      return { name: el.getAttribute('aria-label'), w: Math.round(r.width), h: Math.round(r.height) }
    }).filter((b) => b.h < 44 || b.w < 44),
  )
}

for (const size of [{ width: 1366, height: 768 }, { width: 375, height: 812 }]) {
  test.describe(`${size.width}x${size.height}`, () => {
    test.use({ viewport: size })

    test('a character sheet rolls skills, saves and attacks with the right bonus', async ({ page, supabaseRequests }) => {
      await openSheet(page)
      await tap(page, 'Stealth', 5)
      expect((await tap(page, 'DEX save', 5)).label).toBe('DEX save')
      await tap(page, 'STR check', 0)
      expect((await tap(page, 'Rapier hit', 5)).label).toBe('Rapier hit')

      // Damage: 1d8 + 3, from "1d8 + 3 piercing".
      await page.getByRole('button', { name: 'Roll Rapier damage' }).click()
      const dmg = await result(page)
      expect(dmg.label).toBe('Rapier damage')
      expect(dmg.total).toBe(dmg.groups[0][0].n + 3)
      expect(dmg.groups[0][0].n).toBeLessThanOrEqual(8)

      // A free-text attack is shown but never rolls.
      await expect(page.getByText('Mystery wand')).toBeVisible()
      await expect(page.getByRole('button', { name: /Mystery wand/ })).toHaveCount(0)

      // Advantage: two dice, one dropped; it applies to the next d20 only.
      await page.getByRole('button', { name: 'Advantage', exact: true }).click()
      const adv = await tap(page, 'Stealth', 5)
      expect(adv.groups[0]).toHaveLength(2)
      expect(adv.groups[0].filter((d) => d.dropped)).toHaveLength(1)
      expect(Math.max(...adv.groups[0].map((d) => d.n))).toBe(adv.groups[0].find((d) => !d.dropped)!.n)
      await expect(page.getByRole('button', { name: 'Normal', exact: true })).toHaveAttribute('aria-pressed', 'true')
      expect((await tap(page, 'Stealth', 5)).groups[0]).toHaveLength(1)
      await page.getByRole('button', { name: 'Disadvantage', exact: true }).click()
      const dis = await tap(page, 'Rapier hit', 5)
      expect(Math.min(...dis.groups[0].map((d) => d.n))).toBe(dis.groups[0].find((d) => !d.dropped)!.n)

      expect(await expectTargets(page), 'every roll button is at least 44px').toEqual([])
      await page.screenshot({ path: `test-results/tap-roll-sheet-${size.width}.png` })
      expect(supabaseRequests).toEqual([])
    })

    test('the sheet editor rolls without changing what is ticked', async ({ page }) => {
      await openSheet(page)
      await page.getByRole('button', { name: 'Edit', exact: true }).click()
      const athletics = page.locator('.char-skill', { hasText: 'Athletics' }).locator('input[type=checkbox]')
      await expect(athletics).not.toBeChecked()
      await tap(page, 'Athletics', 0)
      await expect(athletics).not.toBeChecked()
      await tap(page, 'Stealth', 5)
      await tap(page, 'DEX save', 5)
      await tap(page, 'DEX check', 3)
      await tap(page, 'Rapier hit', 5)
      expect(await expectTargets(page)).toEqual([])
    })

    test('a stat block rolls checks, saves, skills and attacks', async ({ page, supabaseRequests }) => {
      await openApp(page)
      await putRows(page, 'campaigns', [campaignRow('camp-sb', 'Goblins')])
      await putRows(page, 'npcs', [npcRow('camp-sb')])
      await page.goto('/#/campaign/camp-sb/npcs?sel=npc-goblin')
      await page.reload()
      await expect(page.locator('.sb')).toBeVisible()
      await tap(page, 'Goblin Boss: DEX save', 4)
      await tap(page, 'Goblin Boss: DEX check', 2)
      await tap(page, 'Goblin Boss: STR check', -1)
      await tap(page, 'Goblin Boss: Stealth', 6)
      await tap(page, 'Goblin Boss: Perception', 2)
      expect((await tap(page, 'Goblin Boss: Scimitar hit', 4)).label).toBe('Goblin Boss: Scimitar hit')
      await page.getByRole('button', { name: 'Roll Goblin Boss: Scimitar damage' }).click()
      const dmg = await result(page)
      expect(dmg.total).toBe(dmg.groups[0][0].n + 2)
      // The Multiattack line has no numbers to roll.
      await expect(page.getByRole('button', { name: /Multiattack/ })).toHaveCount(0)
      await page.getByRole('button', { name: 'Advantage', exact: true }).click()
      expect((await tap(page, 'Goblin Boss: Scimitar hit', 4)).groups[0]).toHaveLength(2)
      expect(await expectTargets(page), 'every roll button is at least 44px').toEqual([])
      await page.screenshot({ path: `test-results/tap-roll-statblock-${size.width}.png`, fullPage: false })
      expect(supabaseRequests).toEqual([])
    })
  })
}

// ── Live session ────────────────────────────────────────────────────────────

interface Table { startedAt: string; sent: Map<Page, string[]>; sockets: Map<Page, WebSocketRoute> }
function payloadOf(frame: string): Record<string, unknown> | null {
  const at = frame.indexOf('{"t":"r"')
  return at < 0 ? null : JSON.parse(frame.slice(at, frame.lastIndexOf('}') + 1))
}
const rolls = (table: Table, page: Page) => table.sent.get(page)!.map(payloadOf).filter((p) => p !== null)
const deliver = (socket: WebSocketRoute, payload: unknown) =>
  socket.send(JSON.stringify([null, null, TOPIC, 'broadcast', { type: 'broadcast', event: 'm', payload }]))

async function join(table: Table, page: Page) {
  table.sent.set(page, [])
  await page.route('**/rest/v1/live_sessions*', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ campaign_id: LINKED, session_id: null, title: 'Tap night', session_date: '', started_at: table.startedAt, discord_voice: null }) }),
  )
  // The member list each screen takes a sender's name and DM flag from (T-284).
  await page.route('**/rest/v1/campaign_members*', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify([
        { user_id: DM, role: 'dm', profiles: null },
        { user_id: PLAYER, role: 'player', profiles: null },
      ]),
    }),
  )
  await page.routeWebSocket(/realtime\/v1\/websocket/, (ws) => {
    ws.onMessage((data) => {
      const frame = typeof data === 'string' ? data : data.toString('utf8')
      if (frame.includes(TOPIC)) table.sent.get(page)!.push(frame)
      if (typeof data === 'string') {
        const [joinRef, ref, topic, event] = JSON.parse(data) as [string, string, string, string]
        if (topic === TOPIC && event === 'phx_join') table.sockets.set(page, ws)
        if (event === 'phx_join' || event === 'heartbeat' || event === 'access_token')
          ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: { postgres_changes: [] } }]))
        return
      }
      const payload = payloadOf(frame)
      if (!payload) return
      for (const [other, socket] of table.sockets) if (other !== page) deliver(socket, payload)
    })
  })
}

test('a stat block rolled in a live session reaches the table, and a private roll does not', async ({ browser }) => {
  const table: Table = { startedAt: new Date().toISOString(), sent: new Map(), sockets: new Map() }
  const dm = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage()
  const player = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage()

  await join(table, dm)
  await openApp(dm)
  await signInAs(dm, DM)
  await putRows(dm, 'campaigns', [campaignRow(LINKED, 'Tap campaign')])
  await putRows(dm, 'npcs', [npcRow(LINKED)])
  await dm.goto(`/#/run/${LINKED}`)
  await dm.reload()
  await expect(dm.getByText('Live', { exact: true })).toBeVisible()

  await join(table, player)
  await openApp(player)
  await signInAs(player, PLAYER)
  await putRows(player, 'campaigns', [{ ...campaignRow(PLAYER_COPY, 'Player copy'), role: 'player', linkedCampaignId: LINKED }])
  await player.goto(`/#/player/${PLAYER_COPY}/session`)
  await player.reload()
  await player.getByRole('tab', { name: 'Dice' }).click()
  await expect.poll(() => table.sockets.size).toBe(2)

  const peek = async () => {
      await dm.getByPlaceholder('Pin an NPC, place, item…').first().fill('Goblin')
    await dm.getByPlaceholder('Pin an NPC, place, item…').first().press('Enter')
    await dm.getByTitle('Peek').first().click()
    await expect(dm.locator('.sb')).toBeVisible()
  }
  // A new DM session starts private; turn it off so this roll reaches the table.
  await expect(dm.getByLabel('Private rolls')).toBeChecked()
  await dm.getByLabel('Private rolls').uncheck()
  await peek()
  await tap(dm, 'Goblin Boss: Scimitar hit', 4)
  await expect(player.getByTestId('table-roll').first()).toContainText('Goblin Boss: Scimitar hit')
  expect(rolls(table, dm)).toHaveLength(1)
  await dm.screenshot({ path: 'test-results/tap-roll-live-dm.png' })

  // Private rolls: the switch is on the Dice tab; the roll shows to the DM only.
  await dm.keyboard.press('Escape')
  await expect(dm.locator('.sb')).toHaveCount(0)
  await dm.getByLabel('Private rolls').check()
  await dm.getByTitle('Peek').first().click()
  await expect(dm.locator('.sb')).toBeVisible()
  await tap(dm, 'Goblin Boss: DEX save', 4)
  await expect(dm.getByTestId('tap-roll-toast')).toContainText('Private')
  // A later public roll arrives, so the private one was not merely still on its way.
  await dm.keyboard.press('Escape')
  await expect(dm.locator('.sb')).toHaveCount(0)
  await dm.getByLabel('Private rolls').uncheck()
  await dm.getByTitle('Peek').first().click()
  await expect(dm.locator('.sb')).toBeVisible()
  await tap(dm, 'Goblin Boss: STR check', -1)
  await expect(player.getByTestId('table-roll')).toHaveCount(2)
  expect(rolls(table, dm)).toHaveLength(2)
  expect(JSON.stringify(rolls(table, dm))).not.toContain('DEX save')
  void deliver
})
