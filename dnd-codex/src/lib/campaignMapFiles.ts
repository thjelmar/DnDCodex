// Removes a deleted campaign's map files from the `battlemaps` bucket (T-298).
// A stored file can't be brought back, so this only ever looks inside the folder named
// after the campaign (`<campaignId>/`), and keeps any file another campaign points at.
// "My maps" lives in its own bucket and is never touched. No imports, so node can test it.

export interface CampaignMapCloud {
  /** File names directly inside a folder of the `battlemaps` bucket, one page at a time. */
  list(folder: string, limit: number, offset: number): Promise<string[]>
  /** Paths inside this campaign's folder that records of other campaigns point at. */
  pathsUsedElsewhere(campaignId: string): Promise<string[]>
  remove(paths: string[]): Promise<void>
  /** Deletes the cloud campaign row (its records cascade). */
  deleteRow(): Promise<void>
}

const PAGE = 100

/**
 * Files first, campaign second: the bucket only lets the owner of an existing campaign
 * delete them. Any failure throws before the row goes, so the delete can be retried.
 */
export async function removeCloudCampaign(campaignId: string, cloud: CampaignMapCloud): Promise<void> {
  // An empty id would list the whole bucket.
  if (!campaignId || campaignId.includes('/')) throw new Error('Not a campaign id.')

  // Collect every page before removing anything, so the offsets don't shift.
  const paths: string[] = []
  for (let offset = 0; ; offset += PAGE) {
    const names = await cloud.list(campaignId, PAGE, offset)
    paths.push(...names.map((name) => `${campaignId}/${name}`))
    if (names.length < PAGE) break
  }

  if (paths.length > 0) {
    const used = new Set(await cloud.pathsUsedElsewhere(campaignId))
    const unused = paths.filter((p) => !used.has(p))
    for (let i = 0; i < unused.length; i += PAGE) await cloud.remove(unused.slice(i, i + PAGE))
  }

  await cloud.deleteRow()
}
