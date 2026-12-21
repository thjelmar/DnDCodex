import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { createPlayerNote, updatePlayerNote, deletePlayerNote, setActiveCharacter, assignCharacterToCampaign, unassignCharacter } from '../db/repo'
import { PlayerNav } from '../components/PlayerNav'
import { MasterDetail } from '../components/MasterDetail'
import { CharacterEditor } from '../components/CharacterEditor'
import { CharacterAvatar } from '../components/CharacterAvatar'
import { DdbImport } from '../components/CharacterSheet'
import { useConfirm } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import { DEMO_PLAYER_CAMPAIGN_ID } from '../lib/demo'
import { characterSubtitle, characterVitals, pickActiveCharacter, sortCharacters } from '../lib/characters'
import type { PlayerNote } from '../db/types'

/**
 * A player's characters in one campaign (T-138), laid out like the DM's NPC page: a list
 * with a New button, and an editor with the portrait, token icon, tags, description and the
 * character sheet. A character here is a `section: 'character'` player note, so characters
 * from before this page appear with nothing to migrate. Characters in the account library
 * (not linked to a campaign) are listed under the roster with an Assign button.
 */
export function PlayerCharactersPage() {
  const { campaignId } = useParams()
  const confirm = useConfirm()
  const campaign = useLiveQuery(
    async () => (campaignId ? ((await db.campaigns.get(campaignId)) ?? null) : null),
    [campaignId],
  )
  const notes = useLiveQuery(
    () =>
      campaignId
        ? db.playerNotes.where('campaignId').equals(campaignId).filter((n) => n.section === 'character').toArray()
        : Promise.resolve<PlayerNote[]>([]),
    [campaignId],
  )
  const library = useLiveQuery(() => db.characters.orderBy('updatedAt').reverse().toArray(), [])
  const [searchParams] = useSearchParams()
  const sel = searchParams.get('sel')
  const [selectedId, setSelectedId] = useState<string | null>(() => sel)
  useEffect(() => {
    if (sel) setSelectedId(sel)
  }, [sel])

  if (campaign === undefined || notes === undefined) return <div className="content faint">Loading…</div>
  if (!campaign || !campaignId) {
    return (
      <div className="content">
        <div className="empty">
          <p>That campaign doesn't exist.</p>
          <Link className="btn" to="/">Back to campaigns</Link>
        </div>
      </div>
    )
  }

  const characters = sortCharacters(notes)
  const active = pickActiveCharacter(notes)
  const selected = characters.find((n) => n.id === selectedId) ?? null

  async function add() {
    const n = await createPlayerNote(campaignId!, { section: 'character', title: 'New character' }, { draft: true })
    setSelectedId(n.id)
  }

  return (
    <div className="content player-page">
      <PlayerNav campaignId={campaign.id} />
      <h1 className="mb-0">My sheet</h1>
      <div className="subtitle" style={{ marginBottom: 16 }}>
        Your characters in {campaign.name}. The one marked active shows in live sessions.{' '}
        <Link to="/characters">All your characters</Link>
      </div>
      {campaign.linkedCampaignId && (
        <p className="faint" data-testid="gm-sees-note" style={{ fontSize: 12, marginTop: -8 }}>
          Your Game Master can see this character’s sheet (not your notes or backstory).
        </p>
      )}
      <MasterDetail
        selected={!!selected}
        onBack={() => setSelectedId(null)}
        backLabel="All characters"
        editable={campaign.id === DEMO_PLAYER_CAMPAIGN_ID}
        list={
          <>
            <button className="btn primary" data-testid="char-new" onClick={add}>
              <Icon name="plus" size={13} /> New character
            </button>
            {characters.length === 0 && <p className="faint">No characters yet.</p>}
            {characters.map((n) => (
              <div
                key={n.id}
                className="list-row char-row"
                data-testid="char-row"
                style={{ cursor: 'pointer', borderColor: n.id === selectedId ? 'var(--accent)' : undefined }}
                onClick={() => setSelectedId(n.id)}
              >
                <CharacterAvatar note={n} size={40} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="title">{n.title || 'Untitled'}</div>
                  <div className="sub">{characterSubtitle(n) || '—'}</div>
                  {characterVitals(n) && <div className="sub char-vitals">{characterVitals(n)}</div>}
                </div>
                <button
                  type="button"
                  className={`char-star${active?.id === n.id ? ' on' : ''}`}
                  data-testid="char-star"
                  aria-pressed={active?.id === n.id}
                  aria-label={active?.id === n.id ? `${n.title} is your active character` : `Make ${n.title} your active character`}
                  title={active?.id === n.id ? 'Active in live sessions' : 'Make active'}
                  onClick={(e) => {
                    e.stopPropagation()
                    void setActiveCharacter(campaign.id, n.id)
                  }}
                >
                  <Icon name="sparkles" size={15} color="inherit" />
                </button>
              </div>
            ))}
            {(library?.length ?? 0) > 0 && (
              <>
                <div className="nb-group-title" style={{ margin: '14px 2px 2px' }}>From your library</div>
                {library!.map((c) => (
                  <div key={c.id} className="list-row char-row" data-testid="lib-row">
                    <CharacterAvatar note={c} size={40} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="title">{c.title || 'Untitled'}</div>
                      <div className="sub">{characterSubtitle(c) || 'Not in a campaign'}</div>
                    </div>
                    <button
                      className="btn small"
                      data-testid="lib-assign"
                      onClick={async () => {
                        const n = await assignCharacterToCampaign(c.id, campaign.id)
                        setSelectedId(n.id)
                      }}
                    >
                      Assign
                    </button>
                  </div>
                ))}
              </>
            )}
          </>
        }
        detail={
          selected ? (
            <CharacterEditor
              key={selected.id}
              scopeId={campaign.id}
              library={false}
              initial={{
                title: selected.title,
                body: selected.body,
                tags: selected.tags,
                imageId: selected.imageId ?? null,
                portrait: null,
                tokenIcon: selected.tokenIcon ?? null,
                characterData: selected.characterData ?? null,
              }}
              onSave={(f) =>
                updatePlayerNote(selected.id, {
                  title: f.title,
                  body: f.body,
                  tags: f.tags,
                  imageId: f.imageId,
                  tokenIcon: f.tokenIcon,
                  characterData: f.characterData,
                })
              }
              header={
                active?.id === selected.id ? (
                  <span className="pill-tag" data-testid="char-active-badge"><Icon name="sparkles" size={12} color="inherit" /> Active in live sessions</span>
                ) : (
                  <button className="btn ghost small" onClick={() => void setActiveCharacter(campaign.id, selected.id)}>
                    <Icon name="sparkles" size={12} /> Make active
                  </button>
                )
              }
              footer={
                <>
                  {campaign.id !== DEMO_PLAYER_CAMPAIGN_ID && (
                    <button
                      className="btn small"
                      data-testid="char-unassign"
                      title="Move this character to your library, out of this campaign"
                      onClick={async () => {
                        await unassignCharacter(selected.id)
                        setSelectedId(null)
                      }}
                    >
                      Unassign
                    </button>
                  )}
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
                        await deletePlayerNote(selected.id)
                        setSelectedId(null)
                      }
                    }}
                  >
                    Delete character
                  </button>
                </>
              }
            />
          ) : characters.length === 0 ? (
            <div className="empty" data-testid="char-empty">
              <p className="faint">
                No characters yet. Add one to track your HP in live sessions, or assign one from your library.
              </p>
              <button className="btn primary" onClick={add}>
                <Icon name="plus" size={13} /> New character
              </button>
              <div style={{ marginTop: 14, textAlign: 'left' }}>
                <DdbImport
                  onImported={async (sheet, name, backstory) => {
                    const n = await createPlayerNote(campaignId!, { section: 'character', title: name || 'New character', body: backstory ?? '' })
                    await updatePlayerNote(n.id, { characterData: sheet })
                    setSelectedId(n.id)
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="empty">
              <p>Select a character or create one.</p>
            </div>
          )
        }
      />
    </div>
  )
}
