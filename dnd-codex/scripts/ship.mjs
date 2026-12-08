// npm run ship -- merge <pr>   squash-merge a PR into dev
// npm run ship -- release      push origin/dev to main (fast-forward only)
// Each step prints what it will do and waits for the owner to type a phrase.
// It refuses to run without a real terminal, so no other program can answer for the owner.
import { spawnSync } from 'node:child_process'
import readline from 'node:readline/promises'
import path from 'node:path'
import {
  checkMergeReady, needsSqlConfirm, confirmMerge, confirmSql, confirmRelease,
  mergeArgs, pushArgs, releaseGate, auditTriggers,
} from './lib/ship-core.mjs'

const appDir = path.resolve(import.meta.dirname, '..')
const run = (cmd, args, extra = {}) => spawnSync(cmd, args, { cwd: appDir, encoding: 'utf8', ...extra })
const out = (cmd, args) => (run(cmd, args).stdout || '').trim()
const say = (s = '') => console.log(s)
const stop = (msg, code = 1) => { say(msg); process.exit(code) }

if (!process.stdin.isTTY || !process.stdout.isTTY) {
  stop('ship needs a real terminal so that you can type the confirmation. Run it in the terminal panel yourself.', 2)
}
const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
const ask = (q) => rl.question(q)
const [mode, arg] = process.argv.slice(2)

async function merge(n) {
  if (!/^\d+$/.test(n || '')) stop('Usage: npm run ship -- merge <pr number>')
  const r = run('gh', ['pr', 'view', n, '--json', 'title,baseRefName,headRefName,headRefOid,state,isDraft,files,statusCheckRollup'])
  if (r.status !== 0) stop(`Can't read PR ${n}: ${(r.stderr || '').trim()}`)
  const j = JSON.parse(r.stdout)
  const pr = {
    ...j,
    files: j.files.map((f) => f.path),
    checks: j.statusCheckRollup.map((c) => ({ name: c.name || c.context, conclusion: c.conclusion || c.state })),
  }
  say(`PR ${n}: ${pr.title}`)
  say(`Branch ${pr.headRefName} into ${pr.baseRefName}, head ${pr.headRefOid.slice(0, 8)}`)
  const ready = checkMergeReady(pr)
  if (!ready.ok) stop(`Not merging:\n- ${ready.reasons.join('\n- ')}`)

  if (needsSqlConfirm(pr)) {
    say('\nThis PR contains a database change (a migration). It merges only after you have run the SQL.')
    if (!confirmSql(await ask('Type "sql ran" if you ran it, or anything else to stop: '))) stop('Stopped. Nothing was merged.')
  }

  const here = out('git', ['rev-parse', 'HEAD'])
  if (here === pr.headRefOid) {
    say('\nRunning verify (fast) on this checkout...')
    const v = run('node', ['scripts/verify.mjs', '--fast'], { stdio: 'inherit' })
    if (v.status !== 0) stop('verify failed. Nothing was merged.')
  } else {
    say('\nverify was not run: this checkout is not at the PR head. Check out the branch first to include it.')
  }

  say(`\nThis will squash-merge PR ${n} into dev at commit ${pr.headRefOid} and delete the branch ${pr.headRefName}.`)
  if (!confirmMerge(await ask(`Type "merge ${n}" to continue: `), n)) stop('Stopped. Nothing was merged.')

  const m = run('gh', mergeArgs(n, pr.headRefOid), { stdio: 'inherit' })
  if (m.status !== 0) stop('The merge was refused. Nothing changed. Read the message above.')
  const after = JSON.parse(out('gh', ['pr', 'view', n, '--json', 'state,mergeCommit']) || '{}')
  say(`\nPR ${n} is ${after.state}. Merge commit: ${after.mergeCommit?.oid || 'unknown'}`)
  say('Next: close the ticket (ticket-work) and report to the owner.')
}

async function release() {
  if (run('git', ['fetch', 'origin']).status !== 0) stop('git fetch failed. Check your network and try again.')
  const sha = out('git', ['rev-parse', 'origin/dev'])
  const mainOnly = Number(out('git', ['rev-list', '--count', 'origin/dev..origin/main']))
  const clean = out('git', ['status', '--porcelain', '--untracked-files=no']) === ''
  const headIsDev = out('git', ['rev-parse', 'HEAD']) === sha
  const firstDate = (text) => (text.match(/date:\s*'(\d{4}-\d{2}-\d{2})'/) || [])[1] || ''
  const cl = 'dnd-codex/src/data/changelog.ts'
  const changelogDate = firstDate(out('git', ['show', `origin/dev:${cl}`]))
  const lastReleaseDate = firstDate(out('git', ['show', `origin/main:${cl}`]))
  const log = out('git', ['log', '--oneline', 'origin/main..origin/dev']).split('\n').filter(Boolean)
  say(`Shipping ${log.length} commit(s): origin/main..origin/dev`)
  log.slice(0, 15).forEach((l) => say('  ' + l))
  if (log.length > 15) say(`  ...and ${log.length - 15} more`)

  const gate = releaseGate({ mainOnlyCommits: mainOnly, clean, headIsDev, changelogDate, lastReleaseDate })
  if (!gate.ok) stop(`\nNot releasing:\n- ${gate.reasons.join('\n- ')}`)
  if (log.length === 0) stop('\nNothing to release: main already has everything on dev.')

  const names = out('git', ['diff', '--name-only', 'origin/main', 'origin/dev'])
  const lastDay = out('git', ['log', '-1', '--format=%cI', 'origin/main']).slice(0, 10)
  const triggers = auditTriggers({
    migration: /dnd-codex\/supabase\/migrations\//.test(names),
    dexie: /^\+.*\.version\(\s*\d+\s*\)/m.test(out('git', ['diff', 'origin/main', 'origin/dev', '--', 'dnd-codex/src/db'])),
    prCount: log.filter((l) => /\(#\d+\)/.test(l)).length,
    daysSinceRelease: Math.floor((Date.now() - new Date(lastDay).getTime()) / 86400000),
  })
  if (triggers.length) say(`\nDeeper audit applies (${triggers.join('; ')}). Run dnd-codex/docs/RELEASE_AUDIT.md first if you haven't.`)

  say('\nRunning the full verify (build and e2e)...')
  const v = run('node', ['scripts/verify.mjs', '--base', 'origin/main', '--release', '--e2e'], { stdio: 'inherit' })
  if (v.status !== 0) stop('verify failed. Nothing was pushed.')

  say(`\nThis will push origin/dev (${sha.slice(0, 8)}, ${log.length} commits) to main. That deploys app.squonkstable.com.`)
  if (!confirmRelease(await ask('Type "release" to continue: '))) stop('Stopped. Nothing was pushed.')

  // ALLOW_MAIN_PUSH is set for this one child process only.
  const p = run('git', pushArgs(sha), { stdio: 'inherit', env: { ...process.env, ALLOW_MAIN_PUSH: '1' } })
  if (p.status !== 0) stop('The push was refused. Nothing changed. Read the message above. Never force it.')
  say(`\nReleased ${sha.slice(0, 8)} to main.`)
  say('Next: run "tickets release T-<n>" for each shipped ticket, record the commit in docs/HUB-NOTES.md, and offer to archive finished sessions.')
}

try {
  if (mode === 'merge') await merge(arg)
  else if (mode === 'release') await release()
  else say('Usage: npm run ship -- merge <pr>   |   npm run ship -- release')
} finally {
  rl.close()
}
