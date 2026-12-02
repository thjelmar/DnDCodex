import { test, expect } from '@playwright/test'
import { acceptRoster, voiceRosterSubscription, voiceRosterTopic, VOICE_CHANNEL_CONFIG } from '../src/lib/voiceRoster'

// Security audit 2, N2: useVoiceRoster subscribes to the campaign's PRIVATE channel
// "voice:<campaign id>" (not the old public "voice:<Discord channel id>"), only when it
// can (signed in, backend configured, a linked channel), and never in the demo.
// The in-browser demo check is e2e/demo-isolation.spec.ts (run mode and player session).

const CAMPAIGN = 'aaaaaaaa-0000-4000-8000-000000000001'
const CHANNEL = '222222222222222222'
const ready = { demo: false, backend: true, signedIn: true }

test('the topic is keyed on the campaign, and the channel is private', () => {
  expect(voiceRosterTopic(CAMPAIGN)).toBe(`voice:${CAMPAIGN}`)
  expect(VOICE_CHANNEL_CONFIG).toEqual({ private: true })
  const sub = voiceRosterSubscription(CAMPAIGN, CHANNEL, ready)
  expect(sub).toEqual({ topic: `voice:${CAMPAIGN}`, config: { private: true } })
  // Never the Discord channel id.
  expect(sub!.topic).not.toContain(CHANNEL)
})

test('the demo never subscribes, even with everything else in place', () => {
  expect(voiceRosterSubscription(CAMPAIGN, CHANNEL, { ...ready, demo: true })).toBeNull()
})

test('no subscription without a backend, a session, a campaign, or a linked channel', () => {
  expect(voiceRosterSubscription(CAMPAIGN, CHANNEL, { ...ready, backend: false })).toBeNull()
  expect(voiceRosterSubscription(CAMPAIGN, CHANNEL, { ...ready, signedIn: false })).toBeNull()
  expect(voiceRosterSubscription(null, CHANNEL, ready)).toBeNull()
  expect(voiceRosterSubscription(CAMPAIGN, null, ready)).toBeNull()
  expect(voiceRosterSubscription(CAMPAIGN, '', ready)).toBeNull()
})

test('only a roster for the linked Discord channel is shown', () => {
  const good = { channelId: CHANNEL, members: [{ id: '3', name: 'Pat' }], recording: true, updatedAt: 'x' }
  expect(acceptRoster(good, CHANNEL)).toEqual(good)
  expect(acceptRoster({ ...good, channelId: '999' }, CHANNEL)).toBeNull()
  expect(acceptRoster({ ...good, members: 'nope' }, CHANNEL)).toBeNull()
  expect(acceptRoster(null, CHANNEL)).toBeNull()
  expect(acceptRoster({ ...good, recording: 'yes' }, CHANNEL)!.recording).toBe(false)
})
