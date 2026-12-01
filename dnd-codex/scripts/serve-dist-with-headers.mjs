// Serves dist/ on a local port and applies the rules in dist/_headers, so you can check the
// security headers and watch the console for CSP violations before deploying.
// Usage: npm run build && node scripts/serve-dist-with-headers.mjs [dir] [port]
import { createServer } from 'node:http'
import { readFileSync, existsSync, statSync } from 'node:fs'
import { join, extname, normalize } from 'node:path'

const dir = process.argv[2] ?? 'dist'
const port = Number(process.argv[3] ?? 4173)
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain', '.webp': 'image/webp' }

// Parse _headers: a path line starts a block, indented lines are headers, "! Name" detaches.
const rules = []
for (const line of readFileSync(join(dir, '_headers'), 'utf8').split('\n')) {
  if (!line.trim() || line.trim().startsWith('#')) continue
  if (!/^\s/.test(line)) rules.push({ pattern: line.trim(), set: [], detach: [] })
  else if (line.trim().startsWith('!')) rules.at(-1).detach.push(line.trim().slice(1).trim())
  else { const i = line.indexOf(':'); rules.at(-1).set.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]) }
}
const matches = (pattern, path) => {
  const re = new RegExp('^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$')
  return re.test(path)
}

createServer((req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let file = join(dir, normalize(path))
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html')
  const found = existsSync(file)
  if (!found) file = join(dir, existsSync(join(dir, '404.html')) ? '404.html' : 'index.html')
  const headers = { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'access-control-allow-origin': '*' }
  for (const r of rules) if (matches(r.pattern, path)) {
    for (const [k, v] of r.set) headers[k.toLowerCase()] = v
    for (const k of r.detach) delete headers[k.toLowerCase()]
  }
  res.writeHead(found ? 200 : 404, headers)
  res.end(readFileSync(file))
}).listen(port, () => console.log(`Serving ${dir} with its _headers on http://localhost:${port}`))
