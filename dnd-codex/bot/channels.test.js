import test from 'node:test'
import assert from 'node:assert/strict'
import {
  EMPTY_SENDS,
  HEARTBEAT_MS,
  createAttemptLimiter,
  pickChannel,
  removedGuilds,
  syncWatchList,
  takeSend,
} from './channels.js'

const A = { guildId: '1', channelId: '10' }
const B = { guildId: '2', channelId: '20' }
const roster = (members = [], recording = false) => ({ members, recording })
const pat = { id: '3', name: 'Pat', speaking: false }
const talking = { ...pat, speaking: true }

function watch(...list) {
  const states = new Map()
  syncWatchList(states, list)
  return states
}

test('two servers keep separate state', () => {
  const states = watch(A, B)
  const a = states.get('1/10')
  const b = states.get('2/20')
  a.speaking.add('3')
  assert.equal(b.speaking.size, 0)
  assert.equal(takeSend(a, roster([pat]), 1000, 1000), true)
  // One channel's send doesn't use up the other's turn.
  assert.equal(takeSend(b, roster([pat]), 1000, 1000), true)
})

test('a change waits for the minimum gap, then goes out', () => {
  const s = watch(A).get('1/10')
  assert.equal(takeSend(s, roster([pat]), 0, 1000), true)
  assert.equal(takeSend(s, roster([talking]), 500, 1000), false)
  assert.equal(takeSend(s, roster([talking]), 1000, 1000), true)
})

test('nothing changing: every 15 seconds while people are there', () => {
  const s = watch(A).get('1/10')
  takeSend(s, roster([pat]), 0, 1000)
  assert.equal(takeSend(s, roster([pat]), HEARTBEAT_MS - 1, 1000), false)
  assert.equal(takeSend(s, roster([pat]), HEARTBEAT_MS, 1000), true)
})

test('an emptied channel sends the empty roster three times, then stops', () => {
  const s = watch(A).get('1/10')
  takeSend(s, roster([pat]), 0, 1000)
  const sent = []
  for (let now = 2000; now < 200_000; now += 250) if (takeSend(s, roster(), now, 1000)) sent.push(now)
  assert.equal(sent.length, EMPTY_SENDS)
  assert.deepEqual(sent.map((t) => t - sent[0]), [0, HEARTBEAT_MS, 2 * HEARTBEAT_MS])
})

test('a channel that was never busy sends nothing', () => {
  const s = watch(A).get('1/10')
  assert.equal(takeSend(s, roster(), 0, 1000), false)
})

test('a request still in the air holds the next one', () => {
  const s = watch(A).get('1/10')
  s.inFlight = true
  assert.equal(takeSend(s, roster([pat]), 0, 1000), false)
})

test('the watch list keeps state for channels that stay and returns the dropped ones', () => {
  const states = watch(A, B)
  const a = states.get('1/10')
  const dropped = syncWatchList(states, [A])
  assert.equal(states.get('1/10'), a)
  assert.deepEqual(dropped.map((s) => s.channelId), ['20'])
})

test('in one server the bot stays in the first busy channel until it empties', () => {
  const second = { guildId: '1', channelId: '11' }
  const states = watch(A, second)
  const people = { 10: 0, 11: 2 }
  const humans = (s) => people[s.channelId]
  assert.equal(pickChannel(states, '1', null, humans), '11')
  people[10] = 3
  assert.equal(pickChannel(states, '1', '11', humans), '11')
  people[11] = 0
  assert.equal(pickChannel(states, '1', '11', humans), '10')
  people[10] = 0
  assert.equal(pickChannel(states, '1', '10', humans), null)
})

test('five wrong codes in ten minutes block that server only', () => {
  const limit = createAttemptLimiter()
  for (let i = 0; i < 5; i++) limit.fail('1', i)
  assert.equal(limit.blocked('1', 10), true)
  assert.equal(limit.blocked('2', 10), false)
  assert.equal(limit.blocked('1', 10 * 60_000 + 10), false)
})

test('only a server the bot left counts as removed; an unavailable one does not', () => {
  // An unavailable server (Discord outage) is still in the client's server cache.
  const cache = new Map([['1', { available: false }]])
  assert.deepEqual(removedGuilds([A, B], (id) => cache.has(id)), ['2'])
})
