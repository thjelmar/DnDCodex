import { test, expect } from '@playwright/test'
import { buildSharedSnapshot, parseSharedSnapshot } from '../src/lib/sharedCharacter'
import type { CharacterSheet } from '../src/db/types'

// T-291: a received character sheet is checked in full before the Players page draws it.

const full: CharacterSheet = {
  species: 'Half-elf', classes: [{ name: 'Rogue', level: 3, subclass: 'Thief' }], background: 'Criminal', alignment: 'CN', level: 3, xp: 900,
  abilities: { str: 8, dex: 16, con: 12, int: 10, wis: 12, cha: 14 },
  saveProficiencies: ['dex'], skillProficiencies: ['Stealth'], proficiencyBonus: 2, ac: null, maxHp: 22, currentHp: 20, tempHp: 0,
  speeds: { walk: 30 }, senses: 'Darkvision 60 ft.', currency: { pp: 0, gp: 120, ep: 0, sp: 0, cp: 0 },
  languages: ['Common'], proficiencies: { armor: ['Light'], weapons: [], tools: [] }, resistances: [], immunities: [], feats: ['Lucky'],
  backgroundFeature: 'Contact', inventory: [{ name: 'Rope', qty: 1, equipped: false, attuned: false, rarity: 'Common', type: 'Gear' }],
  features: [{ name: 'Sneak Attack', snippet: 'Extra damage.', source: 'Rogue', level: 1 }],
  attacks: [{ name: 'Dagger', range: 'Melee', toHit: 5, damage: '1d4 + 3 piercing', note: 'Finesse' }],
  spells: [{ name: 'Light', level: 0, school: 'Evocation', prepared: true, concentration: false, ritual: false, source: 'Feat' }],
  spellcasting: { ability: 'cha', saveDc: 12, attackBonus: 4 }, spellSlots: [{ level: 1, total: 2 }], pactMagic: [{ level: 1, total: 1 }],
  avatarUrl: 'https://www.dndbeyond.com/avatars/1/2/portrait.jpeg',
}
const parse = (sheet: unknown) => parseSharedSnapshot({ name: 'Vara', sheet })

test('a complete sheet arrives unchanged', () => {
  const sent = buildSharedSnapshot({ title: 'Vara', characterData: full })
  expect(parseSharedSnapshot(sent)).toEqual(sent)
  expect(sent!.sheet).toEqual(full)
})

test('missing or empty parts get defaults', () => {
  const c = parse({ abilities: { str: 14 }, ac: null, speeds: null, inventory: null })
  expect(c!.sheet.abilities).toMatchObject({ str: 14, dex: 10 })
  expect(c!.sheet.classes).toEqual([])
  expect(c!.sheet.speeds).toEqual({})
  expect(c!.sheet.inventory).toBeUndefined()
})

test('a damaged part anywhere skips the sheet', () => {
  const damaged: Record<string, unknown>[] = [
    { classes: 'Rogue' }, { classes: [null] }, { classes: [{ name: {}, level: 1 }] }, { species: {} },
    { abilities: { ...full.abilities, dex: {} } }, { saveProficiencies: 'dex' }, { skillProficiencies: {} },
    { speeds: 30 }, { senses: {} }, { languages: 'Common' }, { feats: [{}] }, { proficiencies: { armor: 'Light' } },
    { inventory: {} }, { inventory: [null] }, { features: [{ name: 5 }] }, { attacks: [{ name: 'x', damage: {} }] },
    { spells: [null] }, { spells: [{ name: 'x', level: {} }] }, { spellcasting: { ability: 3 } }, { spellSlots: {} },
    { pactMagic: [1] }, { currency: 'lots' }, { maxHp: {} }, { inventory: Array(5000).fill({ name: 'x', qty: 1, equipped: false }) },
  ]
  for (const part of damaged) expect(parse({ ...full, ...part }), JSON.stringify(part).slice(0, 80)).toBeNull()
})

test('only D&D Beyond portraits are kept', () => {
  for (const url of ['https://pictures.example.test/p.png', 'http://www.dndbeyond.com/a.png', 'https://dndbeyond.com.example.test/a.png', 'javascript:alert(1)', 'data:image/png;base64,AA==', 5, {}]) {
    const c = parse({ ...full, avatarUrl: url })
    expect(c, String(url)).not.toBeNull()
    expect(c!.sheet.avatarUrl, String(url)).toBeUndefined()
  }
  expect(parse({ ...full, avatarUrl: 'https://media-waterdeep.cursecdn.com/avatars/1/2/p.jpeg' })!.sheet.avatarUrl).toBeTruthy()
})
