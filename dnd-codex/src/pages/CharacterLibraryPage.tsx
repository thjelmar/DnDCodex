import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { createLibraryCharacter, updateLibraryCharacter, deleteLibraryCharacter, assignCharacterToCampaign } from '../db/repo'
import { MasterDetail } from '../components/MasterDetail'
import { CharacterEditor, LIBRARY_SCOPE } from '../components/CharacterEditor'
import { CharacterAvatar } from '../components/CharacterAvatar'
import { useConfirm } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import { characterSubtitle } from '../lib/characters'

/**
 * The player's account-level character library (T-138): every character the player has, in a
 * campaign or not. A character with no campaign is edited here and can be assigned to one;
 * a character in a campaign is listed with its campaign and opens on that campaign's
 * Characters page, where it can be unassigned.
 */
export function CharacterLibraryPage() {
  const confirm = useConfirm()
  const navigate = useNavigate()
  const library = useLiveQuery(() => db.characters.toArray(), [])
  const playing = useLiveQuery(() => db.campaigns.filter((c) => c.role === 'player').toArray(), [])
  const assigned = useLiveQuery(async () => {
    const ids = new Set((await db.campaigns.filter((c) => c.role === 'player').toArray()).map((c) => c.id))
    return (await db.playerNotes.filter((n) => n.section === 'character' && ids.has(n.campaignId)).toArray())
  }, [])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [target, setTarget] = useState('')

  if (!library || !playing || !assigned) return <div className="content faint">Loading…</div>
  const sorted = [...library].sort((a, b) => (a.title || '').localeCompare(b.title || ''))
  const selected = sorted.find((c) => c.id === selectedId) ?? null
  const campaignName = (id: string) => playing.find((c) => c.id === id)?.name ?? 'a campaign'

  async function add() {
    const c = await createLibraryCharacter()
    setSelectedId(c.id)
  }

  return (
    <div className="content player-page">
      <h1 className="mb-0">My characters</h1>
      <div className="subtitle" style={{ marginBottom: 16 }}>
        Your characters, in a campaign or not yet. Build one here, then assign it to a campaign when you join one.
      </div>
      <MasterDetail
        selected={!!selected}
        onBack={() => setSelectedId(null)}
        backLabel="All characters"
        list={
          <>
            <button className="btn primary" data-testid="lib-new" onClick={add}>
              <Icon name="plus" size={13} /> New character
            </button>
            <div className="nb-group-title" style={{ margin: '10px 2px 2px' }}>Not in a campaign</div>
            {sorted.length === 0 && <p className="faint">None yet.</p>}
            {sorted.map((c) => (
              <div
                key={c.id}
                className="list-row char-row"
                data-testid="lib-row"
                style={{ cursor: 'pointer', borderColor: c.id === selectedId ? 'var(--accent)' : undefined }}
                onClick={() => { setSelectedId(c.id); setTarget('') }}
              >
                <CharacterAvatar note={c} size={40} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="title">{c.title || 'Untitled'}</div>
                  <div className="sub">{characterSubtitle(c) || '—'}</div>
                </div>
              </div>
            ))}
            <div className="nb-group-title" style={{ margin: '14px 2px 2px' }}>In a campaign</div>
            {assigned.length === 0 && <p className="faint">None yet.</p>}
            {assigned.map((n) => (
              <div
                key={n.id}
                className="list-row char-row"
                data-testid="lib-campaign-row"
                style={{ cursor: 'pointer' }}
                onClick={() => navigate(`/player/${n.campaignId}/characters?sel=${n.id}`)}
              >
                <CharacterAvatar note={n} size={40} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="title">{n.title || 'Untitled'}</div>
                  <div className="sub">{campaignName(n.campaignId)}</div>
                </div>
                <Icon name="chevron-right" size={14} color="inherit" />
              </div>
            ))}
          </>
        }
        detail={
          selected ? (
            <CharacterEditor
              key={selected.id}
              scopeId={LIBRARY_SCOPE}
              library
              initial={{
                title: selected.title,
                body: selected.body,
                tags: selected.tags,
                imageId: null,
                portrait: selected.portrait ?? null,
                tokenIcon: selected.tokenIcon ?? null,
                characterData: selected.characterData ?? null,
              }}
              onSave={(f) =>
                updateLibraryCharacter(selected.id, {
                  title: f.title,
                  body: f.body,
                  tags: f.tags,
                  portrait: f.portrait,
                  tokenIcon: f.tokenIcon,
                  characterData: f.characterData,
                })
              }
              header={
                <span className="row" style={{ gap: 8, alignItems: 'center' }}>
                  <select className="select" aria-label="Campaign" data-testid="lib-campaign" value={target} onChange={(e) => setTarget(e.target.value)}>
                    <option value="">{playing.length === 0 ? 'No campaigns yet' : 'Choose a campaign…'}</option>
                    {playing.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  <button
                    className="btn small"
                    data-testid="lib-assign-to"
                    disabled={!target}
                    onClick={async () => {
                      const cid = target
                      await assignCharacterToCampaign(selected.id, cid)
                      setSelectedId(null)
                      navigate(`/player/${cid}/characters`)
                    }}
                  >
                    Assign to campaign
                  </button>
                </span>
              }
              footer={
                <button
                  className="btn danger small"
                  onClick={async () => {
                    if (
                      await confirm({
                        title: 'Delete character?',
                        message: <>Delete <strong>{selected.title}</strong>? This can't be undone.</>,
                        confirmLabel: 'Delete',
                        danger: true,
                      })
                    ) {
                      await deleteLibraryCharacter(selected.id)
                      setSelectedId(null)
                    }
                  }}
                >
                  Delete character
                </button>
              }
            />
          ) : (
            <div className="empty" data-testid="lib-empty">
              <p>Select a character, or create one that isn't in any campaign yet.</p>
            </div>
          )
        }
      />
    </div>
  )
}
