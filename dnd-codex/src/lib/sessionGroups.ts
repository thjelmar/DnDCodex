/** The Sessions list, split by date (T-271). Worked out from each session's own date. */
export interface Dated {
  date: string
}

export interface SessionGroups<T extends Dated> {
  /** Today or later, soonest first. Sessions with no date go last. */
  upcoming: T[]
  /** Before today, newest first. */
  past: T[]
}

/**
 * `today` is the user's local day as YYYY-MM-DD (see `todayISODate`). Dates in
 * that format compare correctly as plain text. A session with no date has not
 * been scheduled yet, so it counts as upcoming. The sort is stable, so
 * sessions on the same day keep the order they came in.
 */
export function groupSessions<T extends Dated>(sessions: T[], today: string): SessionGroups<T> {
  const upcoming: T[] = []
  const past: T[] = []
  for (const s of sessions) (s.date && s.date < today ? past : upcoming).push(s)
  upcoming.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'))
  past.sort((a, b) => b.date.localeCompare(a.date))
  return { upcoming, past }
}
