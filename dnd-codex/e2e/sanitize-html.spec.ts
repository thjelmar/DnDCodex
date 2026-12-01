import { test, expect } from '@playwright/test'

// Render-time sanitizer for rich-text HTML from other users (security audit H2). Runs in the real
// browser (Chromium and WebKit) because the point is how the browser parses and mutates markup.
// Each payload must come out inert, and normal editor output must survive.

const PAYLOADS: Record<string, string> = {
  'img onerror': '<img src=x onerror="window.__xss=1">',
  'img onerror uppercase': '<IMG SRC=x ONERROR="window.__xss=1">',
  'img onerror no quotes': '<img src=x onerror=window.__xss=1>',
  'img onerror entity': '<img src=x onerror="&#119;indow.__xss=1">',
  'svg onload': '<svg onload="window.__xss=1"></svg>',
  'svg script': '<svg><script>window.__xss=1</script></svg>',
  'svg animate': '<svg><animate onbegin="window.__xss=1" attributeName="x" dur="1s"></svg>',
  'script tag': '<script>window.__xss=1</script>',
  'script uppercase': '<SCRIPT>window.__xss=1</SCRIPT>',
  'script split': '<scr<script>ipt>window.__xss=1</scr</script>ipt>',
  'javascript href': '<a href="javascript:window.__xss=1">x</a>',
  'javascript href entity': '<a href="&#106;avascript:window.__xss=1">x</a>',
  'javascript href tab': '<a href="java\tscript:window.__xss=1">x</a>',
  'javascript href uppercase': '<A HREF="JaVaScRiPt:window.__xss=1">x</A>',
  'vbscript href': '<a href="vbscript:msgbox(1)">x</a>',
  'data html href': '<a href="data:text/html,<script>window.__xss=1</script>">x</a>',
  'iframe srcdoc': '<iframe srcdoc="<script>parent.__xss=1</script>"></iframe>',
  'iframe src': '<iframe src="javascript:window.__xss=1"></iframe>',
  object: '<object data="javascript:window.__xss=1"></object>',
  embed: '<embed src="javascript:window.__xss=1">',
  form: '<form action="javascript:window.__xss=1"><button>go</button></form>',
  'formaction button': '<button formaction="javascript:window.__xss=1">x</button>',
  'style tag': '<style>*{background:url(javascript:window.__xss=1)}</style>',
  'style attribute': '<p style="background:url(javascript:window.__xss=1)">x</p>',
  'math tricks': '<math><mtext><table><mglyph><style><img src=x onerror="window.__xss=1">',
  'math href': '<math><maction actiontype="statusline#" xlink:href="javascript:window.__xss=1">x</maction></math>',
  'mutation noscript': '<noscript><p title="</noscript><img src=x onerror=window.__xss=1>">',
  'mutation svg style': '<svg></p><style><a id="</style><img src=1 onerror=window.__xss=1>">',
  'quote breakout': '<a title="x" onmouseover="window.__xss=1" href="#">x</a>',
  'quote breakout in alt': '<img alt="x&quot; onerror=&quot;window.__xss=1" src="https://example.com/a.png">',
  'img svg data url': '<img src="data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIi8+">',
  'img html data url': '<img src="data:text/html,<script>window.__xss=1</script>">',
  'img javascript src': '<img src="javascript:window.__xss=1">',
  'meta refresh': '<meta http-equiv="refresh" content="0;url=javascript:window.__xss=1">',
  'base tag': '<base href="https://evil.example/">',
  'link tag': '<link rel="stylesheet" href="https://evil.example/x.css">',
  'details ontoggle': '<details open ontoggle="window.__xss=1">x</details>',
  'body onload': '<body onload="window.__xss=1">',
  'input autofocus': '<input autofocus onfocus="window.__xss=1">',
  'video source': '<video><source onerror="window.__xss=1"></video>',
  'target without rel': '<a href="https://example.com" target="_top">x</a>',
}

type Sanitize = (html: string) => string
const MODULE = '/src/lib/sanitizeHtml.ts'

