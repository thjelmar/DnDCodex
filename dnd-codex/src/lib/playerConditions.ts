import { CONDITIONS } from './combat'

// Players set conditions on their own character during a live session (T-136, migration 0049).
// These pure rules mirror what the `set_my_conditions` function enforces on the server, and how
// the DM's client adopts a change. They live apart from the components so the e2e suite can
// check them without a browser page.

/** The rows a player's controls and the server both treat as "mine". */
interface Owned {
  controlledBy: string | null
}

/** A player may change conditions only on a row they control. The DM edits through the local combat, not here. */
export function canSetConditions(row: Owned, userId: string | null | undefined): boolean {
  return !!userId && !!row.controlledBy && row.controlledBy === userId
}

/** Known condition names only, each once, in the standard order (same as the server). */
export function cleanConditions(list: readonly string[]): string[] {
  const known = new Set(list.filter((c) => (CONDITIONS as readonly string[]).includes(c)))
  return CONDITIONS.filter((c) => known.has(c))
}

/** Add the condition when it is off, remove it when it is on. */
export function toggleCondition(list: readonly string[], cond: string): string[] {
  return cleanConditions(list.includes(cond) ? list.filter((c) => c !== cond) : [...list, cond])
}

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((c, i) => c === b[i])

/**
 * Whether the DM's client should adopt a player's condition change. `shared` is the row as the
 * player's write left it, `pushed` is what the DM last uploaded for that row, and `local` is the
 * DM's combatant now. The DM wins a tie: if the DM changed the conditions since the last upload
 * (`local` differs from `pushed`), the player's older edit is not applied, and the DM's next
 * upload replaces it.
 */
export function shouldAdoptConditions(
  shared: { controlledBy: string | null; conditions: readonly string[] },
  pushed: { conditions: readonly string[] },
  local: { conditions: readonly string[] },
): boolean {
  if (!shared.controlledBy) return false
  const next = cleanConditions(shared.conditions)
  if (sameList(next, cleanConditions(pushed.conditions))) return false
  return sameList(cleanConditions(local.conditions), cleanConditions(pushed.conditions))
}

/** The combat row for one of the player's tokens: the row they control with the token's name, or their only row. */
export function rowForToken<R extends Owned & { name: string }>(rows: readonly R[], tokenLabel: string, userId: string | null | undefined): R | null {
  if (!userId) return null
  const mine = rows.filter((r) => canSetConditions(r, userId))
  const byName = mine.find((r) => r.name.trim().toLowerCase() === tokenLabel.trim().toLowerCase())
  return byName ?? (mine.length === 1 ? mine[0] : null)
}
