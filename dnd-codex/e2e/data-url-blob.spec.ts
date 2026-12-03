import { test, expect } from '@playwright/test'
import { dataUrlToBlob } from '../src/lib/dataUrl'

// Security audit 2, I-A (T-162): data URLs become Blobs without `fetch`, so an
// enforced `connect-src` (no `data:`) can't break them. Pure logic, no browser:
// each case is checked against what `fetch(dataUrl).blob()` returns in Node.

const PNG_1PX =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

async function viaFetch(url: string) {
  const b = await (await fetch(url)).blob()
  return { type: b.type, bytes: Buffer.from(await b.arrayBuffer()) }
}
async function viaHelper(url: string) {
  const b = dataUrlToBlob(url)
  return { type: b.type, bytes: Buffer.from(await b.arrayBuffer()) }
}

test('base64 PNG: same type and bytes as fetch', async () => {
  const got = await viaHelper(PNG_1PX)
  expect(got.type).toBe('image/png')
  expect(got.bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  expect(got).toEqual(await viaFetch(PNG_1PX))
})

test('base64 with an uppercase MIME type, spaces and line breaks', async () => {
  const url = 'data:IMAGE/WEBP;base64,' + 'aGVs bG8g\nd29y bGQ='
  const got = await viaHelper(url)
  expect(got.type).toBe('image/webp')
  expect(got.bytes.toString()).toBe('hello world')
  expect(got).toEqual(await viaFetch(url))
})

test('non-base64 text is percent-decoded', async () => {
  for (const url of [
    'data:text/plain;charset=utf-8,Hello%2C%20world%21',
    'data:text/plain,caf%C3%A9 au lait',
    'data:,no%20type',
    'data:text/plain,café',
    'data:text/plain,dragon 🐉 hoard',
  ]) {
    expect(await viaHelper(url), url).toEqual(await viaFetch(url))
  }
  expect((await viaHelper('data:,no%20type')).bytes.toString()).toBe('no type')
})

test('malformed input throws a TypeError, as fetch rejects', async () => {
  for (const url of ['', 'not a url', 'data:image/png;base64', 'data:image/png;base64,@@@!']) {
    expect(() => dataUrlToBlob(url), url).toThrow(TypeError)
    await expect(viaFetch(url), url).rejects.toThrow()
  }
  // Not a data URL at all: the helper never goes to the network.
  expect(() => dataUrlToBlob('https://example.com/a.png')).toThrow(TypeError)
})