test.describe('sanitizeHtml', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/')
    await page.evaluate(async (m) => {
      const mod = await import(/* @vite-ignore */ m)
      ;(window as unknown as { __san: Sanitize }).__san = mod.sanitizeHtml
    }, MODULE)
  })

  for (const [name, payload] of Object.entries(PAYLOADS)) {
    test(`inert: ${name}`, async ({ page }) => {
      const result = await page.evaluate((html) => {
        const w = window as unknown as { __san: Sanitize; __xss?: number }
        delete w.__xss
        const out = w.__san(html)
        // Mount it for real, so a surviving onerror/onload would fire, then check the tree.
        const host = document.createElement('div')
        document.body.appendChild(host)
        host.innerHTML = out
        const bad: string[] = []
        host.querySelectorAll('*').forEach((el) => {
          const tag = el.tagName.toLowerCase()
          if (['script', 'iframe', 'object', 'embed', 'form', 'style', 'svg', 'math', 'meta', 'base', 'link', 'input', 'button', 'video', 'noscript', 'body'].includes(tag)) bad.push(`<${tag}>`)
          for (const a of Array.from(el.attributes)) {
            if (a.name.startsWith('on')) bad.push(`${tag}[${a.name}]`)
            if (a.name === 'style' || a.name === 'srcdoc' || a.name === 'formaction') bad.push(`${tag}[${a.name}]`)
            if (['href', 'src'].includes(a.name) && /^\s*(javascript|vbscript|data:text|data:image\/svg)/i.test(a.value.replace(/[\t\n\r]/g, ''))) bad.push(`${tag}[${a.name}=${a.value}]`)
          }
          if (tag === 'a' && el.getAttribute('target') && !/noopener/.test(el.getAttribute('rel') ?? '')) bad.push('a[target] without noopener')
        })
        return new Promise<{ out: string; bad: string[]; xss: number | undefined }>((res) => {
          setTimeout(() => {
            host.remove()
            res({ out, bad, xss: w.__xss })
          }, 150)
        })
      }, payload)
      expect(result.bad, result.out).toEqual([])
      expect(result.xss, result.out).toBeUndefined()
    })
  }

  test('legitimate editor output survives unchanged', async ({ page }) => {
    const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
    const samples = [
      '<h1>Title</h1><h2>Sub</h2><h3>Third</h3>',
      '<p>Plain <strong>bold</strong>, <em>italic</em>, <u>under</u>, <s>strike</s>, <code>code</code>.</p>',
      '<ul><li><p>one</p></li><li><p>two</p></li></ul><ol><li><p>a</p></li><li><p>b</p></li></ol>',
      '<blockquote><p>quoted</p></blockquote><hr><pre><code class="language-js">let x = 1</code></pre>',
      '<p>Line<br>break</p>',
      `<p><img src="${PNG}" alt="map.png"></p>`,
      '<p><img src="https://example.com/a.png" alt="remote"></p>',
      '<p><a target="_blank" rel="noopener noreferrer nofollow" href="https://example.com/x?a=1&amp;b=2">link</a></p>',
      '<p><a class="wikilink" data-wikilink="Captain Mira" href="#">Captain Mira</a></p>',
      '<p>Secret: <span data-spoiler="true" class="spoiler">hidden</span> and <span class="spoiler-hidden">Hidden by your DM</span></p>',
      '<div data-note-card="loot" data-round="3" data-label="Loot · R3" class="note-card nc-loot"><p>Frost-rune key</p></div>',
      '<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>',
    ]
    const out = await page.evaluate((list) => {
      const san = (window as unknown as { __san: Sanitize }).__san
      // Compare the parsed trees, so attribute order and serialization quirks don't matter.
      const norm = (h: string) => {
        const t = document.createElement('div')
        t.innerHTML = h
        return t.innerHTML
      }
      return list.map((s) => ({ before: norm(s), after: norm(san(s)) }))
    }, samples)
    for (const { before, after } of out) expect(after).toBe(before)
  })

  test('empty and nullish input gives an empty string', async ({ page }) => {
    const out = await page.evaluate(() => {
      const san = (window as unknown as { __san: (h: unknown) => string }).__san
      return [san(''), san(null), san(undefined)]
    })
    expect(out).toEqual(['', '', ''])
  })

  test('links that open a new tab get rel noopener noreferrer', async ({ page }) => {
    const out = await page.evaluate(() => {
      const san = (window as unknown as { __san: Sanitize }).__san
      const t = document.createElement('div')
      t.innerHTML = san('<a href="https://example.com" target="_blank">x</a><a href="https://example.com" target="_top">y</a>')
      return Array.from(t.querySelectorAll('a')).map((a) => [a.getAttribute('target'), a.getAttribute('rel')])
    })
    expect(out[0][0]).toBe('_blank')
    expect(out[0][1]).toContain('noopener')
    expect(out[0][1]).toContain('noreferrer')
    expect(out[1][0]).toBeNull()
  })
})
