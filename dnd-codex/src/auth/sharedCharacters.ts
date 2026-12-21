import { supabase } from '../lib/supabase'
import { isDemo } from '../lib/demo'
import { parseSharedSnapshot, type SharedCharacter } from '../lib/sharedCharacter'

// T-270. Reads and writes the `shared_characters` table (migration 0061). Every call
// swallows its errors: before the owner runs the SQL the table doesn't exist, and that must
// never break a page.

let unavailable = false

function note(e: { code?: string; message?: string }) {
  // Table missing (Postgres 42P01, or PostgREST's PGRST205): stop asking until reload.
  if (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache/i.test(e.message ?? '')) unavailable = true
}

/** Saves the player's active character for this campaign. Returns false when it didn't go. */
export async function upsertSharedCharacter(campaignId: string, userId: string, characterId: string, snapshot: SharedCharacter): Promise<boolean> {
  if (!supabase || isDemo() || unavailable) return false
  try {
    const { error } = await supabase.from('shared_characters').upsert(
      { campaign_id: campaignId, user_id: userId, character_id: characterId, snapshot, updated_at: new Date().toISOString() },
      { onConflict: 'campaign_id,user_id' },
    )
    if (error) note(error)
    return !error
  } catch {
    return false
  }
}

/** Removes the player's shared character for this campaign. */
export async function deleteSharedCharacter(campaignId: string, userId: string): Promise<boolean> {
  if (!supabase || isDemo() || unavailable) return false
  try {
    const { error } = await supabase.from('shared_characters').delete().eq('campaign_id', campaignId).eq('user_id', userId)
    if (error) note(error)
    return !error
  } catch {
    return false
  }
}

/** The Game Master's view: each player's shared character in this campaign, by user id.
 *  Empty when the table is missing or the read fails. */
export async function getSharedCharacters(campaignId: string): Promise<Map<string, SharedCharacter>> {
  const out = new Map<string, SharedCharacter>()
  if (!supabase || isDemo()) return out
  try {
    const { data, error } = await supabase.from('shared_characters').select('user_id, snapshot').eq('campaign_id', campaignId)
    if (error) {
      note(error)
      return out
    }
    for (const r of (data ?? []) as { user_id: string; snapshot: unknown }[]) {
      const c = parseSharedSnapshot(r.snapshot)
      if (c) out.set(r.user_id, c)
    }
  } catch {
    /* no table, offline: show cards without a character */
  }
  return out
}
