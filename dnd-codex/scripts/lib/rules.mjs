// Project rules that a script can check. Pure: takes plain data, returns results.
// ctx = { branch, commits[], files[{status,path}], base(path), head(path), patch(path), prBody, allowChangelog, release }
// release: true is for dev against main, where branch, skills, What's New and PR-body rules don't apply.
const P = 'dnd-codex/'
const res = (name, status, detail = '') => ({ name, status, detail })
const touched = (ctx, test) => ctx.files.filter((f) => test(f.path))
const has = (ctx, path) => ctx.files.some((f) => f.path === path)

export function storageKeys(text) {
  const keys = new Set()
  if (!text) return keys
  const patterns = [
    /\bconst\s+\w*(?:_KEY|_DB_NAME)\w*\s*=\s*['"`]([^'"`]+)['"`]/g,
    /new Dexie\(\s*['"`]([^'"`]+)['"`]/g,
    /localStorage\.(?:get|set|remove)Item\(\s*['"`]([^'"`]+)['"`]/g,
  ]
  for (const re of patterns) for (const m of text.matchAll(re)) keys.add(m[1])
  return keys
}

function checkStorage(ctx) {
  // A key that moved to another file still exists, so compare against every changed file that remains.
  const code = ctx.files.filter((f) => /.(ts|tsx|js|mjs)$/.test(f.path))
  const now = new Set()
  for (const f of code) if (f.status !== 'D') for (const k of storageKeys(ctx.head(f.path))) now.add(k)
  const lost = []
  for (const f of code) {
    if (f.status === 'A') continue
    for (const k of storageKeys(ctx.base(f.path))) if (!now.has(k)) lost.push(`${k} (${f.path})`)
  }
  return lost.length
    ? res('storage keys', 'FAIL', `key removed or renamed: ${lost.join(', ')}`)
    : res('storage keys', 'PASS')
}

function checkCredits(ctx) {
  const asset = touched(ctx, (p) =>
    /(^|\/)(public\/icons|src\/assets)\//.test(p) || /\.(woff2?|ttf|otf)$/.test(p)).filter((f) => f.status !== 'D')
  const deps = has(ctx, P + 'package.json') && /^\+\s+"[^"]+":\s*"[\^~]?\d/m.test(ctx.patch(P + 'package.json'))
  if (!asset.length && !deps) return res('credits', 'PASS')
  const need = [P + 'src/pages/CreditsPage.tsx', 'site/src/pages/credits.astro']
  const missing = need.filter((p) => !has(ctx, p))
  if (!missing.length) return res('credits', 'PASS')
  const why = asset.length ? 'attribution assets changed' : 'dependencies changed'
  return res('credits', asset.length ? 'FAIL' : 'WARN', `${why}; not updated: ${missing.join(', ')}`)
}

function checkMigration(ctx) {
  const migs = touched(ctx, (p) => p.startsWith(P + 'supabase/migrations/') && p.endsWith('.sql')).filter((f) => f.status === 'A')
  if (!migs.length) return res('migration', 'PASS')
  const problems = []
  if (!touched(ctx, (p) => p.startsWith(P + 'supabase/tests/') && p.endsWith('.sql')).length) problems.push('no supabase/tests/*.sql file')
  if (!ctx.release && !/migration/i.test(ctx.prBody || '')) problems.push('PR body must say it contains a migration')
  if (problems.length) return res('migration', 'FAIL', problems.join('; '))
  return res('migration', 'PASS', 'MIGRATION: merge only after the owner says the SQL ran')
}

function checkSkills(ctx) {
  if (ctx.release) return res('skills', 'PASS')
  const bad = touched(ctx, (p) => p.startsWith('.claude/skills/'))
  return bad.length ? res('skills', 'FAIL', `edits .claude/skills: ${bad[0].path}`) : res('skills', 'PASS')
}

function checkAllowScripts(ctx) {
  const pkgs = touched(ctx, (p) => /(^|\/)package\.json$/.test(p))
  const hit = pkgs.find((f) => /^[+-].*allowScripts/m.test(ctx.patch(f.path)))
  return hit ? res('allowScripts', 'FAIL', `allowScripts changed in ${hit.path}`) : res('allowScripts', 'PASS')
}

function checkDexie(ctx) {
  const added = []
  for (const f of touched(ctx, (p) => p.startsWith(P + 'src/db/'))) {
    for (const m of ctx.patch(f.path).matchAll(/^\+.*\.version\(\s*(\d+)\s*\)/gm)) added.push(Number(m[1]))
  }
  if (added.length < 2) return res('dexie versions', 'PASS')
  const sorted = [...added].sort((a, b) => a - b)
  const ok = sorted.every((v, i) => i === 0 || v === sorted[i - 1] + 1)
  return ok ? res('dexie versions', 'PASS') : res('dexie versions', 'WARN', `versions added: ${sorted.join(', ')} (not consecutive)`)
}

const CC = /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([^)]+\))?!?: \S/
function checkNames(ctx) {
  const bad = []
  if (!ctx.release && !/^task\/[a-z0-9][\w.-]*$/i.test(ctx.branch)) bad.push(`branch "${ctx.branch}" should start with task/`)
  const subj = ctx.commits.filter((c) => !CC.test(c) && !/^Merge /.test(c))
  if (subj.length) bad.push(`not Conventional Commits: "${subj[0]}"`)
  return bad.length ? res('branch and commits', 'FAIL', bad.join('; ')) : res('branch and commits', 'PASS')
}

export function runRules(ctx) {
  const cl = has(ctx, P + 'src/data/changelog.ts')
  return [
    cl && !ctx.allowChangelog && !ctx.release
      ? res('changelog', 'FAIL', 'changelog.ts changed; feature PRs add no What\'s New entry')
      : res('changelog', 'PASS'),
    checkStorage(ctx), checkCredits(ctx), checkMigration(ctx), checkSkills(ctx),
    checkAllowScripts(ctx), checkDexie(ctx), checkNames(ctx),
  ]
}
