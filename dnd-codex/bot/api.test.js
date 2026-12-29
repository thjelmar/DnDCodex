import test from 'node:test'
import assert from 'node:assert/strict'
import { createApi } from './api.js'

function stub(status, body) {
  const calls = []
  const api = createApi('https://app.example.test/', 's3cret', async (url, init) => {
    calls.push({ url, init })
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
  })
  return { api, calls }
}

test('the watch list is fetched with the secret and the bot id', async () => {
  const { api, calls } = stub(200, { channels: [{ guildId: '1', channelId: '2' }] })
  assert.deepEqual(await api.watchList('9'), [{ guildId: '1', channelId: '2' }])
  assert.equal(calls[0].url, 'https://app.example.test/api/discord-links?botId=9')
  assert.equal(calls[0].init.headers.authorization, 'Bearer s3cret')
})

test('a failed watch list throws, so the last list is kept', async () => {
  await assert.rejects(stub(502, { error: 'x' }).api.watchList('9'), { status: 502 })
  await assert.rejects(stub(200, {}).api.watchList('9'))
})

test('a bad code is null; a missing endpoint or a server error throws', async () => {
  assert.equal(await stub(404, { error: 'Unknown or expired code.' }).api.link({}), null)
  await assert.rejects(stub(404, '<html>').api.link({}), { status: 404 })
  await assert.rejects(stub(502, {}).api.link({}), { status: 502 })
  assert.equal(await stub(200, { ok: true, campaign: 'Friday Heroes' }).api.link({}), 'Friday Heroes')
})
