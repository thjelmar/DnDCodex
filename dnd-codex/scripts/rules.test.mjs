import test from 'node:test'
import assert from 'node:assert/strict'
import { runRules } from './lib/rules.mjs'

const ctx = (o = {}) => ({
  branch: 'task/x', commits: ['feat: x'], files: [], base: () => null, head: () => null,
  patch: () => '', prBody: '', allowChangelog: false, ...o,
})
const status = (c, name) => runRules(c).find((r) => r.name === name)?.status
const A = (path) => ({ status: 'A', path })
const M = (path) => ({ status: 'M', path })

test('changelog change fails, allowed with flag', () => {
  const f = [M('dnd-codex/src/data/changelog.ts')]
  assert.equal(status(ctx({ files: f }), 'changelog'), 'FAIL')
  assert.equal(status(ctx({ files: f, allowChangelog: true }), 'changelog'), 'PASS')
  assert.equal(status(ctx(), 'changelog'), 'PASS')
})

test('removed storage key fails, added key passes', () => {
  const f = [M('dnd-codex/src/lib/a.ts')]
  const before = "localStorage.getItem('old-key'); new Dexie('CodexDB')"
  const renamed = "localStorage.getItem('new-key'); new Dexie('CodexDB')"
  const added = before + "; localStorage.setItem('extra', '1')"
  const mk = (head) => ctx({ files: f, base: () => before, head: () => head })
  assert.equal(status(mk(renamed), 'storage keys'), 'FAIL')
  assert.equal(status(mk(added), 'storage keys'), 'PASS')
})

test('renamed CodexDB fails', () => {
  const c = ctx({ files: [M('dnd-codex/src/db/db.ts')], base: () => "new Dexie('CodexDB')", head: () => "new Dexie('CodexDB2')" })
  assert.equal(status(c, 'storage keys'), 'FAIL')
})

test('credits: asset needs both credits files', () => {
  const asset = A('dnd-codex/public/icons/new.png')
  assert.equal(status(ctx({ files: [asset] }), 'credits'), 'FAIL')
  const both = [asset, M('dnd-codex/src/pages/CreditsPage.tsx'), M('site/src/pages/credits.astro')]
  assert.equal(status(ctx({ files: both }), 'credits'), 'PASS')
  assert.equal(status(ctx({ files: [M('dnd-codex/src/App.tsx')] }), 'credits'), 'PASS')
})

test('migration needs a test file and prints a reminder', () => {
  const mig = A('dnd-codex/supabase/migrations/0056_x.sql')
  assert.equal(status(ctx({ files: [mig] }), 'migration'), 'FAIL')
  const withTest = [mig, A('dnd-codex/supabase/tests/x.sql')]
  const r = runRules(ctx({ files: withTest, prBody: 'This PR contains a migration' })).find((x) => x.name === 'migration')
  assert.equal(r.status, 'PASS')
  assert.match(r.detail, /SQL ran/)
  assert.equal(status(ctx({ files: withTest, prBody: '' }), 'migration'), 'FAIL')
})

test('skills: edits fail, proposals pass', () => {
  assert.equal(status(ctx({ files: [M('.claude/skills/release/SKILL.md')] }), 'skills'), 'FAIL')
  assert.equal(status(ctx({ files: [A('skill-proposals/2026-12-08-x.md')] }), 'skills'), 'PASS')
})

test('allowScripts change fails', () => {
  const c = ctx({ files: [M('dnd-codex/package.json')], patch: () => '+  "allowScripts": {' })
  assert.equal(status(c, 'allowScripts'), 'FAIL')
  assert.equal(status(ctx({ files: [M('dnd-codex/package.json')], patch: () => '+ "x": 1' }), 'allowScripts'), 'PASS')
})

test('dexie versions: two added warns', () => {
  const c = ctx({ files: [M('dnd-codex/src/db/db.ts')], patch: () => '+this.version(60)\n+this.version(62)' })
  assert.equal(status(c, 'dexie versions'), 'WARN')
  assert.equal(status(ctx({ files: [M('dnd-codex/src/db/db.ts')], patch: () => '+this.version(60)' }), 'dexie versions'), 'PASS')
})

test('branch and commit names', () => {
  assert.equal(status(ctx({ branch: 'feature/x' }), 'branch and commits'), 'FAIL')
  assert.equal(status(ctx({ commits: ['wip'] }), 'branch and commits'), 'FAIL')
  assert.equal(status(ctx({ commits: ['fix(ui): thing'] }), 'branch and commits'), 'PASS')
})

test('renamed key constant fails', () => {
  const c = ctx({ files: [M('dnd-codex/src/lib/demo.ts')], base: () => "export const REAL_DB_NAME = 'dnd-codex'", head: () => "export const REAL_DB_NAME = 'dnd-codex2'" })
  assert.equal(status(c, 'storage keys'), 'FAIL')
})

test('release mode skips branch, skills, changelog and PR-body rules', () => {
  const c = ctx({ release: true, branch: 'dev', files: [M('.claude/skills/x.md'), M('dnd-codex/src/data/changelog.ts'), A('dnd-codex/supabase/migrations/0056_x.sql'), A('dnd-codex/supabase/tests/x.sql')] })
  for (const n of ['skills', 'changelog', 'branch and commits', 'migration']) assert.equal(status(c, n), 'PASS', n)
})
