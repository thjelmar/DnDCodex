import { useEffect, useRef, useState } from 'react'
import { exitDemo, onDemoBlocked } from '../lib/demo'
import { APP_ORIGIN } from '../lib/legacyOrigin'
import { Icon } from './Icon'

/**
 * Persistent top banner shown while the app runs in demo mode (T-32). Makes it
 * obvious this is a sample and offers a one-click exit to the real site.
 */
export function DemoBanner() {
  return (
    <div className="demo-banner">
      <span className="demo-banner-text">
        <Icon name="sparkles" size={14} color="currentColor" />{' '}
        <span className="demo-long">You're exploring the <strong>demo</strong> — sample data, and changes aren't saved.</span>
        <span className="demo-short">Demo: sample data, not saved</span>
      </span>
      <button className="demo-banner-exit" onClick={() => exitDemo()}>
        Exit to the real site <Icon name="chevron-right" size={13} color="currentColor" />
      </button>
    </div>
  )
}

/**
 * Global toast that fires whenever a disabled write is attempted in the demo
 * (via notifyDemoBlocked). Clickable → exits to the real site.
 */
export function DemoBlockedToast() {
  const [visible, setVisible] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return onDemoBlocked(() => {
      setVisible(true)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setVisible(false), 4000)
    })
  }, [])

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  if (!visible) return null
  return (
    <button className="demo-toast" onClick={() => exitDemo()}>
      <Icon name="sparkles" size={14} color="currentColor" />
      <span>
        That's off in the demo. <u>Try it on the real site →</u>
      </span>
    </button>
  )
}

/**
 * Notice shown only on the original address (dndcodex.pages.dev) while players
 * move to app.squonkstable.com (T-151). Browser data is per origin, so players
 * back up or sync first. It makes no network request and never touches Supabase.
 */
export function OldOriginNotice() {
  return (
    <div className="demo-banner legacy-banner" role="status">
      <span className="demo-banner-text">
        <span className="demo-long">
          Squonk's Table is moving to <strong>app.squonkstable.com</strong>. Your data lives in this browser, so
          back it up or sync it first.
        </span>
        <span className="demo-short">Moving to app.squonkstable.com. Back up first.</span>
      </span>
      <a className="demo-banner-exit" href="#/backup">
        Back up <Icon name="chevron-right" size={13} color="currentColor" />
      </a>
      <a className="demo-banner-exit" href={`${APP_ORIGIN}/`}>
        Open new address
      </a>
    </div>
  )
}
