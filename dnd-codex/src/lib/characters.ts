import type { PlayerNote } from '../db/types'
import { totalLevel } from '../components/CharacterSheet'
import { npcTokenIcon } from './tokenIcons'

// A player's characters (T-138) are the `section: 'character'` notes of a campaign.
// These helpers are shared by the Characters page, the live Me tab and the Join form.

/** The character a live session uses: the one marked active, else the one created first
 *  (a stable pick, so editing another character never changes who is active). */
export function pickActiveCharacter(notes: PlayerNote[]): PlayerNote | null {
  const chars = notes.filter((n) => n.section === 'character')
  if (chars.length === 0) return null
  const marked = chars.find((n) => n.active)
  if (marked) return marked
  return [...chars].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0]
}

/** Characters with the active one first, then by name. */
export function sortCharacters(notes: PlayerNote[]): PlayerNote[] {
  const active = pickActiveCharacter(notes)
  return notes
    .filter((n) => n.section === 'character')
    .sort((a, b) => (a.id === active?.id ? -1 : b.id === active?.id ? 1 : (a.title || '').localeCompare(b.title || '')))
}

/** "Half-elf Rogue 3", or an empty string when there is no sheet yet. */
export function characterSubtitle(n: Pick<PlayerNote, 'characterData'>): string {
  const cs = n.characterData
  if (!cs) return ''
  const classes = (cs.classes ?? []).map((c) => `${c.name} ${c.level}`.trim()).join(' / ')
  return [cs.species, classes].filter(Boolean).join(' ') || (cs.classes?.length || cs.level ? `Level ${totalLevel(cs)}` : '')
}

/** "HP 22/22 · AC 14", the line under a list row. */
export function characterVitals(n: Pick<PlayerNote, 'characterData'>): string {
  const cs = n.characterData
  if (!cs) return ''
  const parts: string[] = []
  if (cs.maxHp != null) parts.push(`HP ${cs.currentHp ?? cs.maxHp}/${cs.maxHp}`)
  if (cs.ac != null) parts.push(`AC ${cs.ac}`)
  return parts.join(' · ')
}

/** The token icon a character gets when none was picked: a keyword pick on the class and species. */
export function characterAutoIcon(n: Pick<PlayerNote, 'title' | 'tokenIcon' | 'characterData'>): string | null {
  const cs = n.characterData
  return npcTokenIcon({
    name: n.title,
    role: (cs?.classes ?? []).map((c) => c.name).join(' '),
    race: cs?.species ?? '',
    tokenIcon: n.tokenIcon,
  })
}
