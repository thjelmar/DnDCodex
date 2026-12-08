import test from 'node:test'
import assert from 'node:assert/strict'
import { formatReport, parseArgs, scanSecrets } from './lib/report.mjs'

const base = { branch: 'task/x', base: 'origin/dev', fileCount: 3, preview: null, files: [], logsDir: 'L' }

test('all-pass report', () => {
  const out = formatReport({ ...base, results: [{ name: 'typecheck', status: 'PASS' }, { name: 'e2e', status: 'SKIP', detail: 'not asked' }] })
  assert.match(out, /PASS {2}typecheck/)
  assert.match(out, /SKIP {2}e2e \(not asked\)/)
  assert.match(out, /Result: {2}PASS/)
})
test('one failure is counted and shows its detail', () => {
  const out = formatReport({ ...base, preview: 'https://abc.dndcodex.pages.dev', results: [{ name: 'build', status: 'FAIL', detail: 'boom' }, { name: 'a', status: 'PASS' }] })
  assert.match(out, /FAIL {2}build: boom/)
  assert.match(out, /Result: {2}FAIL \(1 of 2\)/)
  assert.match(out, /Preview: https:\/\/abc/)
})
test('many failures stay within 25 lines', () => {
  const results = Array.from({ length: 40 }, (_, i) => ({ name: `c${i}`, status: 'FAIL', detail: 'x\ny\nz'.repeat(50) }))
  const out = formatReport({ ...base, results, files: Array.from({ length: 30 }, (_, i) => `f${i}`) })
  assert.ok(out.split('\n').length <= 25)
  assert.match(out, /FAIL \(40 of 40\)/)
})
test('parseArgs', () => {
  assert.deepEqual(parseArgs([]), { base: 'origin/dev', fast: false, e2e: false, allowChangelog: false, release: false })
  assert.deepEqual(parseArgs(['--base', 'origin/main', '--fast', '--e2e', '--allow-changelog', '--release']), { base: 'origin/main', fast: true, e2e: true, allowChangelog: true, release: true })
})
test('scanSecrets flags added secrets only', () => {
  assert.equal(scanSecrets('+const k = "sk_live_abcdef123456"').length, 1)
  assert.equal(scanSecrets('+SUPABASE service_role key').length, 1)
  assert.equal(scanSecrets('+-----BEGIN PRIVATE KEY-----').length, 1)
  assert.equal(scanSecrets('-const k = "sk_live_abcdef123456"').length, 0)
  assert.equal(scanSecrets('+const a = 1').length, 0)
})
