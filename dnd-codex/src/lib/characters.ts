import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { updatePlayerNote } from '../db/repo'
import { isTokenIcon } from './tokenIcons'
import type { PlayerNote } from '../db/types'

// T-138: a player's characters. They are `PlayerNote` records with
// section === 'character'; the portrait (`imageId`), a picked token icon
// (`tokenIcon`) and the active marker (`isActive`) are optional fields on the note,
// so notes written before this change keep working with no migration.

/** Active character first, then in the order they were created, so adding or editing
 *  another character never moves the starred one. */
export function sortCharacters(notes: PlayerNote[]): PlayerNote[] {
  return notes.slice().sort((a, b) => {
    if (!!a.isActive !== !!b.isActive) return a.isActive ? -1 : 1
    return (a.createdAt || '').localeCompare(b.createdAt || '')
  })
}

/** The character live sessions use: the one marked active, else the first one created
 *  (so a lone character is active with no setup). */
export function activeCharacter(notes: PlayerNote[]): PlayerNote | null {
  return sortCharacters(notes)[0] ?? null
}

/** Mark one character active and clear the flag on the others (a star on the list). */
export async function setActiveCharacter(campaignId: string, id: string): Promise<void> {
  const all = await db.playerNotes.where('campaignId').equals(campaignId).filter((n) => n.section === 'character').toArray()
  for (const n of all) {
    const want = n.id === id
    if (!!n.isActive !== want) await updatePlayerNote(n.id, { isActive: want })
  }
}

/** What a player's own token wears. First match wins: a picked icon, then the
 *  portrait, then nothing (the board falls back to its automatic icon or initials).
 *  Same order as `tokenImageId` for NPCs in `npcTokenArt.ts`. */
export function characterTokenArt(c: Pick<PlayerNote, 'imageId' | 'tokenIcon'> | null | undefined): {
  tokenIcon: string | null
  imageId: string | null
} {
  if (!c) return { tokenIcon: null, imageId: null }
  if (isTokenIcon(c.tokenIcon)) return { tokenIcon: c.tokenIcon, imageId: null }
  return { tokenIcon: null, imageId: c.imageId ?? null }
}

/** Token art for the player's own token on this device: the active character of the
 *  local campaign linked to this live campaign, with the portrait's data URL. */
export function useMyTokenArt(linkedCampaignId: string): { tokenIcon: string | null; dataUrl: string | null } {
  return (
    useLiveQuery(async () => {
      const camp = await db.campaigns.filter((c) => c.linkedCampaignId === linkedCampaignId).first()
      if (!camp) return { tokenIcon: null, dataUrl: null }
      const notes = await db.playerNotes.where('campaignId').equals(camp.id).filter((n) => n.section === 'character').toArray()
      const art = characterTokenArt(activeCharacter(notes))
      const img = art.imageId ? await db.images.get(art.imageId) : undefined
      return { tokenIcon: art.tokenIcon, dataUrl: img?.dataUrl ?? null }
    }, [linkedCampaignId]) ?? { tokenIcon: null, dataUrl: null }
  )
}
