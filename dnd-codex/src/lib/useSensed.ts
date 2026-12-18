import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { withSenses } from './senses'
import type { Id, SceneToken } from '../db/types'

async function sheets(campaignId: Id) {
  return Promise.all([db.npcs.where('campaignId').equals(campaignId).toArray(), db.characters.toArray()])
}

/** The DM's tokens with their senses filled in from NPC stat blocks and characters (T-249). */
export function useSensedTokens(campaignId: Id, tokens: SceneToken[]): SceneToken[] {
  const found = useLiveQuery(() => sheets(campaignId), [campaignId])
  return useMemo(() => withSenses(tokens, found?.[0] ?? [], found?.[1] ?? []), [tokens, found])
}

export async function sensedTokens(campaignId: Id, tokens: SceneToken[]): Promise<SceneToken[]> {
  const [npcs, characters] = await sheets(campaignId)
  return withSenses(tokens, npcs, characters)
}
