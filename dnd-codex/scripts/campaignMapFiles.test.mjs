import { test } from 'node:test'
import assert from 'node:assert/strict'
import { removeCloudCampaign } from '../src/lib/campaignMapFiles.ts'

// A stand-in for the `battlemaps` bucket: full object paths, listed one folder at a time.
function fakeCloud(files, { usedElsewhere = [], fail } = {}) {
  const stored = new Set(files)
  const log = []
  const step = (name) => {
    if (fail === name) throw new Error(`${name} failed`)
    log.push(name)
  }
  return {
    stored,
    log,
    list: async (folder, limit, offset) => {
      step('list')
      return [...stored]
        .filter((p) => p.startsWith(`${folder}/`))
        .sort()
        .slice(offset, offset + limit)
        .map((p) => p.slice(folder.length + 1))
    },
    pathsUsedElsewhere: async () => {
      step('used')
      return usedElsewhere
    },
    remove: async (paths) => {
      step('remove')
      for (const p of paths) stored.delete(p)
    },
    deleteRow: async () => step('row'),
  }
}

test('removes every map file of the deleted campaign, then the campaign', async () => {
  const cloud = fakeCloud(['a/1.webp', 'a/2.webp'])
  await removeCloudCampaign('a', cloud)
  assert.deepEqual([...cloud.stored], [])
  assert.equal(cloud.log.at(-1), 'row')
})

test('leaves other campaigns alone, including one whose id starts the same way', async () => {
  const cloud = fakeCloud(['a/1.webp', 'ab/1.webp', 'b/1.webp'])
  await removeCloudCampaign('a', cloud)
  assert.deepEqual([...cloud.stored].sort(), ['ab/1.webp', 'b/1.webp'])
})

test('keeps a file that another campaign still uses', async () => {
  const cloud = fakeCloud(['a/1.webp', 'a/2.webp'], { usedElsewhere: ['a/2.webp'] })
  await removeCloudCampaign('a', cloud)
  assert.deepEqual([...cloud.stored], ['a/2.webp'])
})

test('gets past one page of files', async () => {
  const cloud = fakeCloud(Array.from({ length: 250 }, (_, i) => `a/${i}.webp`))
  await removeCloudCampaign('a', cloud)
  assert.equal(cloud.stored.size, 0)
})

test('an empty or nested id removes nothing', async () => {
  for (const id of ['', 'a/b', '/']) {
    const cloud = fakeCloud(['a/b/1.webp', 'b/1.webp'])
    await assert.rejects(removeCloudCampaign(id, cloud))
    assert.equal(cloud.stored.size, 2)
    assert.deepEqual(cloud.log, [])
  }
})

test('keeps the campaign when its files cannot be removed, so the next sync retries', async () => {
  for (const fail of ['list', 'used', 'remove']) {
    const cloud = fakeCloud(['a/1.webp'], { fail })
    await assert.rejects(removeCloudCampaign('a', cloud))
    assert.ok(!cloud.log.includes('row'), fail)
  }
})
