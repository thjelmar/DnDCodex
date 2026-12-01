import { test, expect } from '@playwright/test'
import { toAppNotification, UNKNOWN_SENDER, type NotificationRow } from '../src/lib/notificationRow'

// Security N1: the bell's sender and campaign names come from the database
// (actor_id profile, campaign row), never from the sender-written payload.

const row = (over: Partial<NotificationRow> = {}): NotificationRow => ({
  id: 'n1',
  campaign_id: 'c1',
  actor_id: 'p1',
  type: 'session_suggested',
  payload: { date: '2026-12-05', actorName: 'The GM', campaignName: 'Fake Campaign' },
  read_at: null,
  created_at: '2026-12-01T00:00:00Z',
  ...over,
})

test('sender and campaign names come from the joined rows, not the payload', () => {
  const n = toAppNotification(row({ actor: { display_name: 'Pat Player' }, campaign: { name: 'Camp One' } }))
  expect(n.actorName).toBe('Pat Player')
  expect(n.campaignName).toBe('Camp One')
  expect(n.payload.date).toBe('2026-12-05')
})

test('embedded rows given as one-item arrays work too', () => {
  const n = toAppNotification(row({ actor: [{ display_name: 'Pat Player' }], campaign: [{ name: 'Camp One' }] }))
  expect(n.actorName).toBe('Pat Player')
  expect(n.campaignName).toBe('Camp One')
})

test('an unreadable or missing actor profile falls back to a neutral label', () => {
  expect(toAppNotification(row({ actor: null })).actorName).toBe(UNKNOWN_SENDER)
  expect(toAppNotification(row({ actor: { display_name: '  ' } })).actorName).toBe(UNKNOWN_SENDER)
  expect(toAppNotification(row({ actor_id: null, actor: { display_name: 'X' } })).actorName).toBe(UNKNOWN_SENDER)
})

test('payload campaign name is ignored except on service-role reminders', () => {
  expect(toAppNotification(row({ campaign: null })).campaignName).toBe('')
  const reminder = row({ type: 'session_reminder', actor_id: null, campaign: null, payload: { campaignName: 'Camp One' } })
  expect(toAppNotification(reminder).campaignName).toBe('Camp One')
  expect(toAppNotification({ ...reminder, campaign: { name: 'Real Name' } }).campaignName).toBe('Real Name')
})
