import { db } from '../db/db'
import { exportSnapshot } from '../db/repo'
import { canSeeMyMap } from './accountScope'
import { downloadText } from './download'
import { todayISODate } from './format'
import { loadMyMapImage } from './myMaps'
import { markExported } from './storagePersist'

/** Downloads the full JSON backup and records when, so the backup reminder (T-158) can go quiet.
 *  Resolves to the number of saved maps whose image couldn't be included. */
export async function downloadBackup(userId: string | null): Promise<number> {
  // Fetch saved-map images this device doesn't have yet, so the file is complete (T-240).
  for (const map of await db.myMaps.toArray()) {
    if (canSeeMyMap(map, userId)) await loadMyMapImage(map.id, userId).catch(() => null)
  }
  const snapshot = await exportSnapshot(userId)
  downloadText(`squonks-table-backup-${todayISODate()}.json`, JSON.stringify(snapshot, null, 2))
  markExported()
  return (snapshot.myMaps?.length ?? 0) - (snapshot.myMapImages?.length ?? 0)
}
