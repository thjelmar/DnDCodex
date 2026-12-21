import type { CharacterSheet, PlayerNote } from '../db/types'

// T-270: what a player's app tells their Game Master about their active character.
// The snapshot is built from an explicit list of fields. Notes and backstory live in the
// note's `body` (and `description`), and the sheet's personality lines read like backstory,
// so none of those can get in by accident: a field not named here is never sent.

/** What the Game Master's read-only pop-up shows. */
export interface SharedCharacter {
  name: string
  sheet: CharacterSheet
}

/** The keys the database refuses (see migration 0061). */
export const FORBIDDEN_SNAPSHOT_KEYS = ['notes', 'backstory', 'body', 'description'] as const

/** The sheet fields the Game Master may see, spelled out one by one. */
export function shareableSheet(cs: CharacterSheet): CharacterSheet {
  return {
    species: cs.species,
    classes: (cs.classes ?? []).map((c) => ({ name: c.name, level: c.level, ...(c.subclass ? { subclass: c.subclass } : {}) })),
    background: cs.background,
    alignment: cs.alignment,
    level: cs.level,
    xp: cs.xp,
    abilities: cs.abilities,
    saveProficiencies: cs.saveProficiencies ?? [],
    skillProficiencies: cs.skillProficiencies ?? [],
    proficiencyBonus: cs.proficiencyBonus,
    ac: cs.ac,
    maxHp: cs.maxHp,
    currentHp: cs.currentHp,
    tempHp: cs.tempHp,
    speeds: cs.speeds ?? {},
    senses: cs.senses,
    currency: cs.currency,
    languages: cs.languages,
    proficiencies: cs.proficiencies,
    resistances: cs.resistances,
    immunities: cs.immunities,
    feats: cs.feats,
    backgroundFeature: cs.backgroundFeature,
    inventory: cs.inventory,
    features: cs.features,
    attacks: cs.attacks,
    spells: cs.spells,
    spellcasting: cs.spellcasting,
    spellSlots: cs.spellSlots,
    pactMagic: cs.pactMagic,
    avatarUrl: cs.avatarUrl && /^https?:\/\//.test(cs.avatarUrl) ? cs.avatarUrl : undefined,
  }
}

/** The snapshot for a character note, or null when it has no sheet to show. */
export function buildSharedSnapshot(note: Pick<PlayerNote, 'title' | 'characterData'> | null): SharedCharacter | null {
  if (!note || !note.characterData) return null
  // JSON round trip drops the undefined fields, so the stored snapshot stays small.
  return JSON.parse(JSON.stringify({ name: note.title || 'Character', sheet: shareableSheet(note.characterData) }))
}

/** Reads a stored snapshot defensively: anything that isn't a sheet becomes null. */
export function parseSharedSnapshot(raw: unknown): SharedCharacter | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as { name?: unknown; sheet?: unknown }
  const s = r.sheet as Partial<CharacterSheet> | undefined
  if (!s || typeof s !== 'object' || !s.abilities || typeof s.abilities !== 'object') return null
  return {
    name: typeof r.name === 'string' && r.name ? r.name : 'Character',
    sheet: { ...(s as CharacterSheet), classes: s.classes ?? [], speeds: s.speeds ?? {}, saveProficiencies: s.saveProficiencies ?? [], skillProficiencies: s.skillProficiencies ?? [] },
  }
}

/** "Rogue 3" for the card: the classes with levels, else "Level 3". */
export function sharedClassLine(c: SharedCharacter): string {
  const cs = c.sheet
  const classes = (cs.classes ?? []).map((k) => `${k.name} ${k.level}`.trim()).filter(Boolean).join(' / ')
  if (classes) return classes
  const level = cs.level || (cs.classes ?? []).reduce((n, k) => n + (k.level || 0), 0)
  return level ? `Level ${level}` : ''
}
