import { useEffect, useState } from 'react'
import { isDemo } from './demo'

// Whether the signed-in account is the maintainer, decided by the server. The old
// build-time owner variable put an email address in the public bundle (audit H1),
// so the client now asks `GET /api/bug-reports?probe=1`, which reuses the same
// `requireAdmin` check as the ticket data and returns only `{ admin: boolean }`.
// This only decides whether to show the Tickets link; the server still gates the data.

// One answer per access token, kept in memory only. Any failure counts as "not admin".
const answers = new Map<string, boolean>()

export async function probeAdmin(token: string, signal?: AbortSignal): Promise<boolean> {
  const cached = answers.get(token)
  if (cached !== undefined) return cached
  try {
    const res = await fetch('/api/bug-reports?probe=1', {
      headers: { authorization: `Bearer ${token}` },
      signal,
    })
    if (!res.ok) return false
    const body = (await res.json()) as { admin?: unknown }
    const admin = body.admin === true
    answers.set(token, admin)
    return admin
  } catch {
    return false
  }
}

/** True only after the server confirms the maintainer. False while loading, signed out, or in the demo. */
export function useIsAdmin(token: string | null | undefined): boolean {
  const [state, setState] = useState<{ token: string; admin: boolean } | null>(null)

  useEffect(() => {
    if (!token || isDemo()) return
    const ctrl = new AbortController()
    void probeAdmin(token, ctrl.signal).then((admin) => {
      if (!ctrl.signal.aborted) setState({ token, admin })
    })
    return () => ctrl.abort()
  }, [token])

  return !!token && !isDemo() && state?.token === token && state.admin
}
