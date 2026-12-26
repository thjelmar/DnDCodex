import type {
  AbilityKey, CharacterAttack, CharacterClass, CharacterFeature, CharacterItem, CharacterSheet, CharacterSpell, PlayerNote, SpellSlot,
} from '../db/types'

// T-270: what a player's app tells their Game Master about their active character.
// The snapshot is built from an explicit list of fields. Notes and backstory live in the
// note's `body` (and `description`), and the sheet's personality lines read like backstory,
// so none of those can get in by accident: a field not named here is never sent.

/** What the Game Master's read-only pop-up shows. */
export interface SharedCharacter {
  name: string
  sheet: CharacterSheet
}

const ABILITY_KEYS: readonly AbilityKey[] = ['str', 'dex', 'con', 'int', 'wis', 'cha']

/** The keys the database refuses (see migration 0061). */
export const FORBIDDEN_SNAPSHOT_KEYS = ['notes', 'backstory', 'body', 'description'] as const

/** Portraits come from the D&D Beyond import, so only its picture hosts are accepted. A
 *  picture from anywhere else would tell that server who opened the Players page. */
function portraitUrl(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  try {
    const u = new URL(v)
    const known = u.hostname === 'media-waterdeep.cursecdn.com' || /(^|\.)dndbeyond\.com$/.test(u.hostname)
    return u.protocol === 'https:' && known ? v : undefined
  } catch {
    return undefined
  }
}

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
    avatarUrl: portraitUrl(cs.avatarUrl),
  }
}

/** The snapshot for a character note, or null when it has no sheet to show. */
export function buildSharedSnapshot(note: Pick<PlayerNote, 'title' | 'characterData'> | null): SharedCharacter | null {
  if (!note || !note.characterData) return null
  // JSON round trip drops the undefined fields, so the stored snapshot stays small.
  return JSON.parse(JSON.stringify({ name: note.title || 'Character', sheet: shareableSheet(note.characterData) }))
}

// T-291: a stored snapshot is another person's data, so every part of it is checked before
// anything draws it. A missing or null part gets a default. A part of the wrong kind throws,
// and the whole sheet is skipped.

const MAX_ITEMS = 1000
const MAX_TEXT = 20000
type Obj = Record<string, unknown>
type Read<T> = (v: unknown) => T

function damaged(): never {
  throw new Error('damaged sheet')
}
const text: Read<string> = (v) => (typeof v === 'string' && v.length <= MAX_TEXT ? v : damaged())
const num: Read<number> = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : damaged())
const flag: Read<boolean> = (v) => (typeof v === 'boolean' ? v : damaged())
const obj: Read<Obj> = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : damaged())
const ability: Read<AbilityKey> = (v) => (ABILITY_KEYS.includes(v as AbilityKey) ? (v as AbilityKey) : damaged())
/** Undefined when the part is missing. */
const opt = <T>(v: unknown, read: Read<T>): T | undefined => (v === undefined || v === null ? undefined : read(v))
/** Null stays null: the sheet uses it for "not worked out". */
const nullable = <T>(v: unknown, read: Read<T>): T | null | undefined => (v === null ? null : opt(v, read))
const list = <T>(read: Read<T>): Read<T[]> => (v) => (Array.isArray(v) && v.length <= MAX_ITEMS ? v.map(read) : damaged())
const texts = list(text)

