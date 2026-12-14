// Saves a ticket's stored screenshot for `tickets show`. Only PNG, JPEG and WebP files are
// ever written, under the extension their bytes show, whatever the stored report says.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readScreenshot } from '../../src/lib/imageType.ts'

/** Writes `<dir>/<name>.<png|jpg|webp>` and returns its path, or null if nothing was written. */
export function saveScreenshot(dataUrl, dir, name) {
  const image = readScreenshot(dataUrl)
  if (!image) return null
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `${name}.${image.ext}`)
  writeFileSync(file, Buffer.from(image.base64, 'base64'))
  return file
}
