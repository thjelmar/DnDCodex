import srdData from '../data/srdMonsters.json'

// Monster data for the encounter builder + (later) combat tracker.
//
// SRD 5.1 monsters only (T-301). Open5e also serves other publishers' books, whose
// licenses require notices the app doesn't show, so don't add them back without those.
// - BUNDLED list (src/data/srdMonsters.json): 322 SRD monsters compiled from
//   Open5e. Search works fully offline.
// - Importing a full stat block fetches that one SRD monster from api.open5e.com.

export interface Monster {
  slug: string
  name: string
  size: string
  type: string
  /** Challenge rating as a number (0.125 = 1/8, etc.). */
  cr: number
  /** Hit points (for the combat tracker). */
  hp: number | null
  /** Armor class. */
  ac: number | null
  /** Dexterity score (initiative modifier for the combat tracker). */
  dex: number | null
}

export const SRD_MONSTERS: Monster[] = srdData as Monster[]
const SRD_SLUGS = new Set(SRD_MONSTERS.map((m) => m.slug))

// --- CR ↔ XP -------------------------------------------------------------

const CR_XP: Record<number, number> = {
  0: 10,
  0.125: 25,
  0.25: 50,
  0.5: 100,
  1: 200,
  2: 450,
  3: 700,
  4: 1100,
  5: 1800,
  6: 2300,
  7: 2900,
  8: 3900,
  9: 5000,
  10: 5900,
  11: 7200,
  12: 8400,
  13: 10000,
  14: 11500,
  15: 13000,
  16: 15000,
  17: 18000,
  18: 20000,
  19: 22000,
  20: 25000,
  21: 33000,
  22: 41000,
  23: 50000,
  24: 62000,
  25: 75000,
  26: 90000,
  27: 105000,
  28: 120000,
  29: 135000,
  30: 155000,
}

/** XP value for a challenge rating (0 if unknown). */
export function crToXp(cr: number): number {
  return CR_XP[cr] ?? 0
}

/** Human label for a CR: 0.125 → "1/8", 3 → "3". */
export function crLabel(cr: number): string {
  if (cr === 0.125) return '1/8'
  if (cr === 0.25) return '1/4'
  if (cr === 0.5) return '1/2'
  return String(cr)
}

/** All CR values present in the SRD set, ascending — for filter dropdowns. */
export const CR_VALUES: number[] = Object.keys(CR_XP)
  .map(Number)
  .sort((a, b) => a - b)

// --- Search --------------------------------------------------------------

export interface MonsterFilter {
  query?: string
  minCr?: number
  maxCr?: number
}

/** Filter the bundled SRD set (instant, offline). */
export function searchSrd({ query, minCr, maxCr }: MonsterFilter): Monster[] {
  const q = query?.trim().toLowerCase()
  return SRD_MONSTERS.filter((m) => {
    if (q && !m.name.toLowerCase().includes(q) && !m.type.toLowerCase().includes(q)) return false
    if (minCr != null && m.cr < minCr) return false
    if (maxCr != null && m.cr > maxCr) return false
    return true
  })
}

/** One named block (action, trait, reaction…) in an Open5e monster record. */
export interface Open5eAction {
  name?: string
  desc?: string
}

/** The full Open5e monster record, with the fields needed to fill a complete
 *  stat block. Everything is optional — Open5e omits or nulls many fields, and
 *  some list fields come back as an empty string instead of an array. */
export interface Open5eFullMonster {
  slug: string
  name: string
  size?: string
  type?: string
  subtype?: string
  alignment?: string
  armor_class?: number | null
  armor_desc?: string | null
  hit_points?: number | null
  hit_dice?: string | null
  speed?: Record<string, number | boolean> | null
  strength?: number; dexterity?: number; constitution?: number
  intelligence?: number; wisdom?: number; charisma?: number
  strength_save?: number | null; dexterity_save?: number | null
  constitution_save?: number | null; intelligence_save?: number | null
  wisdom_save?: number | null; charisma_save?: number | null
  skills?: Record<string, number> | null
  damage_vulnerabilities?: string
  damage_resistances?: string
  damage_immunities?: string
  condition_immunities?: string
  senses?: string
  languages?: string
  cr?: number
  challenge_rating?: string
  special_abilities?: Open5eAction[] | string | null
  actions?: Open5eAction[] | string | null
  bonus_actions?: Open5eAction[] | string | null
  reactions?: Open5eAction[] | string | null
  legendary_desc?: string
  legendary_actions?: Open5eAction[] | string | null
}

/**
 * Fetch one SRD monster's full record from Open5e by slug. Refuses any slug that
 * isn't in the bundled SRD set. Bounded so a slow/blocked network fails
 * gracefully; throws on error so the caller can fall back to a basics-only fill.
 */
export async function fetchOpen5eMonster(slug: string): Promise<Open5eFullMonster> {
  if (!SRD_SLUGS.has(slug)) throw new Error(`Not an SRD monster: ${slug}`)
  const url = `https://api.open5e.com/v1/monsters/${encodeURIComponent(slug)}/`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 10000)
  let res: Response
  try {
    res = await fetch(url, { signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
  if (!res.ok) throw new Error(`Open5e request failed (${res.status})`)
  return (await res.json()) as Open5eFullMonster
}
