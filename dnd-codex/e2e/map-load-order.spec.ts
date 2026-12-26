import { expect, test } from '@playwright/test'
import { createMapLoader, type LoadedMap } from '../src/lib/mapLoader'

// The players' board loads the map picture of whatever is on show. When the GM switches maps
// quickly, a download for an earlier map can finish (or fail) after a newer one.

function deferred() {
  let resolve!: (m: LoadedMap) => void
  const promise = new Promise<LoadedMap>((r) => (resolve = r))
  return { promise, resolve }
}

function setup() {
  const shown: (string | null)[] = []
  const released: string[] = []
  const loader = createMapLoader((url) => shown.push(url))
  const map = (url: string): LoadedMap => ({ url, release: () => released.push(url) })
  return { shown, released, loader, map }
}

test('a late download does not replace the newer map', async () => {
  const { shown, released, loader, map } = setup()
  const first = deferred()
  const second = deferred()
  const a = loader.load('a', () => first.promise)
  const b = loader.load('b', () => second.promise)
  second.resolve(map('url-b'))
  await b
  first.resolve(map('url-a'))
  await a
  expect(shown).toEqual(['url-b'])
  expect(released).toEqual(['url-a'])
})

test('a late failed download does not blank the newer map', async () => {
  const { shown, loader, map } = setup()
  const first = deferred()
  const a = loader.load('a', () => first.promise)
  await loader.load('b', async () => map('url-b'))
  first.resolve({ url: null })
  await a
  expect(shown).toEqual(['url-b'])
})

test('switching back to a map ignores its older download', async () => {
  const { shown, released, loader, map } = setup()
  const first = deferred()
  const a = loader.load('a', () => first.promise)
  await loader.load('b', async () => map('url-b'))
  await loader.load('a', async () => map('url-a2'))
  first.resolve(map('url-a1'))
  await a
  expect(shown).toEqual(['url-b', 'url-a2'])
  expect(released).toEqual(['url-b', 'url-a1'])
})

test('the same map is not downloaded twice, and no map clears the board', async () => {
  const { shown, released, loader, map } = setup()
  let fetches = 0
  const fetchA = async () => {
    fetches++
    return map('url-a')
  }
  await loader.load('a', fetchA)
  await loader.load('a', fetchA)
  await loader.load(null, fetchA)
  expect(fetches).toBe(1)
  expect(shown).toEqual(['url-a', null])
  expect(released).toEqual(['url-a'])
})

test('reset releases the map and drops a download in flight', async () => {
  const { shown, released, loader, map } = setup()
  const slow = deferred()
  await loader.load('a', async () => map('url-a'))
  const b = loader.load('b', () => slow.promise)
  loader.reset()
  slow.resolve(map('url-b'))
  await b
  expect(shown).toEqual(['url-a'])
  expect(released).toEqual(['url-a', 'url-b'])
})
