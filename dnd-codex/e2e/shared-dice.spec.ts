import { test, expect } from './fixtures'
import type { Page, WebSocketRoute } from '@playwright/test'
import { campaignRow, openApp, putRows, signInAs } from './account-safety'

// Shared dice (T-266). Supabase is mocked: REST for the live session, and a small
// stand-in for Realtime that answers joins, records what each page sends and hands
// one page's broadcasts to the other. No real backend is reached.

const LINKED = '8f1c0b7e-0000-4000-8000-00000000d1ce'
const PLAYER_COPY = 'player-camp-dice'
const DM = 'aaaaaaaa-0000-4000-8000-000000000001'
const PLAYER = 'bbbbbbbb-0000-4000-8000-000000000002'
const TOPIC = `realtime:pings:${LINKED}`

interface Table {
  startedAt: string
  /** Every frame each page sent on the dice channel, as text. */
  sent: Map<Page, string[]>
  sockets: Map<Page, WebSocketRoute>
}

/** A dice message inside a frame the page sent (text JSON, or realtime-js's binary broadcast). */
function payloadOf(frame: string): Record<string, unknown> | null {
  const at = frame.indexOf('{"t":"r"')
  return at < 0 ? null : JSON.parse(frame.slice(at, frame.lastIndexOf('}') + 1))
}

const rolls = (table: Table, page: Page) => table.sent.get(page)!.map(payloadOf).filter((p) => p !== null)

async function join(table: Table, page: Page) {
  table.sent.set(page, [])
  await page.route('**/rest/v1/live_sessions*', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ campaign_id: LINKED, session_id: null, title: 'Dice night', session_date: '', started_at: table.startedAt, discord_voice: null }) }),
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

const deliver = (socket: WebSocketRoute, payload: unknown) =>
  socket.send(JSON.stringify([null, null, TOPIC, 'broadcast', { type: 'broadcast', event: 'm', payload }]))

async function openDmRun(page: Page, table: Table) {
  await join(table, page)
  await openApp(page)
  await signInAs(page, DM)
  await putRows(page, 'campaigns', [campaignRow(LINKED, 'Dice campaign')])
  await page.goto(`/#/run/${LINKED}`)
  await page.reload()
  await expect(page.getByText('Live', { exact: true })).toBeVisible()
}

async function openPlayer(page: Page, table: Table) {
  await join(table, page)
  await openApp(page)
  await signInAs(page, PLAYER)
  await putRows(page, 'campaigns', [{ ...campaignRow(PLAYER_COPY, 'Player copy'), role: 'player', linkedCampaignId: LINKED }])
  await page.goto(`/#/player/${PLAYER_COPY}/session`)
  await page.reload()
  await page.getByRole('tab', { name: 'Dice' }).click()
}

const newTable = (): Table => ({ sent: new Map(), sockets: new Map(), startedAt: new Date().toISOString() })
const d20 = (page: Page) => page.getByRole('button', { name: 'd20', exact: true })
const rollD20 = async (page: Page) => {
  await d20(page).click()
  await page.getByTestId('dice-roll').click()
}

test('a player and the DM see each other’s rolls; a private roll is never sent', async ({ browser }) => {
  const table = newTable()
  const dm = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  const player = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage()
  await openDmRun(dm, table)
  await openPlayer(player, table)
  await dm.getByRole('tab', { name: 'Dice' }).click()
  await expect.poll(() => table.sockets.size).toBe(2)
  await expect(dm.getByText('Private rolls are on. Only you see your rolls.')).toBeVisible()
  const privateSwitch = dm.getByLabel('Private rolls')
  await expect(privateSwitch).toBeChecked()
  await expect(player.getByLabel('Private rolls')).toHaveCount(0)

  await rollD20(player)
  await expect(dm.getByTestId('table-roll')).toContainText('Player')
  await expect(dm.getByTestId('roll-toasts')).toContainText('1d20')

  // The DM starts private: the first roll never reaches the player.
  await rollD20(dm)
  await expect(dm.getByTestId('table-roll').first()).toContainText('Private')
  expect(rolls(table, dm)).toHaveLength(0)
  await expect(player.getByTestId('table-roll')).toHaveCount(1)

  await privateSwitch.uncheck()
  await expect(dm.getByText('Everyone in the session sees your rolls.')).toBeVisible()
  await rollD20(dm)
  await expect(player.getByTestId('table-roll')).toHaveCount(2)
  await expect(player.getByTestId('table-roll').first()).toContainText('DM')
  expect(rolls(table, dm)).toHaveLength(1)

  await privateSwitch.check()
  await rollD20(dm)
  await rollD20(dm)
  await expect(dm.getByTestId('table-roll').first()).toContainText('Private')
  // A later public roll arrives, so nothing was merely still on its way.
  await privateSwitch.uncheck()
  await rollD20(dm)
  await expect(player.getByTestId('table-roll')).toHaveCount(3)
  expect(rolls(table, dm)).toHaveLength(2)

  // A phone turned sideways still shows the DM’s roll.
  await player.setViewportSize({ width: 844, height: 390 })
  await rollD20(dm)
  await expect(player.getByTestId('table-roll')).toHaveCount(4)
  await expect(player.getByTestId('roll-toasts').locator('.roll-toast').first()).toBeInViewport()
})

