import type { Page } from '@playwright/test'

// Shared helpers for the account-safety specs: a mocked signed-in account and raw IndexedDB access.

export const ALICE = 'aaaaaaaa-0000-4000-8000-000000000001'
export const BOB = 'bbbbbbbb-0000-4000-8000-000000000002'
const AUTH_KEY = 'sb-e2e-placeholder-auth-token'
export const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

/** Opens the app once so the database exists. */
export async function openApp(page: Page): Promise<void> {
  await page.goto('/')
  await page.waitForFunction(async () => (await indexedDB.databases()).some((d) => d.name === 'dnd-codex'))
  await page.getByRole('link', { name: 'Home' }).first().waitFor()
}

/** Signs in as `id` from the next page load on, with a session supabase-js never refreshes. */
export async function signInAs(page: Page, id: string | null): Promise<void> {
  await page.evaluate(
    ([key, uid]) => {
      if (!uid) return localStorage.removeItem(key!)
      localStorage.setItem(
        key!,
        JSON.stringify({
          access_token: 'e2e-token', refresh_token: 'e2e-refresh', token_type: 'bearer',
          expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 36000,
          user: { id: uid, aud: 'authenticated', role: 'authenticated', email: 'u@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
        }),
      )
    },
    [AUTH_KEY, id] as const,
  )
}

export async function putRows(page: Page, table: string, rows: Record<string, unknown>[]): Promise<void> {
  await page.evaluate(
    ([name, list]) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('dnd-codex')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const tx = open.result.transaction(name as string, 'readwrite')
          for (const row of list as Record<string, unknown>[]) tx.objectStore(name as string).put(row)
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error)
        }
      }),
    [table, rows] as const,
  )
}

export async function readRows(page: Page, table: string): Promise<Record<string, unknown>[]> {
  return page.evaluate(
    (name) =>
      new Promise<Record<string, unknown>[]>((resolve, reject) => {
        const open = indexedDB.open('dnd-codex')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const all = open.result.transaction(name, 'readonly').objectStore(name).getAll()
          all.onsuccess = () => resolve(all.result)
          all.onerror = () => reject(all.error)
        }
      }),
    table,
  )
}

const T = '2026-01-01T00:00:00.000Z'

export function mapRow(id: string, name: string, extra: Record<string, unknown> = {}) {
  return {
    id, name, mime: 'image/png', width: 100, height: 100, bytes: 68,
    grid: { show: true, cellPx: 50, offsetX: 0, offsetY: 0, color: '#000000' },
    createdAt: T, updatedAt: T, ...extra,
  }
}

export function campaignRow(id: string, name: string) {
  return { id, name, role: 'dm', color: '#a33', createdAt: T, updatedAt: T }
}
