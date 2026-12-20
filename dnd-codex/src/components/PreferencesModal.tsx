import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { resetOverviewLayout, saveOverviewLayout } from '../db/repo'
import { OVERVIEW_LAYOUT_ID, reconcile } from '../lib/overviewCards'
import type { OverviewLayoutRecord } from '../db/types'
import { useNavigate, Link } from 'react-router-dom'
import { Modal } from './Modal'
import { usePingsPref } from '../lib/usePings'
import { Icon } from './Icon'
import { CalendarSubscriptionsPref } from './CalendarSubscriptionsPref'
import { useAuth, type ReminderPrefs } from '../auth/AuthProvider'
import {
  THEMES,
  ACCENTS,
  ACCENT_LABEL,
  ACCENT_SWATCH,
  DEFAULT_ACCENT,
  setTheme,
  readCachedTheme,
  normalizeTheme,
  normalizeAccent,
  isHexAccent,
  type Theme,
} from '../lib/theme'
import {
  REVEAL_CONFIRM_KEY,
  COMBAT_REVEAL_KEY,
  SHAREABLE_KINDS,
  clearShareDefaults,
  isConfirmSkipped,
  loadShareDefaults,
  sectionLabel,
  setConfirmSkip,
} from '../lib/prefs'
import type { ShareableKind } from '../lib/reveal'

const KIND_LABEL: Record<ShareableKind, string> = {
  npc: 'NPCs',
  location: 'Locations',
  note: 'Notes',
  session: 'Sessions',
  item: 'Items',
}

/**
 * Per-browser preferences: reset the "don't ask again" reveal prompt and the
 * per-kind "sections I usually share" defaults. localStorage isn't reactive, so
 * the panel mirrors each preference into state and writes through on change.
 */
