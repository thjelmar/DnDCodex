// Name labels under battle map tokens (T-187). Tokens standing side by side used to
// draw their names on top of each other. The rule here is simple and predictable:
// a token whose full-name label would touch a neighbor's full-name label shows its
// name cut to its own footprint width, ending in "…". A token with room keeps its
// full name. The full name is always on the selected token (a tap on a phone) and
// in the hover title.

/** Estimated label width in board units: the same estimate the background pill
 *  uses, so the pill always fits the text. */
export function labelWidth(text: string, fontSize: number): number {
  return text.length * fontSize * 0.56 + fontSize * 0.9
}

export type LabelBox = {
  id: string
  /** The token center's x and the label's top y, in board units. */
  cx: number
  top: number
  /** The token's footprint width, in board units. */
  footprint: number
  label: string
}

/**
 * The text to draw for each label. Two labels collide when their full-width boxes
 * would overlap; each one that collides is cut to fit its token's footprint, less
 * a small gap, so neighbors' labels never meet. `full` ids (the selected or
 * dragged token) always keep the full name.
 */
export function fitLabels(boxes: LabelBox[], fontSize: number, gap: number, full: ReadonlySet<string>): Map<string, string> {
  const h = fontSize * 1.4
  const out = new Map<string, string>()
  const crowded = new Set<string>()
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i]
    const wa = labelWidth(a.label, fontSize)
    for (let j = i + 1; j < boxes.length; j++) {
      const b = boxes[j]
      if (Math.abs(a.top - b.top) >= h + gap) continue
      const wb = labelWidth(b.label, fontSize)
      if (Math.abs(a.cx - b.cx) < (wa + wb) / 2 + gap) {
        crowded.add(a.id)
        crowded.add(b.id)
      }
    }
  }
  for (const b of boxes) {
    out.set(b.id, crowded.has(b.id) && !full.has(b.id) ? truncateTo(b.label, b.footprint - gap, fontSize) : b.label)
  }
  return out
}

/** Cut `text` to fit `maxW`, ending in "…"; at least one letter stays. */
export function truncateTo(text: string, maxW: number, fontSize: number): string {
  const t = text.trim()
  if (labelWidth(t, fontSize) <= maxW) return t
  let n = t.length - 1
  while (n > 1 && labelWidth(t.slice(0, n).trimEnd() + '…', fontSize) > maxW) n--
  return t.slice(0, n).trimEnd() + '…'
}
