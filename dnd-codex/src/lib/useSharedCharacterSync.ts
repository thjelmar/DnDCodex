import { useEffect, useRef } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useAuth } from '../auth/AuthProvider'
import { isDemo } from './demo'
import { pickActiveCharacter } from './characters'
import { buildSharedSnapshot } from './sharedCharacter'
import { deleteSharedCharacter, upsertSharedCharacter } from '../auth/sharedCharacters'

const DEBOUNCE_MS = 2500

/**
 * T-270: while a player is signed in, keeps their Game Master's copy of their active
 * character up to date. One row per joined campaign. Solo, demo and signed-out users send
 * nothing. Mount once, in the app shell.
 */
export function useSharedCharacterSync() {
  const { user } = useAuth()
  const userId = user?.id ?? null
  // campaign id (cloud) -> { character id, snapshot JSON } last sent, so unchanged edits send nothing.
  const sent = useRef(new Map<string, string>())
  const timer = useRef<number | undefined>(undefined)

  const state = useLiveQuery(async () => {
    const joined = await db.campaigns.filter((c) => c.role === 'player' && !!c.linkedCampaignId && !c.archived).toArray()
    const out: { cloudId: string; note: Awaited<ReturnType<typeof pickOne>> }[] = []
    for (const c of joined) {
      out.push({ cloudId: c.linkedCampaignId!, note: await pickOne(c.id) })
    }
    return out
  }, [])

  useEffect(() => {
    if (!userId || isDemo() || !state) return
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      const live = new Set<string>()
      for (const { cloudId, note } of state) {
        live.add(cloudId)
        const snap = buildSharedSnapshot(note)
        const key = note && snap ? `${note.id}|${JSON.stringify(snap)}` : ''
        if (sent.current.get(cloudId) === key) continue
        const done = snap && note ? upsertSharedCharacter(cloudId, userId, note.id, snap) : deleteSharedCharacter(cloudId, userId)
        void done.then((ok) => {
          if (ok) sent.current.set(cloudId, key)
        })
      }
      // Left a campaign (or it was archived) since we last sent: take our row away.
      for (const cloudId of [...sent.current.keys()]) {
        if (live.has(cloudId)) continue
        sent.current.delete(cloudId)
        void deleteSharedCharacter(cloudId, userId)
      }
    }, DEBOUNCE_MS)
    return () => window.clearTimeout(timer.current)
  }, [state, userId])
}

async function pickOne(localCampaignId: string) {
  const notes = await db.playerNotes.where('campaignId').equals(localCampaignId).filter((n) => n.section === 'character').toArray()
  return pickActiveCharacter(notes)
}