export function PreferencesModal({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate()
  const { profile, updateProfile } = useAuth()
  const [pingsOn, setPingsOn] = usePingsPref()

  // Appearance: reflect the current choice (profile when signed in, else the
  // local cache), apply instantly on change, and sync to the account if signed in.
  const [theme, setThemeChoice] = useState<Theme>(() => readCachedTheme().theme)
  const [accent, setAccentChoice] = useState<string>(() => readCachedTheme().accent)
  useEffect(() => {
    if (!profile) return
    setThemeChoice(normalizeTheme(profile.theme))
    setAccentChoice(normalizeAccent(profile.accent))
  }, [profile?.theme, profile?.accent])

  // `persist` is false while dragging the custom-color picker (apply live, don't
  // spam the account) and true on commit (a preset click, or the picker closing).
  function applyAppearance(nextTheme: Theme, nextAccent: string, persist: boolean) {
    setThemeChoice(nextTheme)
    setAccentChoice(nextAccent)
    setTheme(nextTheme, nextAccent) // instant apply + local cache
    if (persist && profile) updateProfile({ theme: nextTheme, accent: nextAccent }).catch(() => {})
  }
  function chooseAppearance(nextTheme: Theme, nextAccent: string) {
    applyAppearance(nextTheme, nextAccent, true)
  }
  const customAccent = isHexAccent(accent) ? accent : ''

  // Display name: the same account field the sidebar's Edit-profile modal writes,
  // surfaced here because that's where people look for it. Mirror the current
  // name while editing and commit on blur / Enter so a change syncs once, not on
  // every keystroke. Only a non-empty, changed name is saved — clearing the box
  // and leaving keeps the current name rather than wiping it.
  const [nameDraft, setNameDraft] = useState('')
  useEffect(() => {
    setNameDraft(profile?.display_name ?? '')
  }, [profile?.display_name])
  function saveName() {
    const next = nameDraft.trim()
    if (!profile || !next || next === profile.display_name) {
      setNameDraft(profile?.display_name ?? '') // discard an empty/unchanged edit
      return
    }
    updateProfile({ display_name: next }).catch(() => {})
  }

  // Session reminders: which offsets + channels this user wants. A missing key
  // means "on", so the toggles reflect `!== false` and we write explicit booleans.
  const [remOffsets, setRemOffsets] = useState({ day: true, hour: true, start: true })
  const [remChannels, setRemChannels] = useState({ inapp: true, email: true })
  useEffect(() => {
    const rp = profile?.reminder_prefs
    setRemOffsets({
      day: rp?.offsets?.day !== false,
      hour: rp?.offsets?.hour !== false,
      start: rp?.offsets?.start !== false,
    })
    setRemChannels({
      inapp: rp?.channels?.inapp !== false,
      email: rp?.channels?.email !== false,
    })
  }, [profile?.reminder_prefs])

  function saveReminderPrefs(offsets: typeof remOffsets, channels: typeof remChannels) {
    setRemOffsets(offsets)
    setRemChannels(channels)
    const next: ReminderPrefs = { offsets: { ...offsets }, channels: { ...channels } }
    if (profile) updateProfile({ reminder_prefs: next }).catch(() => {})
  }

  const [askCombatReveal, setAskCombatReveal] = useState(() => !isConfirmSkipped(COMBAT_REVEAL_KEY))
  const [askReveal, setAskReveal] = useState(() => !isConfirmSkipped(REVEAL_CONFIRM_KEY))
  const [defaults, setDefaults] = useState<Record<ShareableKind, string[] | null>>(() => {
    const d = {} as Record<ShareableKind, string[] | null>
    for (const k of SHAREABLE_KINDS) d[k] = loadShareDefaults(k)
    return d
  })

  function toggleAskReveal(next: boolean) {
    setConfirmSkip(REVEAL_CONFIRM_KEY, !next) // "skip" is the inverse of "ask"
    setAskReveal(next)
  }

  function toggleAskCombatReveal(next: boolean) {
    setConfirmSkip(COMBAT_REVEAL_KEY, !next)
    setAskCombatReveal(next)
  }

  function resetDefault(kind: ShareableKind) {
    clearShareDefaults(kind)
    setDefaults((d) => ({ ...d, [kind]: null }))
  }

  // Campaign home layout (T-91): the same reset as the Overview's edit bar, for when you
  // cannot reach it. The saved layout is one record for the account; reset deletes it
  // (and syncs the delete), and Undo writes the same layout back.
  const layoutRecord = useLiveQuery(async () => (await db.overviewLayout.get(OVERVIEW_LAYOUT_ID)) ?? null, [])
  const [layoutUndo, setLayoutUndo] = useState<OverviewLayoutRecord | null>(null)
  async function resetCampaignHome() {
    if (!layoutRecord) return
    setLayoutUndo(layoutRecord)
    await resetOverviewLayout()
  }
  async function undoCampaignHome() {
    if (!layoutUndo) return
    await saveOverviewLayout(reconcile(layoutUndo))
    setLayoutUndo(null)
  }

  function resetAllDefaults() {
    for (const k of SHAREABLE_KINDS) clearShareDefaults(k)
    const cleared = {} as Record<ShareableKind, string[] | null>
    for (const k of SHAREABLE_KINDS) cleared[k] = null
    setDefaults(cleared)
  }

  const anyDefaults = SHAREABLE_KINDS.some((k) => defaults[k] != null)

  return (
    <Modal
      title="Preferences"
      onClose={onClose}
      footer={
        <button className="btn primary" onClick={onClose}>
          Done
        </button>
      }
    >
      {profile && (
        <div className="prefs-section">
          <div className="prefs-section-title">Account</div>
          <div className="prefs-row">
            <div className="prefs-row-label">Display name</div>
            <div className="prefs-row-value">
              <input
                className="input"
                value={nameDraft}
                maxLength={60}
                placeholder="Your name"
                aria-label="Display name"
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={saveName}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                  else if (e.key === 'Escape') setNameDraft(profile.display_name ?? '')
                }}
                style={{ maxWidth: 280 }}
              />
            </div>
          </div>
          <div className="faint" style={{ fontSize: 12, marginTop: 4 }}>
            This is how your DM and party see you in shares and member lists.
          </div>
        </div>
      )}

      <div className="prefs-section">
        <div className="prefs-section-title">Appearance</div>
        <div className="prefs-row">
          <div className="prefs-row-label">Theme</div>
          <div className="prefs-row-value">
            <div className="seg">
              {THEMES.map((t) => (
                <button
                  key={t}
                  className={`seg-btn${theme === t ? ' active' : ''}`}
                  onClick={() => chooseAppearance(t, accent)}
                >
                  {t === 'dark' ? 'Dark' : 'Light'}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="prefs-row">
          <div className="prefs-row-label">Accent</div>
          <div className="prefs-row-value">
            <div className="swatch-row">
              {ACCENTS.map((a) => (
                <button
                  key={a}
                  className={`swatch${accent === a ? ' active' : ''}`}
                  style={{ ['--sw' as string]: ACCENT_SWATCH[a] }}
                  title={ACCENT_LABEL[a]}
                  aria-label={ACCENT_LABEL[a]}
                  onClick={() => chooseAppearance(theme, a)}
                />
              ))}
              <label
                className={`swatch swatch-custom${customAccent ? ' active' : ''}`}
                style={customAccent ? { ['--sw' as string]: customAccent } : undefined}
                title="Custom color"
                aria-label="Custom accent color"
              >
                <input
                  type="color"
                  value={customAccent || ACCENT_SWATCH[DEFAULT_ACCENT]}
                  onInput={(e) => applyAppearance(theme, e.currentTarget.value, false)}
                  onChange={(e) => applyAppearance(theme, e.currentTarget.value, true)}
                />
              </label>
            </div>
          </div>
        </div>
        {!profile && (
          <div className="faint" style={{ fontSize: 12, marginTop: 4 }}>
            Saved on this device. Sign in to sync your theme across devices.
          </div>
        )}
      </div>

      <div className="prefs-section">
        <div className="prefs-section-title">Battle map</div>
        <label className="prefs-row" style={{ cursor: 'pointer' }}>
          <div className="prefs-row-label">Pings and cursors</div>
          <div className="prefs-row-value">
            <input type="checkbox" checked={pingsOn} onChange={(e) => setPingsOn(e.target.checked)} aria-label="Show and send map pings and colored cursors" />
          </div>
        </label>
        <div className="faint" style={{ fontSize: 12 }}>
          Right click the map to ping, or right-drag to show your colored cursor. On a touch screen, press and hold.
        </div>
      </div>

      {profile && (
        <div className="prefs-section">
          <div className="prefs-section-title">Session reminders</div>
          <div className="faint" style={{ fontSize: 12, margin: '0 0 10px' }}>
            Get a heads-up before a scheduled session, across every campaign you're in.
          </div>
          <div className="prefs-row">
            <div className="prefs-row-label">When</div>
            <div className="prefs-row-value" style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={remOffsets.day}
                  onChange={(e) => saveReminderPrefs({ ...remOffsets, day: e.target.checked }, remChannels)} />
                1 day before
              </label>
              <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={remOffsets.hour}
                  onChange={(e) => saveReminderPrefs({ ...remOffsets, hour: e.target.checked }, remChannels)} />
                1 hour before
              </label>
              <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={remOffsets.start}
                  onChange={(e) => saveReminderPrefs({ ...remOffsets, start: e.target.checked }, remChannels)} />
                When it starts
              </label>
            </div>
          </div>
          <div className="prefs-row">
            <div className="prefs-row-label">How</div>
            <div className="prefs-row-value" style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={remChannels.inapp}
                  onChange={(e) => saveReminderPrefs(remOffsets, { ...remChannels, inapp: e.target.checked })} />
                In-app
              </label>
              <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={remChannels.email}
                  onChange={(e) => saveReminderPrefs(remOffsets, { ...remChannels, email: e.target.checked })} />
                Email
              </label>
            </div>
          </div>
        </div>
      )}

      <div className="prefs-section">
        <div className="row between" style={{ alignItems: 'center' }}>
          <div className="prefs-section-title" style={{ margin: 0 }}>Backup &amp; Data</div>
          <button
            className="btn ghost small"
            onClick={() => { onClose(); navigate('/backup') }}
          >
            <Icon name="save" size={14} /> Open
          </button>
        </div>
        <div className="faint" style={{ fontSize: 12, marginTop: 4 }}>
          Export or import a full backup, download a session calendar (.ics), and see how much
          is stored in this browser.
        </div>
      </div>

      <CalendarSubscriptionsPref />

      <div className="prefs-section">
        <div className="prefs-section-title">About</div>
        <div className="faint" style={{ fontSize: 12 }}>
          Your work is stored locally in your browser.{' '}
          <Link to="/credits" onClick={onClose}>Credits</Link>
        </div>
      </div>

      <div className="prefs-section">
        <div className="prefs-section-title">Confirmation prompts</div>
        <label className="row" style={{ gap: 10, cursor: 'pointer', alignItems: 'flex-start' }}>
          <input
            type="checkbox"
            checked={askReveal}
            onChange={(e) => toggleAskReveal(e.target.checked)}
            style={{ marginTop: 3 }}
          />
          <span>
            <div>Ask before revealing a spoiler on a shared entity</div>
            <div className="faint" style={{ fontSize: 12, marginTop: 2 }}>
              When on, un-hiding spoilered text on an entity that's already shared asks for
              confirmation first. Turn off to skip it (the same as ticking “Don't ask again”).
            </div>
          </span>
        </label>
        <label className="row" style={{ gap: 10, cursor: 'pointer', alignItems: 'flex-start', marginTop: 12 }}>
          <input
            type="checkbox"
            checked={askCombatReveal}
            onChange={(e) => toggleAskCombatReveal(e.target.checked)}
            style={{ marginTop: 3 }}
            data-testid="pref-combat-reveal"
          />
          <span>
            <div>Warn before NPCs join a combat players can see</div>
            <div className="faint" style={{ fontSize: 12, marginTop: 2 }}>
              During a live session, adding an NPC to combat asks first, because everyone sees it once it
              appears. Turn off to skip it (the same as ticking “Don't show this message again”).
            </div>
          </span>
        </label>
      </div>

      <div className="prefs-section">
        <div className="row between" style={{ alignItems: 'center' }}>
          <div className="prefs-section-title" style={{ margin: 0 }}>
            Campaign home
          </div>
          <button className="btn ghost small" onClick={resetCampaignHome} disabled={!layoutRecord}>
            Reset campaign home layout
          </button>
        </div>
        <div className="faint" style={{ fontSize: 12, margin: '4px 0 0' }}>
          Puts the cards on every campaign's Overview back in their default places and sizes, and
          brings back any you hid. It does not delete any campaign data.
        </div>
        <div role="status" className="faint" style={{ fontSize: 12, marginTop: 6 }}>
          {layoutUndo ? (
            <>
              Layout reset.{' '}
              <button className="linklike" onClick={undoCampaignHome}>
                Undo
              </button>
            </>
          ) : layoutRecord ? null : (
            'You are using the default layout.'
          )}
        </div>
      </div>

      <div className="prefs-section">
        <div className="row between" style={{ alignItems: 'center' }}>
          <div className="prefs-section-title" style={{ margin: 0 }}>
            Default shared sections
          </div>
          <button className="btn ghost small" onClick={resetAllDefaults} disabled={!anyDefaults}>
            Reset all
          </button>
        </div>
        <div className="faint" style={{ fontSize: 12, margin: '4px 0 10px' }}>
          Ticking “Make these my default” in a share picker remembers the choice here and
          pre-selects it next time. Reset a kind to fall back to sharing all its sections.
        </div>
        {SHAREABLE_KINDS.map((kind) => {
          const keys = defaults[kind]
          return (
            <div key={kind} className="prefs-row">
              <div className="prefs-row-label">{KIND_LABEL[kind]}</div>
              <div className="prefs-row-value">
                {keys == null ? (
                  <span className="faint" style={{ fontSize: 12 }}>
                    All sections
                  </span>
                ) : keys.length === 0 ? (
                  <span className="faint" style={{ fontSize: 12 }}>
                    None
                  </span>
                ) : (
                  keys.map((k) => (
                    <span key={k} className="pushchanges-sectag">
                      {sectionLabel(kind, k)}
                    </span>
                  ))
                )}
              </div>
              <button
                className="btn ghost small"
                onClick={() => resetDefault(kind)}
                disabled={keys == null}
              >
                Reset
              </button>
            </div>
          )
        })}
      </div>
    </Modal>
  )
}
