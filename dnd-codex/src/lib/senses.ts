import type { NPC, LibraryCharacter, SceneToken, TokenVision } from '../db/types'

// Senses (T-249). The DM's device reads them from what it holds: a token's NPC stat block, or a
// character of the same name in the DM's own library. A player's sheet lives only on the player's
// device, so for their token the DM sets the range on the token.

const SENSES: [keyof TokenVision, RegExp][] = [
  ['darkvisionFt', /dark\s*vision\D{0,20}?(\d+)/i],
  ['blindsightFt', /blind\s*sight\D{0,20}?(\d+)/i],
  ['truesightFt', /true\s*sight\D{0,20}?(\d+)/i],
  ['devilsSightFt', /devil[’']?s[\s-]*sight\D{0,20}?(\d+)/i],
  ['tremorsenseFt', /tremor\s*sense\D{0,20}?(\d+)/i],
]

/** "Darkvision 60 ft., blindsight 10 ft." to numbers. Devil's Sight with no range is 120 ft. */
export function parseSenses(text: string | null | undefined): TokenVision {
  const out: Record<string, number> = {}
  for (const [key, re] of SENSES) {
    const m = re.exec(text ?? '')
    if (m) out[key] = Number(m[1])
  }
  if (out.devilsSightFt === undefined && /devil[’']?s[\s-]*sight/i.test(text ?? '')) out.devilsSightFt = 120
  return out
}

/** What the sheet behind a token says, before the DM's override. */
export function sheetVision(
  t: Pick<SceneToken, 'label' | 'npcId'>,
  npcs: Pick<NPC, 'id' | 'statBlockData'>[],
  characters: Pick<LibraryCharacter, 'title' | 'characterData'>[],
): TokenVision {
  const npc = t.npcId ? npcs.find((n) => n.id === t.npcId) : undefined
  if (npc?.statBlockData?.senses) return parseSenses(npc.statBlockData.senses)
  const name = t.label.trim().toLowerCase()
  const pc = name ? characters.find((c) => c.title.trim().toLowerCase() === name) : undefined
  return parseSenses(pc?.characterData?.senses)
}

/** Tokens with the senses they really have: the sheet's, with the DM's override on top. */
export function withSenses(
  tokens: SceneToken[],
  npcs: Pick<NPC, 'id' | 'statBlockData'>[],
  characters: Pick<LibraryCharacter, 'title' | 'characterData'>[],
): SceneToken[] {
  return tokens.map((t) => ({ ...t, vision: { ...sheetVision(t, npcs, characters), ...(t.vision ?? {}) } }))
}
