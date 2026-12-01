// Redirects the original address (dndcodex.pages.dev) to the new app address (T-151).
//
// - Only the exact legacy host is touched. dev.dndcodex.pages.dev, PR previews
//   (<hash>.dndcodex.pages.dev) and app.squonkstable.com pass straight through.
// - /api/* is never redirected, so calendar subscriptions (webcal://dndcodex.pages.dev/
//   api/calendar?...) keep working, and so does the reminders tick.
// - ?legacy=1 skips the redirect, as an escape hatch to reach the old browser data
//   to export it (https://dndcodex.pages.dev/?legacy=1#/backup).
// - The redirect is OFF until the owner sets the Pages environment variable
//   REDIRECT_OLD_HOST=on (Production). Until then the app shows a "back up first"
//   notice on the old address (src/components/OldOriginNotice.tsx). It is a 302 so
//   it can be rolled back without browsers caching it.
// - While the redirect is off, the old address still serves the app. It answers with
//   X-Robots-Tag: noindex, nofollow so search engines don't index a second copy of
//   the app next to app.squonkstable.com (security audit M7).
// The URL hash (#/join/CODE and other routes) survives, because browsers carry the
// fragment across a redirect that has none of its own.

import { APP_ORIGIN, LEGACY_HOST } from './_site'

interface Env {
  REDIRECT_OLD_HOST?: string
}

export const onRequest: (context: {
  request: Request
  env: Env
  next: () => Promise<Response>
}) => Promise<Response> = async (context) => {
  const url = new URL(context.request.url)
  const isLegacy = url.hostname === LEGACY_HOST
  const isApi = url.pathname === '/api' || url.pathname.startsWith('/api/')
  if (
    isLegacy &&
    !isApi &&
    !url.searchParams.has('legacy') &&
    context.env.REDIRECT_OLD_HOST === 'on'
  ) {
    return Response.redirect(`${APP_ORIGIN}${url.pathname}${url.search}`, 302)
  }
  const res = await context.next()
  if (!isLegacy) return res
  // Copy the response so the header is settable even if the original is immutable.
  const out = new Response(res.body, res)
  out.headers.set('X-Robots-Tag', 'noindex, nofollow')
  return out
}
