// Per-channel state and send limits for the voice bot (T-304). Pure logic with
// no Discord or network calls, so it can be tested (see channels.test.js).

/** Re-send an unchanged roster this often while people are in the channel. */
export const HEARTBEAT_MS = 15_000
/** How many times an emptied channel's empty roster is sent. */
export const EMPTY_SENDS = 3

export const channelKey = ({ guildId, channelId }) => `${guildId}/${channelId}`

const newState = ({ guildId, channelId }) => ({
  guildId,
  channelId,
  speaking: new Set(),
  /** When the channel last went from empty to having people, or null. */
  busySince: null,
  inFlight: false,
  lastSentAt: -Infinity,
  lastSignature: '',
  // A channel that was never busy owes no empty roster.
  emptySent: EMPTY_SENDS,
})

/**
 * Make `states` match the watch list, keeping the state of channels that stay.
 * Returns the states that were dropped.
 */
export function syncWatchList(states, list) {
  const wanted = new Map(list.map((c) => [channelKey(c), c]))
  const dropped = []
  for (const [key, state] of states) {
    if (wanted.has(key)) continue
    states.delete(key)
    dropped.push(state)
  }
  for (const [key, channel] of wanted) if (!states.has(key)) states.set(key, newState(channel))
  return dropped
}

/**
 * Should this channel's roster be sent now? When it says yes, it records the
 * send, so call it once per send. At most one send per `minGapMs`; a change goes
 * out as soon as that allows; with people in the channel and nothing changing,
 * every 15 seconds; after it empties, the empty roster three times, 15 seconds
 * apart.
 */
export function takeSend(state, roster, now, minGapMs) {
  const occupied = roster.members.length > 0
  if (occupied) {
    state.emptySent = 0
    state.busySince ??= now
  } else {
    state.busySince = null
    state.speaking.clear()
  }
  if (state.inFlight) return false
  const since = now - state.lastSentAt
  if (since < minGapMs) return false
  const signature = JSON.stringify([roster.members, roster.recording])
  if (occupied) {
    if (signature === state.lastSignature && since < HEARTBEAT_MS) return false
  } else {
    if (state.emptySent >= EMPTY_SENDS) return false
    if (signature === state.lastSignature && since < HEARTBEAT_MS) return false
    state.emptySent += 1
  }
  state.lastSentAt = now
  state.lastSignature = signature
  return true
}

/**
 * The channel to join in one server: stay in the current one while it has
 * people, otherwise take the one that has been busy longest. A Discord bot can
 * be in only one voice channel per server. Null means leave.
 * `humans(state)` counts the people (not bots) in a channel.
 */
export function pickChannel(states, guildId, currentChannelId, humans) {
  const busy = [...states.values()].filter((s) => s.guildId === guildId && humans(s) > 0)
  if (busy.some((s) => s.channelId === currentChannelId)) return currentChannelId
  busy.sort((a, b) => (a.busySince ?? Infinity) - (b.busySince ?? Infinity))
  return busy[0]?.channelId ?? null
}

/** Count wrong /link codes per server: `max` in `windowMs` blocks further tries. */
export function createAttemptLimiter(max = 5, windowMs = 10 * 60_000) {
  const failures = new Map()
  const recent = (guildId, now) => (failures.get(guildId) ?? []).filter((t) => now - t < windowMs)
  return {
    blocked: (guildId, now = Date.now()) => recent(guildId, now).length >= max,
    fail: (guildId, now = Date.now()) => failures.set(guildId, [...recent(guildId, now), now]),
  }
}

/**
 * The linked servers the bot is no longer in. `inGuild(id)` must answer true for
 * a server that is only unavailable (a Discord outage is not a removal).
 */
export function removedGuilds(list, inGuild) {
  return [...new Set(list.map((c) => c.guildId))].filter((id) => !inGuild(id))
}
