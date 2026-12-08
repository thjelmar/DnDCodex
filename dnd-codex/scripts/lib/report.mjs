// Report formatting and small helpers for verify.mjs. Pure.
const MAX_LINES = 25

export function parseArgs(argv) {
  const o = { base: 'origin/dev', fast: false, e2e: false, allowChangelog: false, release: false }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--base') o.base = argv[++i]
    else if (argv[i] === '--fast') o.fast = true
    else if (argv[i] === '--e2e') o.e2e = true
    else if (argv[i] === '--release') o.release = true
    else if (argv[i] === '--allow-changelog') o.allowChangelog = true
  }
  return o
}

const SECRET_PATTERNS = [
  /sk_live_\w{6,}/, /service_role/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/,
]
export function scanSecrets(patch) {
  const hits = []
  for (const line of patch.split('\n')) {
    if (!line.startsWith('+') || line.startsWith('+++')) continue
    if (SECRET_PATTERNS.some((re) => re.test(line))) hits.push(line.slice(1, 60))
  }
  return hits
}

const oneLine = (s, n = 90) => String(s).replace(/\s+/g, ' ').trim().slice(0, n)

export function formatReport({ branch, base, fileCount, results, preview, files, logsDir }) {
  const fails = results.filter((r) => r.status === 'FAIL').length
  const head = `verify  ${branch} vs ${base}  (${fileCount} files)`
  const tail = [
    `Preview: ${preview || 'none (no open PR or preview not ready yet)'}`,
    `Files:   ${files.length ? oneLine(files.slice(0, 3).join(', '), 120) + (files.length > 3 ? ` (+${files.length - 3} more)` : '') : 'none'}`,
    `Result:  ${fails ? `FAIL (${fails} of ${results.length})` : 'PASS'}. Logs: ${logsDir}`,
  ]
  const room = MAX_LINES - 1 - tail.length
  const lines = results.map((r) => {
    const d = r.detail ? (r.status === 'SKIP' ? ` (${oneLine(r.detail)})` : `: ${oneLine(r.detail)}`) : ''
    return `${r.status.padEnd(4)}  ${r.name}${d}`
  })
  let shown = lines
  if (lines.length > room) {
    // Keep failures first when there is not enough room.
    const order = (l) => (l.startsWith('FAIL') ? 0 : l.startsWith('WARN') ? 1 : 2)
    shown = [...lines].sort((a, b) => order(a) - order(b)).slice(0, room - 1)
    shown.push(`...and ${lines.length - shown.length} more lines (see logs)`)
  }
  return [head, ...shown, ...tail].join('\n')
}
