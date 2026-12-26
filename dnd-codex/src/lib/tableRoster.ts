// Who a live message is from (T-284). Broadcast messages say their own sender,
// name and DM flag, so the name and flag are taken from the campaign's member
// list instead, and a sender who isn't on it is ignored. This also keeps the
// receive limits keyed by member. Pure: the caller supplies the list reader.

import { sanitizeName, type PingMsg } from './pings'

export interface RosterRow {
  userId: string
  role: string
  displayName: string
}

/** The list is read again for an unknown sender, at most this often. */
export const RELOAD_MS = 5000

/** The message with the sender's name and DM flag taken from their member row. */
export function fromMember<M extends PingMsg>(m: M, row: RosterRow): M {
  const msg: PingMsg = m
  if (msg.t === 'ctl' || msg.t === 'hello') return m
  const dm = row.role === 'dm'
  // 'Player' is the list's stand-in for a profile with no name.
  const name = sanitizeName(dm && row.displayName === 'Player' ? 'DM' : row.displayName)
  return { ...m, d: dm, ...(msg.t === 'g' ? {} : { n: name }) }
}

export function createTableRoster(load: () => Promise<RosterRow[]>, now: () => number = Date.now) {
  let rows = new Map<string, RosterRow>()
  let loadedAt = -Infinity
  let pending: Promise<void> = Promise.resolve()

  function reload() {
    loadedAt = now()
    pending = load().then(
      (list) => {
        // An empty answer is a failed read (the DM is always a member).
        if (list.length) rows = new Map(list.map((r) => [r.userId, r]))
      },
      () => {},
    )
  }
  reload()

  return {
    /** Hand `m` on once its sender is known; never for a sender who isn't a member. */
    async verify(m: PingMsg, deliver: (v: PingMsg) => void): Promise<void> {
      if (m.t === 'ctl' || m.t === 'hello') return deliver(m)
      let row = rows.get(m.k)
      if (!row) {
        if (now() - loadedAt >= RELOAD_MS) reload()
        await pending
        row = rows.get(m.k)
      }
      if (row) deliver(fromMember(m, row))
    },
  }
}
