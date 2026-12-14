// The ticket CLI writes report screenshots to disk. It only ever writes PNG, JPEG or WebP
// files, judged by their first bytes, including for reports stored before the server checked.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { saveScreenshot } from './lib/screenshot.mjs'

const dataUrl = (mime, data) => `data:${mime};base64,${Buffer.from(data).toString('base64')}`
const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]
const jpg = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]
const webp = Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 ', 'binary')

function inTempDir(run) {
  const dir = mkdtempSync(join(tmpdir(), 'shot-'))
  try {
    run(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

for (const [ext, data] of [['png', png], ['jpg', jpg], ['webp', webp]]) {
  test(`saves a ${ext} image under its detected extension, whatever its label says`, () => {
    inTempDir((dir) => {
      const file = saveScreenshot(dataUrl('image/bat', data), dir, 'T-1')
      assert.equal(file, join(dir, `T-1.${ext}`))
      assert.deepEqual(readdirSync(dir), [`T-1.${ext}`])
    })
  })
}

test('writes nothing for HTML, EXE, SVG, a mislabeled file or a non-data URL', () => {
  inTempDir((dir) => {
    for (const stored of [
      dataUrl('image/html', '<!doctype html>'),
      dataUrl('image/exe', 'MZ\x90\x00'),
      dataUrl('image/svg+xml', '<svg/>'),
      dataUrl('image/png', '<script>alert(1)</script>'),
      'https://example.test/shot.png',
      null,
    ]) {
      assert.equal(saveScreenshot(stored, dir, 'T-1'), null, String(stored))
    }
    assert.deepEqual(readdirSync(dir), [])
  })
})
