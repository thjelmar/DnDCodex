// The shared-dice message (T-266): one roll, as it goes over the live session's
// broadcast channel. Pure. Incoming messages are untrusted, so every text, number
// and list is checked and capped here. Sent rolls go through the same function.

export const MAX_ROLL_NAME = 24
export const MAX_ROLL_TEXT = 40
export const MAX_ROLL_GROUPS = 8
/** Die faces listed per group; a bigger roll is shown cut short (the total is exact). */
export const MAX_ROLL_FACES = 30
const MAX_TOTAL = 1_000_000

export interface RollGroup {
  /** e.g. "3d6" */
  l: string
  r: number[]
  /** Advantage / disadvantage: the die that counted. */
  i?: number
  /** More dice were rolled than listed. */
  m?: boolean
}

export interface RollMsg {
  t: 'r'
  id: string
  /** Sender key (user id). */
  k: string
  /** Roller's name. */
  n: string
  /** Sent by the DM. */
  d: boolean
  /** The expression, e.g. "2d6+3". */
  x: string
  /** What the roll was for, e.g. "Longsword" (T-267). May be empty. */
  l: string
  total: number
  g: RollGroup[]
}

function text(v: unknown, max: number): string {
  if (typeof v !== 'string') return ''
  // eslint-disable-next-line no-control-regex
  return v.slice(0, max * 4).replace(/[\u0000-\u001f\u007f<>\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, max)
}

const int = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && Math.abs(v) <= max

/** Validate and cap a roll message; null for anything malformed. */
export function parseRollMsg(raw: unknown): RollMsg | null {
  if (!raw || typeof raw !== 'object') return null
  const m = raw as Record<string, unknown>
  if (m.t !== 'r' || !int(m.total, MAX_TOTAL) || !Array.isArray(m.g)) return null
  const id = text(m.id, 64)
  const k = text(m.k, 40)
  const x = text(m.x, MAX_ROLL_TEXT)
  if (!id || !k || !x) return null
  const g: RollGroup[] = []
  for (const item of m.g.slice(0, MAX_ROLL_GROUPS)) {
    if (!item || typeof item !== 'object') return null
    const { l, r, i, m: more } = item as Record<string, unknown>
    if (!Array.isArray(r)) return null
    const faces = r.slice(0, MAX_ROLL_FACES)
    if (!faces.every((f) => int(f, 1000) && f >= 1)) return null
    const group: RollGroup = { l: text(l, 16), r: faces as number[] }
    if (typeof i === 'number' && Number.isInteger(i) && i >= 0 && i < faces.length) group.i = i
    if (more === true || r.length > MAX_ROLL_FACES) group.m = true
    g.push(group)
  }
  return { t: 'r', id, k, n: text(m.n, MAX_ROLL_NAME) || 'Player', d: m.d === true, x, l: text(m.l, MAX_ROLL_TEXT), total: m.total, g }
}
