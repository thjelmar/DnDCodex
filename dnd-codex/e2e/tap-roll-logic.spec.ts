import { test, expect } from './fixtures'
import type { RollMsg } from '../src/lib/diceMsg'
import { connectTable, getTable, setPrivateRolls } from '../src/lib/tableDice'
import {
  getTapState, parseDamage, parseMonsterAttack, parseSkillBonuses, rollD20, rollDamage, setTapMode,
} from '../src/lib/tapRoll'

// The pure parts of tap to roll (T-267), run without a browser page.

test.describe('parseDamage', () => {
  test('reads dice and flat numbers, and drops the damage type', () => {
    expect(parseDamage('1d12 + 6 slashing')).toBe('1d12+6')
    expect(parseDamage('2d6+3')).toBe('2d6+3')
    expect(parseDamage('1d8 + 4 piercing + 2d6 fire')).toBe('1d8+4+2d6')
    expect(parseDamage('1d4 - 1 bludgeoning')).toBe('1d4-1')
    expect(parseDamage('d6')).toBe('d6')
  })

  test('leaves free text, flat damage and odd shapes not tappable', () => {
    for (const bad of ['', '—', 'varies', '5 piercing', 'see notes', '1d8 (30/120)', '1d6 plus 3 x 2', undefined, null]) {
      expect(parseDamage(bad), String(bad)).toBeNull()
    }
  })
})

test.describe('parseMonsterAttack', () => {
  test('reads the older format', () => {
    expect(
      parseMonsterAttack('Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 9 (1d10 + 4) piercing damage.'),
    ).toEqual({ toHit: 5, damage: '1d10+4' })
  })

  test('reads the newer format, and a negative bonus', () => {
    expect(parseMonsterAttack('Melee Attack Roll: +7, reach 10 ft. Hit: 13 (2d8 + 4) Slashing damage.')).toEqual({ toHit: 7, damage: '2d8+4' })
    expect(parseMonsterAttack('Ranged Weapon Attack: -1 to hit. Hit: 1 (1d4 - 1) piercing damage.')).toEqual({ toHit: -1, damage: '1d4-1' })
  })

  test('adds extra damage in the same sentence, and ignores later sentences', () => {
    expect(
      parseMonsterAttack('Melee Weapon Attack: +6 to hit. Hit: 7 (1d8 + 3) piercing damage plus 7 (2d6) poison damage. The target must make a DC 11 save or take 3 (1d6) more.'),
    ).toEqual({ toHit: 6, damage: '1d8+3+2d6' })
  })

  test('returns nothing for text without an attack, and half of one when only half is there', () => {
    expect(parseMonsterAttack('The goblin can take the Disengage action as a bonus action.')).toEqual({ toHit: null, damage: null })
    expect(parseMonsterAttack('Melee Weapon Attack: +4 to hit. Hit: 3 piercing damage.')).toEqual({ toHit: 4, damage: null })
    expect(parseMonsterAttack(undefined)).toEqual({ toHit: null, damage: null })
  })
})

test.describe('parseSkillBonuses', () => {
  test('reads a skills line', () => {
    expect(parseSkillBonuses('Perception +5, Stealth +4')).toEqual([{ name: 'Perception', bonus: 5 }, { name: 'Stealth', bonus: 4 }])
    expect(parseSkillBonuses('Sleight of Hand +7; Arcana -1')).toEqual([{ name: 'Sleight of Hand', bonus: 7 }, { name: 'Arcana', bonus: -1 }])
  })

  test('reads nothing when any piece is unclear', () => {
    expect(parseSkillBonuses('Perception +5, and more')).toEqual([])
    expect(parseSkillBonuses('')).toEqual([])
  })
})

test.describe('rolling', () => {
  const realRandom = Math.random
  const stops: (() => void)[] = []
  let n = 0
  test.afterEach(() => {
    Math.random = realRandom
    stops.splice(0).forEach((s) => s())
    setTapMode('normal')
  })
  function connect(isDm = false) {
    const sent: RollMsg[] = []
    stops.push(connectTable({ key: `tap${n++}`, userId: 'me', name: 'Ann', isDm, send: (m) => (sent.push(m), true) }))
    return sent
  }

  test('a check adds its bonus to the d20, and outside a live session nothing is sent', () => {
    Math.random = () => 0.5 // every die lands on the middle face: d20 = 11
    const r = rollD20('Perception', 5)
    expect(r.total).toBe(16)
    expect(getTable().connected).toBe(false)
    expect(getTapState().last?.label).toBe('Perception')
    expect(rollD20('Stealth', -2).total).toBe(9)
  })

  test('advantage and disadvantage roll two dice, keep one, and apply to one roll only', () => {
    const faces = [4, 17]
    let i = 0
    Math.random = () => (faces[i++ % 2] - 1) / 20 + 0.001
    setTapMode('advantage')
    const adv = rollD20('Longsword hit', 7)
    expect(adv.terms[0].rolls).toEqual([4, 17])
    expect(adv.total).toBe(24)
    expect(getTapState().mode).toBe('normal')
    setTapMode('disadvantage')
    expect(rollD20('Longsword hit', 7).total).toBe(11)
    expect(rollD20('Longsword hit', 7).terms[0].rolls).toHaveLength(1)
  })

  test('damage rolls its dice and flat bonus, and rejects what it cannot roll', () => {
    Math.random = () => 0.5 // 1d10 = 6
    expect(rollDamage('Bite damage', '1d10+4')!.total).toBe(10)
    expect(rollDamage('Bad', 'nonsense')).toBeNull()
  })

  test('in a live session a tap is shared with its label, and a private roll is not sent', () => {
    const sent = connect(true)
    setPrivateRolls(false)
    Math.random = () => 0.5
    rollD20('DEX save', 5)
    rollDamage('Rapier damage', '1d8+3')
    expect(sent.map((m) => [m.l, m.total])).toEqual([['DEX save', 16], ['Rapier damage', 8]])
    expect(getTapState().last?.private).toBe(false)

    setPrivateRolls(true)
    rollD20('Stealth', 5)
    expect(sent).toHaveLength(2)
    expect(getTapState().last?.private).toBe(true)
    expect(getTable().rolls[0].state).toBe('private')
  })
})
