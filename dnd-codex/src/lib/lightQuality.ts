import { useSyncExternalStore } from 'react'

// How much the lighting picture costs on this device (T-249). It changes drawing only, never
// who can see what.

export type LightQuality = 'auto' | 'low'
const KEY = 'codex.lightQuality'
const listeners = new Set<() => void>()

function read(): LightQuality {
  try {
    return localStorage.getItem(KEY) === 'low' ? 'low' : 'auto'
  } catch {
    return 'auto'
  }
}

export function setLightQuality(q: LightQuality) {
  try {
    localStorage.setItem(KEY, q)
  } catch {
    // Private mode: the choice just isn't kept.
  }
  listeners.forEach((l) => l())
}

export function useLightQuality(): LightQuality {
  return useSyncExternalStore((l) => {
    listeners.add(l)
    return () => listeners.delete(l)
  }, read)
}

/** The picture's longest side and how many lights are drawn. Auto picks the low ones on a small device. */
export function lightCaps(q: LightQuality): { maxSide: number; maxLights: number } {
  const nav = navigator as Navigator & { deviceMemory?: number }
  const slow = (nav.deviceMemory ?? 8) <= 4 || (nav.hardwareConcurrency ?? 8) <= 4
  return q === 'low' || slow ? { maxSide: 900, maxLights: 12 } : { maxSide: 1800, maxLights: 24 }
}
