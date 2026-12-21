// Tap to roll from character sheets and stat blocks (T-267). Pure parsing of the
// numbers a sheet already holds, plus the one place that rolls them: every tap
// goes through shareRoll (tableDice.ts), so a live session sees it exactly as it
// sees a roll from the Dice button, and private rolls stay private. Outside a live
// session shareRoll does nothing and the roll only shows on this device.

import { useSyncExternalStore } from 'react'
import { quickRoll, rollExpression, type RollMode, type RollResult } from './dice'
import { getTable, shareRoll } from './tableDice'

// ── Reading numbers out of text ─────────────────────────────────────────────

const TERM = /([+-]?)\s*(\d*d\d+|\d+)/gi

/**
 * A damage string like "1d12 + 6 slashing" → "1d12+6", ready for rollExpression.
 * Returns null when it can't be read for sure (no dice, or stray numbers or
 * brackets such as "(30/120)"), so the caller leaves that row not tappable.
 */
export function parseDamage(text: string | null | undefined): string | null {
  const s = (text ?? '').trim()
  if (!s) return null
  const terms = [...s.matchAll(TERM)]
  if (!terms.some((m) => /d/i.test(m[2]))) return null
  // What is left after taking the numbers out must be plain words (damage types).
  if (/[\d()/]/.test(s.replace(TERM, ' '))) return null
  // Every term after the first must be added or taken away ("3 x 2" is not a damage roll).
  if (terms.some((m, i) => i > 0 && !m[1])) return null
  return terms.map((m, i) => (m[1] || (i ? '+' : '')) + m[2]).join('')
}

export interface MonsterAttack {
  /** The attack bonus, e.g. 5 for "+5 to hit"; null if the text has none. */
  toHit: number | null
  /** Damage dice, e.g. "1d10+4" or "2d6+2+2d6" for extra damage; null if none. */
  damage: string | null
}

/**
 * Reads an attack out of stat block action text, in the old and new formats:
 * "Melee Weapon Attack: +5 to hit, … Hit: 9 (1d10 + 4) piercing damage."
 * "Melee Attack Roll: +5, … Hit: 9 (1d10 + 4) Piercing damage."
 * Only the dice in brackets after "Hit:" and before the end of that sentence count.
 */
export function parseMonsterAttack(text: string | null | undefined): MonsterAttack {
  const s = text ?? ''
  const hit = /Attack(?:\s+Roll)?:\s*([+-]\s?\d+)/i.exec(s)
  const toHit = hit ? Number(hit[1].replace(/\s/g, '')) : null
  let damage: string | null = null
  const at = s.search(/\bHit:/i)
  if (at >= 0) {
    const sentence = s.slice(at + 4).split(/\.\s|\.$/)[0]
    const parts = [...sentence.matchAll(/\(\s*(\d*d\d+(?:\s*[+-]\s*(?:\d*d\d+|\d+))*)\s*\)/gi)].map((m) => m[1].replace(/\s+/g, ''))
    damage = parts.length ? parts.join('+') : null
  }
  return { toHit, damage }
}

export interface SkillBonus {
  name: string
  bonus: number
}

/** "Perception +5, Stealth +4" → both. If any piece can't be read, nothing is returned. */
export function parseSkillBonuses(text: string | null | undefined): SkillBonus[] {
  const out: SkillBonus[] = []
  for (const piece of (text ?? '').split(/[,;]/)) {
    if (!piece.trim()) continue
    const m = /^\s*([A-Za-z][A-Za-z' ]*?)\s*([+-]\s?\d+)\s*$/.exec(piece)
    if (!m) return []
    out.push({ name: m[1], bonus: Number(m[2].replace(/\s/g, '')) })
  }
  return out
}

// ── Rolling ─────────────────────────────────────────────────────────────────

export interface TapRoll {
  id: number
  label: string
  result: RollResult
  /** A private roll by the Game Master: shown here, never sent to the table. */
  private: boolean
}

interface TapState {
  /** Applies to the next d20 roll only, then goes back to normal. */
  mode: RollMode
  last: TapRoll | null
}

let state: TapState = { mode: 'normal', last: null }
let nextId = 1
const listeners = new Set<() => void>()
function set(patch: Partial<TapState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

export const getTapState = () => state
export function useTapRoll(): TapState {
  return useSyncExternalStore(
    (fn) => (listeners.add(fn), () => void listeners.delete(fn)),
    getTapState,
    getTapState,
  )
}

export function setTapMode(mode: RollMode): void {
  set({ mode })
}
export function dismissTapRoll(): void {
  set({ last: null })
}

function finish(label: string, result: RollResult): RollResult {
  const t = getTable()
  shareRoll(result, label)
  set({ last: { id: nextId++, label, result, private: t.connected && t.isDm && t.privateRolls } })
  return result
}

/** A d20 plus a bonus (a check, a save, an attack). Uses, then clears, advantage or disadvantage. */
export function rollD20(label: string, bonus: number): RollResult {
  const mode = state.mode
  if (mode !== 'normal') state = { ...state, mode: 'normal' }
  return finish(label, quickRoll(1, 20, bonus, mode, Date.now()))
}

/** Damage from a string parseDamage or parseMonsterAttack gave. Null if it can't be rolled. */
export function rollDamage(label: string, expression: string): RollResult | null {
  const result = rollExpression(expression, Date.now())
  return result ? finish(label, result) : null
}
