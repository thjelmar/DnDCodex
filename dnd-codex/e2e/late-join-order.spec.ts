import { test, expect } from '@playwright/test'
import { addLateJoiner, emptyCombat, makeCombatant, sortByInitiative, type CombatState } from '../src/lib/combat'

// A player who joins after combat started (T-135): round 1 sorts them in and lets them take the
// active turn when they outrank the current actor; round 2 and later only slot them in.

const mk = (name: string, initiative: number, dexMod = 0, extra: object = {}) =>
  makeCombatant({ name, initiative, dexMod, isPC: true, ...extra })

function running(round: number, turnName: string, ...rows: ReturnType<typeof mk>[]): CombatState {
  const combatants = sortByInitiative(rows)
  return { ...emptyCombat(), active: true, round, combatants, turnIndex: combatants.findIndex((c) => c.name === turnName) }
}
const names = (s: CombatState) => s.combatants.map((c) => c.name)
const actor = (s: CombatState) => s.combatants[s.turnIndex].name

test.describe('late joiner in round 1', () => {
  test('nobody has acted: a newcomer with the highest roll takes the first turn', () => {
    const s = running(1, 'Goblin', mk('Goblin', 15), mk('Corin', 12), mk('Boss', 9))
    const next = addLateJoiner(s, mk('Thalia', 20))
    expect(names(next)).toEqual(['Thalia', 'Goblin', 'Corin', 'Boss'])
    expect(actor(next)).toBe('Thalia')
  })

  test('a newcomer above the current actor takes the turn, and the actor goes next', () => {
    const s = running(1, 'Corin', mk('Goblin', 15), mk('Corin', 12), mk('Boss', 9))
    const next = addLateJoiner(s, mk('Thalia', 13))
    expect(names(next)).toEqual(['Goblin', 'Thalia', 'Corin', 'Boss'])
    expect(actor(next)).toBe('Thalia')
  })

  test('a newcomer below the current actor waits for their slot', () => {
    const s = running(1, 'Goblin', mk('Goblin', 15), mk('Corin', 12), mk('Boss', 9))
    const next = addLateJoiner(s, mk('Thalia', 10))
    expect(names(next)).toEqual(['Goblin', 'Corin', 'Thalia', 'Boss'])
    expect(actor(next)).toBe('Goblin')
  })

  test('a newcomer who outranks someone who already acted does not give them a second turn', () => {
    // Goblin acted; Corin is up. Thalia (25) outranks both. Her slot has passed, so the pointer stays on Corin.
    const s = running(1, 'Corin', mk('Goblin', 15), mk('Corin', 12))
    const next = addLateJoiner(s, mk('Thalia', 25))
    expect(names(next)).toEqual(['Thalia', 'Goblin', 'Corin'])
    expect(actor(next)).toBe('Corin')
    expect(next.round).toBe(1)
  })

  test('a newcomer between the combatants who acted and the current actor takes the turn', () => {
    const s = running(1, 'Boss', mk('Goblin', 15), mk('Corin', 12), mk('Boss', 9))
    // Goblin and Corin acted. Thalia (10) ranks below both and above Boss.
    expect(actor(addLateJoiner(s, mk('Thalia', 10)))).toBe('Thalia')
    // Thalia (13) outranks Corin, who acted: pointer stays.
    expect(actor(addLateJoiner(s, mk('Thalia', 13)))).toBe('Boss')
  })

  test('ties use the usual tiebreak: DEX modifier, then name', () => {
    const s = running(1, 'Goblin', mk('Goblin', 15), mk('Boss', 9))
    expect(actor(addLateJoiner(s, mk('Thalia', 15, 3)))).toBe('Thalia')
    expect(actor(addLateJoiner(s, mk('Thalia', 15, -1)))).toBe('Goblin')
    // Same roll and DEX: names order them (Aria before Goblin).
    expect(actor(addLateJoiner(s, mk('Aria', 15)))).toBe('Aria')
    expect(actor(addLateJoiner(s, mk('Zed', 15)))).toBe('Goblin')
  })

  test('a monster group stays in one slot and the turn lands on its first member', () => {
    const g = (n: string) => makeCombatant({ name: n, initiative: 15, groupKey: 'g', groupTurn: true })
    const s = running(1, 'Thug 1', g('Thug 1'), g('Thug 2'), mk('Corin', 12))
    const below = addLateJoiner(s, mk('Thalia', 14))
    expect(names(below)).toEqual(['Thug 1', 'Thug 2', 'Thalia', 'Corin'])
    expect(actor(below)).toBe('Thug 1')
    const above = addLateJoiner(s, mk('Thalia', 18))
    expect(actor(above)).toBe('Thalia')
    expect(names(above)).toEqual(['Thalia', 'Thug 1', 'Thug 2', 'Corin'])
  })
})

test.describe('late joiner outside round 1', () => {
  test('round 2: the newcomer slots in order and the turn does not move', () => {
    const s = running(2, 'Corin', mk('Goblin', 15), mk('Corin', 12), mk('Boss', 9))
    const next = addLateJoiner(s, mk('Thalia', 20))
    expect(names(next)).toEqual(['Thalia', 'Goblin', 'Corin', 'Boss'])
    expect(actor(next)).toBe('Corin')
  })

  test('combat that is not active only sorts', () => {
    const s: CombatState = { ...running(1, 'Goblin', mk('Goblin', 15), mk('Boss', 9)), active: false }
    const next = addLateJoiner(s, mk('Thalia', 20))
    expect(names(next)).toEqual(['Thalia', 'Goblin', 'Boss'])
    expect(next.turnIndex).toBe(1)
  })
})
