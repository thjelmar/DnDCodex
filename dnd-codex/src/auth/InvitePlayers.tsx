import { useEffect, useRef, useState } from 'react'
import { useAuth } from './AuthProvider'
import {
  enableCampaignSharing,
  getCampaignInvite,
  getCampaignMembers,
  removeCampaignMember,
  replaceJoinCode,
  type Member,
} from './cloud'
import { useConfirm } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import { relativeTime, formatDate } from '../lib/format'

/**
 * DM-side control for the campaign header: a compact "Invite players" button that
 * opens a small popover to generate / show / copy the join code. Only appears
 * when signed in (sharing needs accounts).
 */
export function InvitePlayers({ campaign }: { campaign: { id: string; name: string } }) {
  const { configured, user } = useAuth()
  const [code, setCode] = useState<string | null>(null)
  const [ownerId, setOwnerId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [linkCopied, setLinkCopied] = useState(false)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const confirm = useConfirm()

  // If this campaign is already registered, know its code straight away.
  useEffect(() => {
    if (!user) return
    let cancelled = false
    getCampaignInvite(campaign.id)
      .then((invite) => {
        if (cancelled) return
        setCode(invite.code)
        setOwnerId(invite.ownerId)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [campaign.id, user])

  // Close the popover on outside click / Escape.
  useEffect(() => {
    if (!open) return
    // A confirmation dialog opened from here renders into <body>: using it
    // mustn't count as leaving the popover.
    const onDown = (e: MouseEvent) => {
      if ((e.target as Element).closest?.('.modal-backdrop')) return
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) =>
      e.key === 'Escape' && !document.querySelector('.modal-backdrop') && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!configured || !user) return null

  const isOwner = ownerId === user.id

  async function newCode() {
    setError('')
    try {
      setCode(await replaceJoinCode(campaign.id))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t make a new invite code.')
    }
  }

  async function confirmNewCode() {
    const ok = await confirm({
      title: 'Make a new invite code?',
      message: 'Old invite links and the old code stop working. Current players stay in the campaign.',
      confirmLabel: 'New invite code',
    })
    if (ok) await newCode()
  }

  // The removed player still knows the code, so offer to change it straight away.
  async function offerNewCode(name: string) {
    const ok = await confirm({
      title: 'Make a new invite code?',
      message: `${name} was removed. The current invite code still works, so they could use it to rejoin. A new code stops old invite links, and current players stay.`,
      confirmLabel: 'New invite code',
      cancelLabel: 'Keep this code',
    })
    if (ok) await newCode()
  }

  async function invite() {
    setBusy(true)
    setError('')
    try {
      setCode(await enableCampaignSharing(campaign, user!.id))
      setOwnerId((await getCampaignInvite(campaign.id)).ownerId)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not enable sharing.')
    } finally {
      setBusy(false)
    }
  }

  async function copy() {
    if (!code) return
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* clipboard blocked */
    }
  }

  // The shareable invite link: the app's own URL with a #/join/<code> route, so
  // it survives whatever path the app is served from. Split off any existing
  // hash so we don't double it.
  function inviteLink(): string {
    return `${window.location.href.split('#')[0]}#/join/${code}`
  }
  async function copyLink() {
    if (!code) return
    try {
      await navigator.clipboard.writeText(inviteLink())
      setLinkCopied(true)
      setTimeout(() => setLinkCopied(false), 1500)
    } catch {
      /* clipboard blocked */
    }
  }

  return (
    <div ref={wrapRef} className="invite-wrap">
      <button
        className="btn small"
        onClick={() => setOpen((o) => !o)}
        title="Generate a join code so players can link their accounts to this campaign."
      >
        <Icon name="key" size={14} /> Invite players
      </button>

      {open && (
        <div
          className="card invite-pop"
          style={{
            zIndex: 50,
            padding: 12,
            cursor: 'default',
            textAlign: 'left',
            boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
          }}
        >
          <div className="sidebar-heading" style={{ margin: '0 0 8px' }}>
            Invite players
          </div>
          {code ? (
            <>
              <p className="faint" style={{ fontSize: 12, marginTop: 0, marginBottom: 8 }}>
                Share this link — players sign in, confirm the campaign, and join.
              </p>
              <button className="btn small primary" style={{ width: '100%' }} onClick={copyLink}>
                {linkCopied ? (
                  <><Icon name="check" size={13} color="inherit" /> Invite link copied</>
                ) : (
                  <><Icon name="link" size={13} color="inherit" /> Copy invite link</>
                )}
              </button>
              <div className="faint" style={{ fontSize: 11, textAlign: 'center', margin: '10px 0 6px' }}>
                or share the code
              </div>
              <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                <code
                  style={{
                    fontSize: 18,
                    letterSpacing: 3,
                    fontFamily: 'monospace',
                    background: 'var(--bg-elev-2)',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '4px 12px',
                  }}
                >
                  {code}
                </code>
                <button className="btn ghost small" onClick={copy}>
                  {copied ? <><Icon name="check" size={13} /> Copied</> : <><Icon name="copy" size={13} /> Copy</>}
                </button>
              </div>
              <p className="faint mb-0" style={{ fontSize: 12, marginTop: 8 }}>
                Players enter this under “Join a campaign” to link their account.
              </p>
              {isOwner && (
                <button className="btn ghost small" style={{ marginTop: 6 }} onClick={confirmNewCode}>
                  <Icon name="key" size={13} /> New invite code
                </button>
              )}
              <MemberList campaignId={campaign.id} canRemove={isOwner} onRemoved={offerNewCode} />
            </>
          ) : (
            <>
              <p className="faint" style={{ fontSize: 12, marginTop: 0, marginBottom: 10 }}>
                Generate a join code so players can link their accounts to this campaign.
              </p>
              <button className="btn small primary" disabled={busy} onClick={invite}>
                {busy ? 'Generating…' : 'Generate join code'}
              </button>
            </>
          )}
          {error && (
            <div className="danger-text" style={{ fontSize: 12, marginTop: 8 }}>
              {error}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * The roster of players who've linked their account to this campaign, newest
 * last, each with when they joined — so the DM can see who's in and chase anyone
 * who was invited but hasn't joined yet. Fetched each time the popover opens, so
 * it reflects the current roster. The DM's own 'dm' membership is left out; this
 * is the players' list.
 */
function MemberList({
  campaignId,
  canRemove,
  onRemoved,
}: {
  campaignId: string
  canRemove: boolean
  onRemoved: (name: string) => void
}) {
  const [members, setMembers] = useState<Member[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [removeError, setRemoveError] = useState('')
  const confirm = useConfirm()

  async function remove(m: Member) {
    setRemoveError('')
    const ok = await confirm({
      title: 'Remove player?',
      message: (
        <>
          <strong>{m.displayName}</strong> will lose access to this campaign, including what you share and
          your live sessions. Their own characters and notes aren’t deleted. Their entries in initiative and
          on battle maps stay until you remove them.
        </>
      ),
      confirmLabel: 'Remove player',
      danger: true,
    })
    if (!ok) return
    try {
      await removeCampaignMember(campaignId, m.userId)
    } catch {
      setRemoveError(`Couldn’t remove ${m.displayName}.`)
      return
    }
    setMembers((list) => list?.filter((x) => x.userId !== m.userId) ?? null)
    onRemoved(m.displayName)
  }

  useEffect(() => {
    let cancelled = false
    getCampaignMembers(campaignId)
      .then((m) => !cancelled && setMembers(m))
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [campaignId])

  const players = (members ?? [])
    .filter((m) => m.role !== 'dm')
    .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt))

  return (
    <div style={{ marginTop: 12, borderTop: '1px solid var(--border)', paddingTop: 10 }}>
      <div className="sidebar-heading" style={{ margin: '0 0 8px' }}>
        Players{players.length ? ` (${players.length})` : ''}
      </div>
      {failed ? (
        <p className="faint mb-0" style={{ fontSize: 12 }}>Couldn’t load the player list.</p>
      ) : members === null ? (
        <p className="faint mb-0" style={{ fontSize: 12 }}>Loading…</p>
      ) : players.length === 0 ? (
        <p className="faint mb-0" style={{ fontSize: 12 }}>No players have joined yet.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 220, overflowY: 'auto' }}>
          {players.map((m) => (
            <div key={m.userId} className="row" style={{ gap: 8, alignItems: 'center', minWidth: 0 }}>
              {m.avatarUrl ? (
                <img
                  src={m.avatarUrl}
                  alt=""
                  width={22}
                  height={22}
                  style={{ borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
                />
              ) : (
                <span aria-hidden style={{ display: 'inline-flex', flexShrink: 0, color: 'var(--text-faint)' }}>
                  <Icon name="user" size={18} />
                </span>
              )}
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {m.displayName}
                </div>
                {m.joinedAt && (
                  <div className="faint" style={{ fontSize: 11 }} title={formatDate(m.joinedAt)}>
                    Joined {relativeTime(m.joinedAt)}
                  </div>
                )}
              </div>
              {canRemove && (
                <button
                  className="btn ghost small"
                  style={{ flexShrink: 0 }}
                  onClick={() => remove(m)}
                  aria-label={`Remove ${m.displayName}`}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {removeError && (
        <div className="danger-text" role="alert" style={{ fontSize: 12, marginTop: 8 }}>
          {removeError}
        </div>
      )}
    </div>
  )
}