const characterClass: Read<CharacterClass> = (v) => {
  const c = obj(v)
  return { name: opt(c.name, text) ?? '', level: opt(c.level, num) ?? 0, subclass: opt(c.subclass, text) }
}
const item: Read<CharacterItem> = (v) => {
  const i = obj(v)
  return { name: opt(i.name, text) ?? '', qty: opt(i.qty, num) ?? 1, equipped: opt(i.equipped, flag) ?? false, attuned: opt(i.attuned, flag), rarity: opt(i.rarity, text), type: opt(i.type, text) }
}
const feature: Read<CharacterFeature> = (v) => {
  const f = obj(v)
  return { name: opt(f.name, text) ?? '', snippet: opt(f.snippet, text), source: opt(f.source, text), level: opt(f.level, num) }
}
const attack: Read<CharacterAttack> = (v) => {
  const a = obj(v)
  return { name: opt(a.name, text) ?? '', range: opt(a.range, text), toHit: nullable(a.toHit, num), damage: opt(a.damage, text), note: opt(a.note, text) }
}
const spell: Read<CharacterSpell> = (v) => {
  const s = obj(v)
  return { name: opt(s.name, text) ?? '', level: opt(s.level, num) ?? 0, school: opt(s.school, text), prepared: opt(s.prepared, flag), concentration: opt(s.concentration, flag), ritual: opt(s.ritual, flag), source: opt(s.source, text) }
}
const slot: Read<SpellSlot> = (v) => {
  const s = obj(v)
  return { level: num(s.level), total: num(s.total) }
}

function readSheet(v: unknown): CharacterSheet {
  const s = obj(v)
  const scores = obj(s.abilities)
  const speeds = opt(s.speeds, obj) ?? {}
  return {
    species: opt(s.species, text) ?? '',
    classes: opt(s.classes, list(characterClass)) ?? [],
    background: opt(s.background, text) ?? '',
    alignment: opt(s.alignment, text) ?? '',
    level: opt(s.level, num) ?? 0,
    xp: opt(s.xp, num),
    abilities: Object.fromEntries(ABILITY_KEYS.map((k) => [k, opt(scores[k], num) ?? 10])) as CharacterSheet['abilities'],
    saveProficiencies: opt(s.saveProficiencies, list(ability)) ?? [],
    skillProficiencies: opt(s.skillProficiencies, texts) ?? [],
    proficiencyBonus: opt(s.proficiencyBonus, num),
    ac: nullable(s.ac, num),
    maxHp: nullable(s.maxHp, num),
    currentHp: nullable(s.currentHp, num),
    tempHp: opt(s.tempHp, num),
    speeds: { walk: opt(speeds.walk, num), fly: opt(speeds.fly, num), swim: opt(speeds.swim, num), climb: opt(speeds.climb, num), burrow: opt(speeds.burrow, num) },
    senses: opt(s.senses, text),
    currency: opt(s.currency, (c) => {
      const m = obj(c)
      return { pp: opt(m.pp, num) ?? 0, gp: opt(m.gp, num) ?? 0, ep: opt(m.ep, num) ?? 0, sp: opt(m.sp, num) ?? 0, cp: opt(m.cp, num) ?? 0 }
    }),
    languages: opt(s.languages, texts),
    proficiencies: opt(s.proficiencies, (p) => {
      const m = obj(p)
      return { armor: opt(m.armor, texts) ?? [], weapons: opt(m.weapons, texts) ?? [], tools: opt(m.tools, texts) ?? [] }
    }),
    resistances: opt(s.resistances, texts),
    immunities: opt(s.immunities, texts),
    feats: opt(s.feats, texts),
    backgroundFeature: opt(s.backgroundFeature, text),
    inventory: opt(s.inventory, list(item)),
    features: opt(s.features, list(feature)),
    attacks: opt(s.attacks, list(attack)),
    spells: opt(s.spells, list(spell)),
    spellcasting: opt(s.spellcasting, (c) => {
      const m = obj(c)
      return { ability: opt(m.ability, ability), saveDc: nullable(m.saveDc, num), attackBonus: nullable(m.attackBonus, num) }
    }),
    spellSlots: opt(s.spellSlots, list(slot)),
    pactMagic: opt(s.pactMagic, list(slot)),
    avatarUrl: portraitUrl(s.avatarUrl),
  }
}

/** Reads a stored snapshot: a damaged one becomes null. */
export function parseSharedSnapshot(raw: unknown): SharedCharacter | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as { name?: unknown; sheet?: unknown }
  try {
    const sheet = readSheet(r.sheet)
    const name = typeof r.name === 'string' && r.name ? r.name.slice(0, 200) : 'Character'
    // The round trip drops the parts that are undefined, matching what was sent.
    return JSON.parse(JSON.stringify({ name, sheet }))
  } catch {
    return null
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
