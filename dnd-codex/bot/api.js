// The app's Discord endpoints, called with the shared secret (T-304). `fetchImpl`
// is swapped out in tests.

export function createApi(appUrl, secret, fetchImpl = fetch) {
  const base = appUrl.replace(/\/+$/, '')
  const call = (path, method, body) =>
    fetchImpl(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${secret}` },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    })
  const fail = (res) => Object.assign(new Error(`the app answered ${res.status}.`), { status: res.status })

  return {
    postRoster: (roster) => call('/api/voice-roster', 'POST', roster),

    /** The channels to watch: [{ guildId, channelId }]. Throws on failure. */
    async watchList(botId) {
      const res = await call(`/api/discord-links?botId=${botId}`, 'GET')
      if (!res.ok) throw fail(res)
      const { channels } = await res.json()
      if (!Array.isArray(channels)) throw new Error('the app sent no channel list.')
      return channels
    },

    /** Redeem a code. The campaign's name, or null for a code that doesn't work. */
    async link(request) {
      const res = await call('/api/discord-link', 'POST', request)
      // A 404 with our JSON body is a bad code; any other is a missing endpoint.
      if (res.status === 404 && (await res.json().catch(() => null))?.error) return null
      if (!res.ok) throw fail(res)
      return (await res.json()).campaign
    },

    /** Remove this bot's links in a server (or one channel). How many were removed. */
    async unlink(request) {
      const res = await call('/api/discord-link', 'DELETE', request)
      if (!res.ok) throw fail(res)
      return (await res.json()).removed
    },
  }
}
