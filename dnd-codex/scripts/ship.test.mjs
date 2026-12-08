import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  checkMergeReady, needsSqlConfirm, confirmMerge, confirmSql, confirmRelease,
  mergeArgs, pushArgs, releaseGate, auditTriggers,
} from './lib/ship-core.mjs'

const SHA = 'a'.repeat(40)
const pr = (o = {}) => ({
  baseRefName: 'dev', state: 'OPEN', isDraft: false, headRefOid: SHA,
  checks: [{ name: 'Cloudflare Pages', conclusion: 'SUCCESS' }], files: ['dnd-codex/src/a.ts'], ...o,
})

test('merge ready when base dev, open, not draft, check passed', () => {
  assert.deepEqual(checkMergeReady(pr()), { ok: true, reasons: [] })
})
test('merge blocked for main base, draft, closed, failing or missing check', () => {
  assert.equal(checkMergeReady(pr({ baseRefName: 'main' })).ok, false)
  assert.equal(checkMergeReady(pr({ isDraft: true })).ok, false)
  assert.equal(checkMergeReady(pr({ state: 'MERGED' })).ok, false)
  assert.equal(checkMergeReady(pr({ checks: [{ name: 'Cloudflare Pages', conclusion: 'FAILURE' }] })).ok, false)
  assert.equal(checkMergeReady(pr({ checks: [] })).ok, false)
})
test('migration PRs need the SQL confirmation', () => {
  assert.equal(needsSqlConfirm(pr()), false)
  assert.equal(needsSqlConfirm(pr({ files: ['dnd-codex/supabase/migrations/0056_x.sql'] })), true)
})
test('confirmations are exact', () => {
  assert.equal(confirmMerge('merge 21', 21), true)
  assert.equal(confirmMerge('  merge 21 \r\n', 21), true)
  assert.equal(confirmMerge('merge 12', 21), false)
  for (const bad of ['y', 'yes', '', 'Merge 21', 'merge']) assert.equal(confirmMerge(bad, 21), false)
  assert.equal(confirmSql('sql ran'), true)
  assert.equal(confirmSql('yes'), false)
  assert.equal(confirmRelease('release'), true)
  assert.equal(confirmRelease('Release'), false)
  assert.equal(confirmRelease('y'), false)
})
test('mergeArgs is a squash merge pinned to the head commit', () => {
  const a = mergeArgs(21, SHA)
  assert.deepEqual(a, ['pr', 'merge', '21', '--squash', '--delete-branch', '--match-head-commit', SHA])
  assert.ok(!a.includes('--admin'))
})
test('pushArgs is a plain push of one commit to main', () => {
  const a = pushArgs(SHA)
  assert.deepEqual(a, ['push', 'origin', `${SHA}:refs/heads/main`])
  assert.ok(!a.some((x) => /force|^-f$|^\+/.test(x)))
})
test('release gate', () => {
  const ok = { mainOnlyCommits: 0, clean: true, headIsDev: true, changelogDate: '2026-12-09', lastReleaseDate: '2026-12-04' }
  assert.equal(releaseGate(ok).ok, true)
  assert.equal(releaseGate({ ...ok, mainOnlyCommits: 1 }).ok, false)
  assert.equal(releaseGate({ ...ok, clean: false }).ok, false)
  assert.equal(releaseGate({ ...ok, headIsDev: false }).ok, false)
  assert.equal(releaseGate({ ...ok, changelogDate: '2026-12-04' }).ok, false)
})
test('audit triggers', () => {
  assert.deepEqual(auditTriggers({ migration: false, dexie: false, prCount: 3, daysSinceRelease: 5 }), [])
  assert.equal(auditTriggers({ migration: true, dexie: true, prCount: 12, daysSinceRelease: 15 }).length, 4)
})
test('ship sources never use --admin or force', () => {
  for (const f of ['./lib/ship-core.mjs', './ship.mjs']) {
    const url = new URL(f, import.meta.url)
    if (!fs.existsSync(url)) continue
    const code = fs.readFileSync(url, 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n')
    assert.ok(!/--admin|--force|['"]-f['"]/.test(code), f)
  }
})
test('ALLOW_MAIN_PUSH appears only in ship.mjs', () => {
  const core = fs.readFileSync(new URL('./lib/ship-core.mjs', import.meta.url), 'utf8')
  assert.ok(!core.includes('ALLOW_MAIN_PUSH'))
})
