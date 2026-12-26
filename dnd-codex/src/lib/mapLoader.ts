// Loads one map picture at a time for the players' board. Downloads can finish out of order, so
// only the result of the latest request is shown; an older one is released and ignored.

export interface LoadedMap {
  url: string | null
  /** Frees the URL (an object URL) once it's replaced or no longer wanted. */
  release?: () => void
}

export function createMapLoader(show: (url: string | null) => void) {
  let key: string | null = null
  let latest = 0
  let release: (() => void) | undefined

  const clear = () => {
    release?.()
    release = undefined
  }

  return {
    /** Show the map called `next` (null for none), fetched by `fetch` if it's a new one. */
    async load(next: string | null, fetch: () => Promise<LoadedMap>): Promise<void> {
      if (next === key) return
      key = next
      const request = ++latest
      clear()
      if (next === null) {
        show(null)
        return
      }
      const got = await fetch()
      if (request !== latest) {
        got.release?.()
        return
      }
      release = got.release
      show(got.url)
    },
    /** Forget the current map; a download still in flight is dropped when it lands. */
    reset(): void {
      latest++
      key = null
      clear()
    },
  }
}
