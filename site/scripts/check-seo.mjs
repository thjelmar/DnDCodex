// Checks the built site in dist/: every page needs exactly one h1, a unique title, a meta
// description, and a canonical URL on the bare domain that matches the page's own path.
// Also checks robots.txt and the sitemap. Exits 1 on any failure.
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const dist = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist')
const HOST = 'https://squonkstable.com'
const errors = []

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}

if (!existsSync(dist)) {
  console.error('No dist/ folder. Run "npm run build" first.')
  process.exit(1)
}

const pages = walk(dist).filter((f) => f.endsWith('.html'))
for (const required of ['index.html', 'about/index.html', 'privacy/index.html', 'credits/index.html', 'ai/index.html', '404.html']) {
  if (!existsSync(join(dist, required))) errors.push(`${required} missing from the build`)
}
const titles = new Map()

for (const file of pages) {
  const rel = relative(dist, file).split(sep).join('/')
  const html = readFileSync(file, 'utf8')
  const fail = (msg) => errors.push(`${rel}: ${msg}`)

  const h1s = html.match(/<h1[\s>]/g) || []
  if (h1s.length !== 1) fail(`expected 1 <h1>, found ${h1s.length}`)

  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1]?.trim()
  if (!title) fail('missing <title>')
  else if (titles.has(title)) fail(`duplicate title "${title}" (also ${titles.get(title)})`)
  else titles.set(title, rel)

  const desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1]?.trim()
  if (!desc) fail('missing meta description')
  else if (desc.length > 200) fail(`description is ${desc.length} characters (max 200)`)

  const canonical = (html.match(/<link rel="canonical" href="([^"]*)"/) || [])[1]
  const path = '/' + rel.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '')
  const expected = rel === '404.html' ? null : HOST + path
  if (!canonical) fail('missing canonical link')
  else if (!canonical.startsWith(HOST + '/')) fail(`canonical is not on ${HOST}: ${canonical}`)
  else if (expected && canonical !== expected) fail(`canonical ${canonical} should be ${expected}`)

  if (!/property="og:title"/.test(html) || !/property="og:image"/.test(html)) fail('missing Open Graph tags')
}

if (!existsSync(join(dist, 'robots.txt'))) errors.push('robots.txt missing')
else if (!/Sitemap:\s*https:\/\/squonkstable\.com\//.test(readFileSync(join(dist, 'robots.txt'), 'utf8')))
  errors.push('robots.txt has no Sitemap line on the bare domain')

if (!existsSync(join(dist, 'sitemap-index.xml'))) errors.push('sitemap-index.xml missing')
else {
  const sm = readdirSync(dist).filter((f) => /^sitemap-\d+\.xml$/.test(f))
  const all = sm.map((f) => readFileSync(join(dist, f), 'utf8')).join('')
  if (!all.includes(`<loc>${HOST}/</loc>`)) errors.push('sitemap does not list the home page')
  for (const p of ['/about/', '/privacy/', '/credits/', '/ai/'])
    if (!all.includes(`<loc>${HOST}${p}</loc>`)) errors.push(`sitemap does not list ${p}`)
  if (all.includes('/404')) errors.push('sitemap lists the 404 page')
}

if (errors.length) {
  console.error('SEO check failed:\n- ' + errors.join('\n- '))
  process.exit(1)
}
console.log(`SEO check passed for ${pages.length} page(s).`)
