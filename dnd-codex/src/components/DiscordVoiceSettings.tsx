import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Icon } from './Icon'
import { JoinVoiceButton } from './JoinVoiceButton'
import { useAuth } from '../auth/AuthProvider'
import { createDiscordLinkCode, deleteDiscordLink } from '../auth/cloud'
import { db } from '../db/db'
import { botInviteUrl, campaignVoiceRef, formatLinkCode } from '../lib/discord'
import { copyText } from '../lib/copyText'
import { isDemo } from '../lib/demo'
import { supabase } from '../lib/supabase'
import { forgetOldVoiceLink, useDiscordLink } from '../lib/useDiscordLink'
import type { Campaign } from '../db/types'

// DM-only control for linking the campaign's Discord voice channel (T-304). The
// app shows a one-time code; a manager of the Discord server types it in /link.
// Three states: not linked, waiting (code showing), and linked. A campaign with
// only an old pasted link is asked to link again.

/** How long a code lasts (migration 0066). */
const CODE_MS = 15 * 60_000
/** How often to look for the new link while a code is showing. */
const WAITING_POLL_MS = 4000

export function DiscordVoiceSettings({ campaign }: { campaign: Campaign }) {
  const { user } = useAuth()
  const synced = useLiveQuery(async () => Boolean(await db.syncState.get(campaign.id)), [campaign.id])

  if (isDemo()) return <p className="faint voice-note">Discord voice linking is off in the demo.</p>
  if (!supabase || !user || synced === false) {
    return <p className="faint voice-note">To link a Discord voice channel, sign in and turn on sync for this campaign.</p>
  }
  if (synced === undefined) return null
  return <VoiceLink campaign={campaign} />
}

function VoiceLink({ campaign }: { campaign: Campaign }) {
  const [waiting, setWaiting] = useState<{ code: string; expiresAt: number } | null>(null)
  const { link, loaded, failed, refresh } = useDiscordLink(campaign.id, waiting ? WAITING_POLL_MS : undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const old = campaignVoiceRef(campaign)

  // The code did its job: stop showing it and drop the old-style fields.
  useEffect(() => {
    if (!link) return
    setWaiting(null)
    void forgetOldVoiceLink(campaign).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link?.guildId, link?.channelId, campaign.id])

  useEffect(() => {
    if (!waiting) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 5000)
    return () => window.clearInterval(timer)
  }, [waiting])

  async function getCode() {
    setBusy(true)
    setError('')
    setCopied(false)
    try {
      const code = await createDiscordLinkCode(campaign.id)
      setWaiting({ code, expiresAt: Date.now() + CODE_MS })
    } catch {
      setError('Couldn’t get a code. Check your connection, then try again.')
    } finally {
      setBusy(false)
    }
  }

  async function unlink() {
    setBusy(true)
    setError('')
    try {
      await deleteDiscordLink(campaign.id)
      await forgetOldVoiceLink(campaign)
    } catch {
      setError('Couldn’t unlink. Check your connection, then try again.')
    } finally {
      // Show what's stored now, even if only part of the unlink worked.
      await refresh()
      setBusy(false)
    }
  }

  const errorLine = error && <div className="danger-text voice-note" role="alert">{error}</div>

  if (!loaded) return <p className="faint voice-note">Checking the Discord link…</p>
  if (failed) {
    return (
      <div className="voice-link">
        <p className="faint voice-note">Couldn’t check the Discord link.</p>
        <button className="btn ghost small" onClick={() => void refresh()}>Try again</button>
      </div>
    )
  }

  if (link) {
    const name = [link.channelName, link.guildName].filter(Boolean).join(' · ') || 'Voice channel linked'
    return (
      <div className="voice-link">
        <div className="row wrap" style={{ gap: 8 }}>
          <span className="link-chip">
            <span className="link-chip-open">
              <Icon name="headphones" size={13} /> {name}
            </span>
          </span>
          <JoinVoiceButton channel={link} />
          <button className="btn ghost small" onClick={() => void unlink()} disabled={busy}>Unlink</button>
        </div>
        {errorLine}
      </div>
    )
  }

  if (waiting) {
    const minutes = Math.ceil((waiting.expiresAt - now) / 60_000)
    const shown = formatLinkCode(waiting.code)
    const command = `/link code:${shown} channel:#your-channel`
    const invite = botInviteUrl(import.meta.env.VITE_DISCORD_BOT_ID)
    if (minutes <= 0) {
      return (
        <div className="voice-link">
          <p className="faint voice-note">That code expired.</p>
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn primary small" onClick={() => void getCode()} disabled={busy}>Get a new code</button>
            <button className="btn ghost small" onClick={() => setWaiting(null)}>Cancel</button>
          </div>
          {errorLine}
        </div>
      )
    }
    return (
      <div className="voice-link">
        <div className="voice-code-line">
          Code <strong className="voice-code">{shown}</strong>
          <span className="faint"> · expires in {minutes} {minutes === 1 ? 'minute' : 'minutes'}</span>
        </div>
        {invite && (
          <a className="btn ghost small" href={invite} target="_blank" rel="noreferrer noopener">
            <Icon name="plus" size={13} /> Add the bot to your server
          </a>
        )}
        <p className="faint voice-note">In Discord, a server manager types:</p>
        <code className="voice-command">{command}</code>
        <div className="row wrap" style={{ gap: 8 }}>
          <button
            className="btn ghost small"
            onClick={() => void copyText(command).then((r) => setCopied(r === 'copied'))}
          >
            {copied ? 'Copied' : 'Copy command'}
          </button>
          <button className="btn ghost small" onClick={() => setWaiting(null)}>Cancel</button>
        </div>
        <p className="faint voice-note" role="status">Waiting for the link…</p>
      </div>
    )
  }

  return (
    <div className="voice-link">
      {old && <p className="voice-note">Link this campaign again. A server manager now approves voice links.</p>}
      <div className="row wrap" style={{ gap: 8 }}>
        <button className="btn primary small" onClick={() => void getCode()} disabled={busy}>Link Discord</button>
        {old && (
          <>
            <JoinVoiceButton channel={old} />
            <button className="btn ghost small" onClick={() => void unlink()} disabled={busy}>Unlink</button>
          </>
        )}
      </div>
      {!old && <p className="faint voice-note">Shows who’s in your voice channel and who’s speaking.</p>}
      {errorLine}
    </div>
  )
}
