// The flicker of a flame (T-250). Drawing only: it never changes who can see what.

/** About 13 frames a second is plenty for a flame, and cheap. */
export const FLICKER_FRAME_MS = 75

/** How a flame looks at `t` ms: its reach (a few percent either way) and its strength. `seed`
 *  keeps lights out of step. Sines whose periods don't line up give a slow, irregular cycle. */
export function flickerAt(t: number, seed: number): { radius: number; strength: number } {
  const s = t / 1000 + seed * 1.7
  const wave = (Math.sin(s * 5.1) + Math.sin(s * 8.3 + 1.3) * 0.6 + Math.sin(s * 13.7 + 2.1) * 0.4) / 2
  return { radius: 1 + wave * 0.04, strength: 0.75 + wave * 0.25 }
}
