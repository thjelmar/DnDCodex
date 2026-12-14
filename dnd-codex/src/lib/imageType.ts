// The only screenshot types a bug report may carry. The type is read from the file's first
// bytes, never from its name or declared type. Shared by the report form, the
// /api/bug-report function and the ticket CLI, so it must stay plain TypeScript.

export interface ScreenshotImage {
  mime: 'image/png' | 'image/jpeg' | 'image/webp'
  ext: 'png' | 'jpg' | 'webp'
  /** The file, base64-encoded. */
  base64: string
}

export const SCREENSHOT_MIMES: readonly string[] = ['image/png', 'image/jpeg', 'image/webp']
export const SCREENSHOT_ERROR = 'The screenshot must be a PNG, JPEG, or WebP image.'

/** The image inside a base64 data URL, or null when it isn't a PNG, JPEG or WebP file. */
export function readScreenshot(dataUrl: unknown): ScreenshotImage | null {
  if (typeof dataUrl !== 'string') return null
  const m = /^data:[^,]*;base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl)
  if (!m) return null
  const base64 = m[1]
  if (base64.length % 4 !== 0) return null
  // 16 base64 characters are the first 12 bytes, enough for all three signatures.
  const head = atob(base64.slice(0, 16))
  if (head.startsWith('\x89PNG\r\n\x1a\n')) return { mime: 'image/png', ext: 'png', base64 }
  if (head.startsWith('\xff\xd8\xff')) return { mime: 'image/jpeg', ext: 'jpg', base64 }
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp', base64 }
  return null
}
