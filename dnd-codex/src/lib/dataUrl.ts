// Converts a `data:` URL to a Blob without `fetch` (security audit 2, I-A).
// The app's Content-Security-Policy limits `connect-src` to the app and its APIs,
// with no `data:`, so an enforced policy blocks `fetch(dataUrl)`. This decodes the
// URL in place instead and matches what `fetch(dataUrl).blob()` returns: the same
// bytes, and the MIME type as written (lowercased), or the data URL default.

const DEFAULT_TYPE = 'text/plain;charset=US-ASCII'

/** Percent-decodes `s` into bytes. Characters outside ASCII become their UTF-8 bytes. */
function percentDecode(s: string): Uint8Array<ArrayBuffer> {
  const out: number[] = []
  const utf8 = new TextEncoder()
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '%' && /^[0-9a-fA-F]{2}$/.test(s.slice(i + 1, i + 3))) {
      out.push(parseInt(s.slice(i + 1, i + 3), 16))
      i += 2
    } else {
      const code = s.codePointAt(i)!
      if (code < 0x80) out.push(code)
      else {
        const c = String.fromCodePoint(code)
        out.push(...utf8.encode(c))
        i += c.length - 1
      }
    }
  }
  return Uint8Array.from(out)
}

/**
 * Returns the Blob a `data:` URL holds. Throws a TypeError for anything that isn't a
 * well-formed data URL, as `fetch` does, so callers' existing error handling still applies.
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const match = /^data:([^,]*),(.*)$/is.exec(dataUrl.trim())
  if (!match) throw new TypeError('Not a data URL.')
  let meta = match[1].trim()
  const body = match[2]
  const base64 = /;\s*base64$/i.test(meta)
  if (base64) meta = meta.replace(/;\s*base64$/i, '').trim()
  const type = meta && !meta.startsWith(';') ? meta.toLowerCase() : DEFAULT_TYPE

  let bytes: Uint8Array<ArrayBuffer> = percentDecode(body)
  if (base64) {
    let text = ''
    for (const b of bytes) text += String.fromCharCode(b)
    text = text.replace(/[\t\n\f\r ]/g, '')
    let bin: string
    try {
      bin = atob(text)
    } catch {
      throw new TypeError('The data URL has invalid base64.')
    }
    bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  }
  return new Blob([bytes], { type })
}
