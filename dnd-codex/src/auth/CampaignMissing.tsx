import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { useAuth } from './AuthProvider'
import { SignInModal } from './AccountArea'
import { getLastUserId } from '../lib/accountScope'
import { isDemo } from '../lib/demo'

/**
 * What a DM campaign page shows when the campaign isn't on this device. Signed
 * out after having been signed in here, the campaign most likely lives in the
 * account, so this asks the DM to sign in instead of saying the campaign doesn't
 * exist, which read as if it was deleted (T-178).
 */
export function CampaignMissing() {
  const { configured, loading, user } = useAuth()
  const [signingIn, setSigningIn] = useState(false)
  if (loading) return <div className="content faint">Loading…</div>

  const signedOut = configured && !isDemo() && !user && getLastUserId() !== null
  if (signedOut) {
    return (
      <div className="content">
        <div className="empty">
          <div className="big"><Icon name="lock" size={40} strokeWidth={1.4} /></div>
          <h2>You’re signed out</h2>
          <p>Sign in again to open this campaign. Nothing was deleted.</p>
          <div className="row" style={{ gap: 8, justifyContent: 'center' }}>
            <button className="btn primary" onClick={() => setSigningIn(true)}>Sign in</button>
            <Link className="btn" to="/">Back to campaigns</Link>
          </div>
        </div>
        {signingIn && <SignInModal onClose={() => setSigningIn(false)} />}
      </div>
    )
  }

  return (
    <div className="content">
      <div className="empty">
        <div className="big"><Icon name="map" size={40} strokeWidth={1.4} /></div>
        <p>That campaign doesn't exist.</p>
        <Link className="btn" to="/">Back to campaigns</Link>
      </div>
    </div>
  )
}
