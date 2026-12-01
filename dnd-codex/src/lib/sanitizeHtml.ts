import DOMPurify from 'dompurify'

// Render-time sanitizer for rich-text HTML that did not come from this device's own editor:
// shared recaps and notes pushed by a GM (`shared_entities.data`), a player's own notes that
// may have arrived through a backup import, and anything else a user can write straight into
// the database or a JSON file. The database can't be trusted to hold safe HTML (RLS lets a
// campaign owner write arbitrary JSON), so every `dangerouslySetInnerHTML` of such content goes
// through `sanitizeHtml` first.
//
// The allowlist is built from what the editor really emits: Tiptap StarterKit (paragraphs,
// headings, lists, bold/italic/underline/strike/code, code blocks, blockquote, rules, links),
// the Image extension, and the app's own nodes (Spoiler, NoteCard, WikiLink). Table tags are
// allowed as well, because the editor can paste them. Everything else is dropped, including
// `<script>`, `<iframe>`, `<object>`, `<embed>`, `<form>`, `<style>`, `<svg>` and `<math>`,
// every `on*` handler, and `style`.
//
// URL rules (enforced in a hook, on top of DOMPurify's own `javascript:` filtering):
//  - `<a href>`: `https:`, `http:`, `mailto:`, `tel:`, or the bare `#` the wiki link uses.
//  - `<img src>`: `https:` or `data:image/{png,jpeg,gif,webp,avif};base64,`. SVG data URLs are
//    refused: an SVG can carry script, and the app never produces one (uploads are re-encoded
//    by `processImageFile`).
//  - `class`: only the names the app's renderer and stylesheet use.

const ALLOWED_TAGS = [
  'p', 'br', 'hr', 'div', 'span',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li',
  'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del', 'code', 'pre', 'blockquote', 'sub', 'sup', 'mark',
  'a', 'img',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption',
]

const ALLOWED_ATTR = [
  'class', 'href', 'target', 'rel', 'src', 'alt', 'title', 'width', 'height', 'start', 'colspan', 'rowspan',
  // The app's own nodes.
  'data-spoiler', 'data-note-card', 'data-round', 'data-label', 'data-wikilink',
]

const LINK_OK = /^(?:https?:|mailto:|tel:|#$)/i
const IMG_OK = /^(?:https:\/\/|data:image\/(?:png|jpe?g|gif|webp|avif);base64,)/i
const CLASS_OK = /^(?:spoiler|spoiler-hidden|wikilink|note-card|nc-[a-z]+|language-[\w-]+)$/

type Purifier = ReturnType<typeof DOMPurify>

/** Build a sanitizer bound to a window. The app uses the browser window; tests can pass another. */
export function createSanitizer(win: Window & typeof globalThis): (html: string) => string {
  const purify: Purifier = DOMPurify(win)

  purify.addHook('afterSanitizeAttributes', (node) => {
    if (!(node instanceof win.Element)) return
    const tag = node.tagName.toLowerCase()

    if (node.hasAttribute('class')) {
      const kept = (node.getAttribute('class') ?? '').split(/\s+/).filter((c) => CLASS_OK.test(c))
      if (kept.length) node.setAttribute('class', kept.join(' '))
      else node.removeAttribute('class')
    }

    if (tag === 'a') {
      const href = (node.getAttribute('href') ?? '').trim()
      if (!LINK_OK.test(href)) node.removeAttribute('href')
      if (node.hasAttribute('target') && node.getAttribute('target') !== '_blank') node.removeAttribute('target')
      if (node.hasAttribute('href') && href !== '#') {
        const rel = new Set((node.getAttribute('rel') ?? '').split(/\s+/).filter(Boolean))
        rel.add('noopener')
        rel.add('noreferrer')
        node.setAttribute('rel', [...rel].join(' '))
      } else {
        node.removeAttribute('target')
        node.removeAttribute('rel')
      }
    } else {
      node.removeAttribute('target')
      node.removeAttribute('rel')
    }

    if (tag === 'img') {
      const src = (node.getAttribute('src') ?? '').trim()
      if (!IMG_OK.test(src)) node.removeAttribute('src')
    }
  })

  return (html: string) =>
    purify.sanitize(html ?? '', {
      ALLOWED_TAGS,
      ALLOWED_ATTR,
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false,
      KEEP_CONTENT: true,
      RETURN_TRUSTED_TYPE: false,
    }) as string
}

let shared: ((html: string) => string) | null = null

/** Sanitize rich-text HTML for `dangerouslySetInnerHTML`. Returns '' outside a browser. */
export function sanitizeHtml(html: string | null | undefined): string {
  if (!html) return ''
  if (typeof window === 'undefined') return ''
  if (!shared) shared = createSanitizer(window)
  return shared(html)
}
