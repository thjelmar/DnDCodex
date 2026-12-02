import { test, expect } from '@playwright/test'
import {
  BACKUP_REMINDER_DAYS,
  FIRST_LOCAL_DATA_KEY,
  LAST_EXPORT_KEY,
  REMINDER_DISMISSED_KEY,
  REMINDER_SNOOZE_DAYS,
  getPersistState,
  markExported,
  markReminderDismissed,
  noteLocalData,
  readReminderMemory,
  requestPersist,
  shouldShowBackupReminder,
  type KeyValueStore,
  type ReminderInput,
} from '../src/lib/storagePersist'

// Security H6 (T-158): the persistent-storage helper and the backup reminder rule.
// Pure logic, no browser: the storage APIs are passed in.

const DAY = 24 * 60 * 60 * 1000
const NOW = 1_800_000_000_000

function fakeStore(init: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } {
  const data = { ...init }
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = v
    },
  }
}

test.describe('requestPersist / getPersistState', () => {
  test('granted: asks once and reports persisted', async () => {
    let asked = 0
    const api = { persisted: async () => false, persist: async () => (asked++, true) }
    expect(await requestPersist(api)).toBe('persisted')
    expect(asked).toBe(1)
  })

  test('already persisted: does not ask again', async () => {
    let asked = 0
    const api = { persisted: async () => true, persist: async () => (asked++, true) }
    expect(await requestPersist(api)).toBe('persisted')
    expect(asked).toBe(0)
  })

  test('denied: reports not-persisted', async () => {
    const api = { persisted: async () => false, persist: async () => false }
    expect(await requestPersist(api)).toBe('not-persisted')
    expect(await getPersistState(api)).toBe('not-persisted')
  })

  test('unsupported: no storage manager, or no persist methods', async () => {
    expect(await requestPersist(undefined)).toBe('unsupported')
    expect(await requestPersist({})).toBe('unsupported')
    expect(await requestPersist({ persisted: async () => false })).toBe('unsupported')
    expect(await getPersistState(undefined)).toBe('unsupported')
  })

  test('a throwing or rejecting API never throws out of the helper', async () => {
    const rejects = { persisted: async () => false, persist: () => Promise.reject(new Error('nope')) }
    expect(await requestPersist(rejects)).toBe('unsupported')
    const throws = {
      persisted: () => {
        throw new Error('SecurityError')
      },
      persist: async () => true,
    }
    expect(await requestPersist(throws)).toBe('unsupported')
    expect(await getPersistState(throws)).toBe('unsupported')
  })
})

test.describe('reminder memory (localStorage)', () => {
  test('marks and reads back export, dismissal, and first-data times', () => {
    const store = fakeStore()
    markExported(NOW - 3 * DAY, store)
    markReminderDismissed(NOW - DAY, store)
    noteLocalData(NOW - 10 * DAY, store)
    noteLocalData(NOW, store) // keeps the earliest
    expect(readReminderMemory(store)).toEqual({
      lastExportAt: NOW - 3 * DAY,
      dismissedAt: NOW - DAY,
      firstLocalDataAt: NOW - 10 * DAY,
    })
  })

  test('garbage values read as unset, and a blocked store never throws', () => {
    const store = fakeStore({ [LAST_EXPORT_KEY]: 'abc', [REMINDER_DISMISSED_KEY]: '-5', [FIRST_LOCAL_DATA_KEY]: '' })
    expect(readReminderMemory(store)).toEqual({ lastExportAt: null, dismissedAt: null, firstLocalDataAt: null })
    const blocked: KeyValueStore = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }
    expect(() => markExported(NOW, blocked)).not.toThrow()
    expect(() => noteLocalData(NOW, blocked)).not.toThrow()
    expect(readReminderMemory(blocked).lastExportAt).toBeNull()
  })
})

test.describe('shouldShowBackupReminder', () => {
  const base: ReminderInput = {
    persist: 'not-persisted',
    localOnlyCampaigns: 1,
    lastExportAt: null,
    dismissedAt: null,
    firstLocalDataAt: NOW,
    now: NOW,
  }
  const show = (patch: Partial<ReminderInput>) => shouldShowBackupReminder({ ...base, ...patch })

  test('no local-only campaigns: never shows', () => {
    expect(show({ localOnlyCampaigns: 0 })).toBe(false)
    expect(show({ localOnlyCampaigns: 0, persist: 'unsupported' })).toBe(false)
  })

  test('denied or unsupported with no backup: shows right away', () => {
    expect(show({ persist: 'not-persisted' })).toBe(true)
    expect(show({ persist: 'unsupported' })).toBe(true)
  })

  test('denied, but a recent backup exists: stays quiet until it is 14 days old', () => {
    expect(show({ lastExportAt: NOW - 2 * DAY })).toBe(false)
    expect(show({ lastExportAt: NOW - (BACKUP_REMINDER_DAYS * DAY - 1) })).toBe(false)
    expect(show({ lastExportAt: NOW - BACKUP_REMINDER_DAYS * DAY })).toBe(true)
  })

  test('persisted with no backup: waits out the grace period after the first campaign', () => {
    expect(show({ persist: 'persisted', firstLocalDataAt: NOW - 3 * DAY })).toBe(false)
    expect(show({ persist: 'persisted', firstLocalDataAt: null })).toBe(false)
    expect(show({ persist: 'persisted', firstLocalDataAt: NOW - BACKUP_REMINDER_DAYS * DAY })).toBe(true)
  })

  test('persisted: shows once the newest backup is 14 days old', () => {
    expect(show({ persist: 'persisted', lastExportAt: NOW - 13 * DAY })).toBe(false)
    expect(show({ persist: 'persisted', lastExportAt: NOW - 15 * DAY })).toBe(true)
  })

  test('dismissed: snoozes for 7 days, then shows again', () => {
    expect(show({ dismissedAt: NOW - DAY })).toBe(false)
    expect(show({ dismissedAt: NOW - (REMINDER_SNOOZE_DAYS * DAY - 1) })).toBe(false)
    expect(show({ dismissedAt: NOW - REMINDER_SNOOZE_DAYS * DAY })).toBe(true)
  })
})
