import { useEffect, useState } from 'react'
import { useAuth } from './AuthProvider'
import {
  enableCampaignSharing,
  getCalendarToken,
  getCampaignInvite,
  getCampaignMembers,
  removeCampaignMember,
  replaceCalendarToken,
  replaceJoinCode,
  type Member,
} from './cloud'
import { CalendarSubscribe } from '../components/CalendarSubscribe'
import { useConfirm } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import { relativeTime, formatDate } from '../lib/format'
import { getSharedCharacters } from './sharedCharacters'
import { sharedClassLine, type SharedCharacter } from '../lib/sharedCharacter'
import { SharedCharacterDialog } from '../components/SharedCharacterDialog'

/**
 * DM side of Players › Joined: generate / show / copy the join code, and the list of
 * players who joined. Sharing needs accounts, so signed out it only says so.
 */
export function PlayersPanel({ campaign }: { campaign: { id: string; name: string } }) {
  const { configured, user } = useAuth()
  const [code, setCode] = useState<string | null>(null)
  const [ownerId, setOwnerId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [linkCopied, setLinkCopied] = useState(false)
  const [error, setError] = useState('')
  const [hasCalendar, setHasCalendar] = useState(false)
  const [calendarReplaced, setCalendarReplaced] = useState(false)
  const [calendarError, setCalendarError] = useState('')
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

  useEffect(() => {
    if (!user) return
    let cancelled = false
    getCalendarToken(campaign.id)
      .then((token) => !cancelled && setHasCalendar(!!token))
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [campaign.id, user])

  if (!configured || !user) {
    return (
      <p className="muted" data-testid="players-signed-out">
        {configured ? 'Sign in to invite players and see who has joined.' : 'Inviting players needs an account, which this copy of the app doesn’t have set up.'}
      </p>
    )
  }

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
    await offerNewCalendarLink(`${name} may still have the calendar link, which keeps showing your session dates.`)
  }

  // One link per campaign (T-294), so replacing it affects everyone who subscribed.
  async function offerNewCalendarLink(why: string) {
    // Read it now: the link may have been created after this panel loaded.
    if (!(await getCalendarToken(campaign.id))) return
    const ok = await confirm({
      title: 'Make a new calendar link?',
      message: `${why} A new link stops the old one getting your schedule. Everyone who stays has to add the calendar again, including you.`,
      confirmLabel: 'New calendar link',
      cancelLabel: 'Keep this link',
    })
    if (!ok) return
    setCalendarError('')
    setCalendarReplaced(false)
    try {
      await replaceCalendarToken(campaign.id)
      setHasCalendar(true)
      setCalendarReplaced(true)
    } catch (e) {
      setCalendarError(e instanceof Error ? e.message : 'Couldn’t make a new calendar link.')
    }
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
    <div className="card invite-card">
          <h3 style={{ marginTop: 0 }}>Invite players</h3>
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
              <div className="faint" style={{ fontSize: 'var(--t-small, 11px)', textAlign: 'center', margin: '10px 0 6px' }}>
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
              {isOwner && hasCalendar && (
                <button
                  className="btn ghost small"
                  style={{ marginTop: 6 }}
                  onClick={() => offerNewCalendarLink('Use this if someone who left still has your calendar link.')}
                >
                  <Icon name="calendar" size={13} /> New calendar link
                </button>
              )}
              {calendarReplaced && (
                <div role="status" style={{ fontSize: 12, marginTop: 8 }}>
                  <p style={{ margin: '0 0 6px' }}>
                    New calendar link made. Copy it and send it to your players. The old link can take up to an hour to stop updating.
                  </p>
                  <CalendarSubscribe campaignId={campaign.id} manage />
                </div>
              )}
              {calendarError && (
                <div className="danger-text" role="alert" style={{ fontSize: 12, marginTop: 8 }}>
                  {calendarError}
                </div>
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
  )
}

/**
 * The roster of players who've linked their account to this campaign, newest
 * last, each with when they joined — so the DM can see who's in and chase anyone
 * who was invited but hasn't joined yet. Fetched each time the page opens, so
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
  const [chars, setChars] = useState<Map<string, SharedCharacter>>(new Map())
  const [viewing, setViewing] = useState<{ userId: string; name: string } | null>(null)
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

  // Each player's shared character (T-270). A failed read just means cards without one.
  useEffect(() => {
    let cancelled = false
    getSharedCharacters(campaignId).then((m) => !cancelled && setChars(m)).catch(() => {})
    return () => {
      cancelled = true
    }
  }, [campaignId])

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
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {players.map((m) => {
            const ch = chars.get(m.userId)
            return (
            <div key={m.userId} className="row" data-testid="member-card" style={{ gap: 8, alignItems: 'center', minWidth: 0, flexWrap: 'wrap' }}>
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
                  <div className="faint" style={{ fontSize: 'var(--t-small, 11px)' }} title={formatDate(m.joinedAt)}>
                    Joined {relativeTime(m.joinedAt)}
                  </div>
                )}
                {ch ? (
                  <button
                    className="btn ghost small"
                    data-testid="member-character"
                    style={{ padding: '2px 0', height: 'auto', textAlign: 'left', justifyContent: 'flex-start', fontSize: 12 }}
                    onClick={() => setViewing({ userId: m.userId, name: m.displayName })}
                    aria-label={`Open ${ch.name}’s character sheet`}
                  >
                    {ch.name}{sharedClassLine(ch) ? ` · ${sharedClassLine(ch)}` : ''} — view sheet
                  </button>
                ) : (
                  <div className="faint" data-testid="member-no-character" style={{ fontSize: 'var(--t-small, 11px)' }}>No character shared yet</div>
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
            )
          })}
        </div>
      )}
      {viewing && chars.get(viewing.userId) && (
        <SharedCharacterDialog character={chars.get(viewing.userId)!} playerName={viewing.name} onClose={() => setViewing(null)} />
      )}
      {removeError && (
        <div className="danger-text" role="alert" style={{ fontSize: 12, marginTop: 8 }}>
          {removeError}
        </div>
      )}
    </div>
  )
}
