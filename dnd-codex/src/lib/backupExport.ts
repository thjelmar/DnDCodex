import { exportSnapshot } from '../db/repo'
import { downloadText } from './download'
import { todayISODate } from './format'
import { markExported } from './storagePersist'

/** Downloads the full JSON backup and records when, so the backup reminder (T-158) can go quiet. */
export async function downloadBackup(): Promise<void> {
  const snapshot = await exportSnapshot()
  downloadText(`squonks-table-backup-${todayISODate()}.json`, JSON.stringify(snapshot, null, 2))
  markExported()
}
