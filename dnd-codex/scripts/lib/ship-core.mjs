// Pure safety logic for ship.mjs. Nothing here runs a command.
const norm = (s) => String(s ?? '').trim()

export function checkMergeReady(pr) {
  const reasons = []
  if (pr.baseRefName !== 'dev') reasons.push(`PR targets "${pr.baseRefName}", not dev`)
  if (pr.state !== 'OPEN') reasons.push(`PR is ${pr.state}, not OPEN`)
  if (pr.isDraft) reasons.push('PR is a draft')
  const cf = (pr.checks || []).find((c) => c.name === 'Cloudflare Pages')
  if (!cf) reasons.push('the Cloudflare Pages check has not reported yet')
  else if (cf.conclusion !== 'SUCCESS') reasons.push(`the Cloudflare Pages check is ${cf.conclusion || 'pending'}`)
  return { ok: reasons.length === 0, reasons }
}

export const needsSqlConfirm = (pr) =>
  (pr.files || []).some((p) => p.startsWith('dnd-codex/supabase/migrations/'))

export const confirmMerge = (input, n) => norm(input) === `merge ${n}`
export const confirmSql = (input) => norm(input) === 'sql ran'
export const confirmRelease = (input) => norm(input) === 'release'

export const mergeArgs = (n, sha) =>
  ['pr', 'merge', String(n), '--squash', '--delete-branch', '--match-head-commit', sha]

// A plain push of one commit. Git rejects it unless it fast-forwards main.
export const pushArgs = (sha) => ['push', 'origin', `${sha}:refs/heads/main`]

export function releaseGate({ mainOnlyCommits, clean, headIsDev, changelogDate, lastReleaseDate }) {
  const reasons = []
  if (mainOnlyCommits > 0) reasons.push(`main has ${mainOnlyCommits} commit(s) that dev lacks`)
  if (!clean) reasons.push('the working tree is not clean')
  if (!headIsDev) reasons.push('HEAD is not origin/dev')
  if (!changelogDate || changelogDate <= lastReleaseDate) reasons.push('No What\'s New entry yet since the last release')
  return { ok: reasons.length === 0, reasons }
}

export function auditTriggers({ migration, dexie, prCount, daysSinceRelease }) {
  const t = []
  if (migration) t.push('a migration is in this release')
  if (dexie) t.push('a new Dexie store version')
  if (prCount >= 12) t.push(`${prCount} PRs in this release`)
  if (daysSinceRelease > 14) t.push(`${daysSinceRelease} days since the last release`)
  return t
}
