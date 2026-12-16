import { useEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react'

/**
 * For a page that swaps one map editor for another (T-238). Each editor is new, so what the
 * DM had open (the side panel, its tab, the notes) would reset. The page holds it here, as
 * `useKeepFullScreen` does for full screen, and each editor starts from what the last had.
 */
export type KeptState = MutableRefObject<Record<string, unknown>>

export function useKeptStore(): KeptState {
  return useRef<Record<string, unknown>>({})
}

/** `useState` that starts from the value the previous editor left under `key`. */
export function useKeptState<T>(store: KeptState | undefined, key: string, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() =>
    store && key in store.current ? (store.current[key] as T) : initial instanceof Function ? initial() : initial,
  )
  useEffect(() => {
    if (store) store.current[key] = value
  }, [store, key, value])
  return [value, setValue]
}
