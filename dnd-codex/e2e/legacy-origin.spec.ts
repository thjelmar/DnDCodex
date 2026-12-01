import { test, expect } from './fixtures'
import { isLegacyOrigin } from '../src/lib/legacyOrigin'
import { onRequest } from '../functions/_middleware'

// T-151: the original address redirects to app.squonkstable.com (when switched on),
// keeps /api/* working, and shows a "back up first" notice until then.

function run(url: string, redirect?: string) {
  const next = async () => new Response('passed through')
  // The middleware only reads request.url, env and next().
  return onRequest({ request: new Request(url), env: { REDIRECT_OLD_HOST: redirect }, next } as never) as Promise<Response>
}

test.describe('legacy origin', () => {
  test('only the exact old host counts as legacy', () => {
    expect(isLegacyOrigin('dndcodex.pages.dev')).toBe(true)
    expect(isLegacyOrigin('dev.dndcodex.pages.dev')).toBe(false)
    expect(isLegacyOrigin('abc123.dndcodex.pages.dev')).toBe(false)
    expect(isLegacyOrigin('app.squonkstable.com')).toBe(false)
    expect(isLegacyOrigin('localhost')).toBe(false)
  })

  test('the redirect is off until REDIRECT_OLD_HOST=on', async () => {
    expect(await (await run('https://dndcodex.pages.dev/')).text()).toBe('passed through')
  })

  test('redirects the old host to the app, keeping path and query', async () => {
    const r = await run('https://dndcodex.pages.dev/some/path?x=1', 'on')
    expect(r.status).toBe(302)
    expect(r.headers.get('location')).toBe('https://app.squonkstable.com/some/path?x=1')
  })

  test('never redirects /api/*, previews, the new host, or ?legacy', async () => {
    for (const u of [
      'https://dndcodex.pages.dev/api/calendar?c=1&t=2',
      'https://dndcodex.pages.dev/api/reminders-tick',
      'https://dev.dndcodex.pages.dev/',
      'https://abc123.dndcodex.pages.dev/',
      'https://app.squonkstable.com/',
      'https://dndcodex.pages.dev/?legacy=1',
    ]) {
      expect(await (await run(u, 'on')).text(), u).toBe('passed through')
    }
  })

  test('the old host is marked noindex while the redirect is off, other hosts are not', async () => {
    for (const u of ['https://dndcodex.pages.dev/', 'https://dndcodex.pages.dev/?legacy=1', 'https://dndcodex.pages.dev/api/calendar?c=1']) {
      expect((await run(u)).headers.get('x-robots-tag'), u).toBe('noindex, nofollow')
    }
    for (const u of ['https://dev.dndcodex.pages.dev/', 'https://abc123.dndcodex.pages.dev/', 'https://app.squonkstable.com/']) {
      expect((await run(u)).headers.get('x-robots-tag'), u).toBeNull()
    }
  })

  test('no notice on localhost or in the demo', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('.legacy-banner')).toHaveCount(0)
  })
})
