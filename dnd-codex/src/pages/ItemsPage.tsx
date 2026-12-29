import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { createItem, updateItem, deleteItem } from '../db/repo'
import { useCampaign } from './CampaignLayout'
import { SidePanel } from '../components/SidePanel'
import { RichTextEditor } from '../components/RichTextEditor'
import { Backlinks } from '../components/Backlinks'
import { TagInput, TagChips } from '../components/TagInput'
import { EntityImage } from '../components/EntityImage'
import { ShareControl } from '../components/ShareControl'
import { Icon } from '../components/Icon'
import { useConfirm } from '../components/ConfirmDialog'
import { isDemo, demoGuard } from '../lib/demo'
import type { Item, ItemRarity } from '../db/types'

const RARITIES: ItemRarity[] = ['common', 'uncommon', 'rare', 'very rare', 'legendary', 'artifact']
const RARITY_COLOR: Record<ItemRarity, string> = {
  common: '#9ca3af',
  uncommon: '#4ade80',
  rare: '#60a5fa',
  'very rare': '#a78bfa',
  legendary: '#fbbf24',
  artifact: '#f87171',
}

export function ItemsPage() {
  const campaign = useCampaign()
  const items = useLiveQuery(
    () => db.items.where('campaignId').equals(campaign.id).sortBy('name'),
    [campaign.id],
  )
  // A ?sel=<id> param (from search or a wiki link) opens that item for editing,
  // on mount and whenever the param changes.
  const [searchParams] = useSearchParams()
  const sel = searchParams.get('sel')
  const [editingId, setEditingId] = useState<string | null>(() => sel)
  useEffect(() => {
    if (sel) setEditingId(sel)
  }, [sel])
  const editing = items?.find((i) => i.id === editingId) ?? null

  const [filter, setFilter] = useState('')
  const shown = (items ?? []).filter((i) => {
    if (!filter) return true
    const q = filter.toLowerCase()
    return (
      i.name.toLowerCase().includes(q) ||
      i.category.toLowerCase().includes(q) ||
      i.tags.some((t) => t.toLowerCase().includes(q))
    )
  })

  async function add() {
    const i = await createItem(campaign.id, {}, { draft: true })
    setEditingId(i.id)
  }

  return (
    <div>
      <div className="row between items-bar" style={{ marginBottom: 14 }}>
        <input
          className="input"
          style={{ maxWidth: 260 }}
          placeholder="Filter items…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <button className="btn primary" onClick={add}>
          <Icon name="plus" size={15} color="inherit" /> New Item
        </button>
      </div>

      {shown.length === 0 ? (
        <div className="empty">
          <div className="big"><Icon name="swords" size={40} strokeWidth={1.4} /></div>
          <p>{items?.length ? 'No items match your filter.' : 'No items yet.'}</p>
        </div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table className="items-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', color: 'var(--text-dim)', fontSize: 13 }}>
                <th style={cellHead}>Name</th>
                <th style={cellHead}>Type</th>
                <th style={cellHead}>Rarity</th>
                <th style={cellHead}>Attune</th>
                <th style={cellHead}>Value</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((i) => (
                <tr
                  key={i.id}
                  onClick={() => setEditingId(i.id)}
                  style={{ cursor: 'pointer', borderTop: '1px solid var(--border)' }}
                >
                  <td style={cell} className="items-name">
                    <strong>{i.name}</strong>
                    {i.tags.length > 0 && (
                      <div style={{ marginTop: 4 }}>
                        <TagChips campaignId={i.campaignId} tags={i.tags} size="small" />
                      </div>
                    )}
                  </td>
                  <td style={cell} className="items-type">{i.category || '—'}</td>
                  <td className="items-rarity" style={{ ...cell, color: RARITY_COLOR[i.rarity], textTransform: 'capitalize' }}>
                    {i.rarity}
                  </td>
                  <td style={cell} className="items-attune">{i.attunement ? 'Yes' : '—'}</td>
                  <td style={cell} className={i.value ? 'items-value' : 'items-value none'}>{i.value || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <ItemModal item={editing} onClose={() => setEditingId(null)} />
      )}
    </div>
  )
}

const cellHead: React.CSSProperties = { padding: '8px 10px', fontWeight: 600 }
const cell: React.CSSProperties = { padding: '10px' }

function ItemModal({ item, onClose }: { item: Item; onClose: () => void }) {
  const confirm = useConfirm()
  const [name, setName] = useState(item.name)
  const [category, setCategory] = useState(item.category)
  const [rarity, setRarity] = useState<ItemRarity>(item.rarity)
  const [imageId, setImageId] = useState<string | null>(item.imageId ?? null)
  const [attunement, setAttunement] = useState(item.attunement)
  const [value, setValue] = useState(item.value)
  const [description, setDescription] = useState(item.description)
  const [tags, setTags] = useState(item.tags)

  async function save() {
    await updateItem(item.id, { name, category, rarity, imageId, attunement, value, description, tags })
    onClose()
  }

  return (
    <SidePanel
      title="Item"
      onClose={onClose}
      footer={
        <>
          <button
            className="btn danger"
            style={{ marginRight: 'auto' }}
            onClick={demoGuard(async () => {
              if (
                await confirm({
                  title: 'Delete item?',
                  message: (
                    <>
                      Delete <strong>{item.name}</strong>? This can't be undone.
                    </>
                  ),
                  confirmLabel: 'Delete',
                  danger: true,
                })
              ) {
                await deleteItem(item.id)
                onClose()
              }
            })}
          >
            Delete
          </button>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={demoGuard(save)}>
            Save
          </button>
        </>
      }
    >
      <fieldset className="demo-ro phone-lines" disabled={isDemo()}>
      <div className="share-bar">
        <ShareControl campaignId={item.campaignId} kind="item" entity={item} />
      </div>
      <div className="row entity-head" style={{ gap: 16, alignItems: 'flex-start' }}>
        <EntityImage campaignId={item.campaignId} imageId={imageId} onChange={setImageId} label="image" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="form-row">
            <div className="field">
              <label>Name</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="field">
              <label>Type / category</label>
              <input className="input" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Weapon, Potion…" />
            </div>
          </div>
        </div>
      </div>
      <div className="form-row">
        <div className="field">
          <label>Rarity</label>
          <select className="select" value={rarity} onChange={(e) => setRarity(e.target.value as ItemRarity)}>
            {RARITIES.map((r) => (
              <option key={r} value={r} style={{ textTransform: 'capitalize' }}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Value</label>
          <input className="input" value={value} onChange={(e) => setValue(e.target.value)} placeholder="500 gp" />
        </div>
      </div>
      <label className="row" style={{ gap: 8, marginBottom: 14, cursor: 'pointer' }}>
        <input type="checkbox" checked={attunement} onChange={(e) => setAttunement(e.target.checked)} />
        Requires attunement
      </label>
      <div className="field">
        <label>Tags</label>
        <TagInput campaignId={item.campaignId} tags={tags} onChange={setTags} />
      </div>
      <RichTextEditor
        campaignId={item.campaignId}
        value={description}
        onChange={setDescription}
        label="Description"
        placeholder="What it does, its history, attunement notes…"
        revealNeedsConfirm={item.sharedWithPlayers === true}
        shareable
      />

      <label className="muted" style={{ fontSize: 13, fontWeight: 500, marginTop: 14, display: 'block' }}>
        Linked from
      </label>
      <div style={{ marginTop: 8 }}>
        <Backlinks campaignId={item.campaignId} kind="item" id={item.id} name={name} />
      </div>
      </fieldset>
    </SidePanel>
  )
}