test('bad messages from the channel are dropped or cut down', async ({ page }) => {
  const table = newTable()
  await openPlayer(page, table)
  await expect.poll(() => table.sockets.size).toBe(1)
  const socket = table.sockets.get(page)!
  const good = { t: 'r', id: '1', k: PLAYER, n: '<img src=x>'.repeat(20), d: true, x: 'd20', l: 'z'.repeat(500), total: 9, g: [{ l: '1d20', r: [9] }] }
  deliver(socket, { ...good, id: 'bad', total: 'lots' })
  deliver(socket, { ...good, id: 'bad2', g: 'nope' })
  deliver(socket, { ...good, id: 'bad3', k: 'not-a-member' })
  deliver(socket, good)
  await expect(page.getByTestId('table-roll')).toHaveCount(1)
  await expect(page.getByTestId('table-roll').locator('img')).toHaveCount(0)
  // The name and DM flag are the member's, whatever the message says.
  await expect(page.getByTestId('table-roll')).toContainText('Player')
  await expect(page.getByTestId('table-roll').locator('.roll-tag')).toHaveCount(0)
  expect((await page.getByTestId('table-roll').innerText()).length).toBeLessThan(140)
})

test('the demo shows shared dice, with no Supabase request', async ({ page, supabaseRequests }) => {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Try the live demo' }).click()
  await page.getByTestId('demo-player-entry').click()
  await page.getByRole('tab', { name: 'Dice' }).click()
  await rollD20(page)
  await expect(page.getByTestId('table-roll')).toHaveCount(1)
  await page.getByTestId('demo-controls-toggle').click()
  await page.getByTestId('demo-roll').click()
  await expect(page.getByTestId('table-roll')).toHaveCount(2)
  await expect(page.getByTestId('roll-toasts')).toContainText('Demo DM')
  expect(supabaseRequests).toEqual([])
})

test('tapping a die only picks it; Roll rolls and shares, Clear drops the pick', async ({ page }) => {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Try the live demo' }).click()
  await page.getByTestId('demo-player-entry').click()
  await page.getByRole('tab', { name: 'Dice' }).click()
  const pick = page.getByTestId('dice-pick')
  const roll = page.getByTestId('dice-roll')
  await expect(roll).toBeDisabled()
  await d20(page).click()
  await d20(page).click()
  await page.getByRole('button', { name: 'd6', exact: true }).click()
  await expect(pick).toContainText('2d20 + 1d6')
  await expect(page.getByTestId('table-roll')).toHaveCount(0)
  await pick.getByRole('button', { name: 'Clear' }).click()
  await expect(roll).toBeDisabled()
  await d20(page).click()
  await expect(page.getByTestId('table-roll')).toHaveCount(0)
  await roll.click()
  await expect(page.getByTestId('table-roll')).toHaveCount(1)
  await expect(page.getByTestId('table-roll')).toContainText('1d20')
  await expect(pick).toContainText('Tap dice')
  // A mixed pick rolls as one shared roll.
  await d20(page).click()
  await page.getByRole('button', { name: 'd6', exact: true }).click()
  await roll.click()
  await expect(page.getByTestId('table-roll')).toHaveCount(2)
})
