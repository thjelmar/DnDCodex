import { useState } from 'react'
import { DARK_FROM, DARKNESS_PRESET, LIGHT_PRESETS, darknessOf, lightStep } from '../lib/light'
import { setLightQuality, useLightQuality, type LightQuality } from '../lib/lightQuality'
import { sheetVision } from '../lib/senses'
import { newId } from '../db/db'
import type { LibraryCharacter, NPC, SceneGrid, SceneLightSource, SceneToken, TokenVision } from '../db/types'

// The DM's lighting controls (T-249): the scene settings, the Light tool and a token's torch and senses.

const num = (v: string) => (v === '' ? undefined : Math.max(0, Math.min(1000, Number(v) || 0)))

export function LightingSettings({ grid, lights, setGrid, setLights }: {
  grid: SceneGrid
  lights: SceneLightSource[]
  setGrid: (patch: Partial<SceneGrid>) => void
  setLights: (next: SceneLightSource[]) => void
}) {
  const quality = useLightQuality()
  const darkness = darknessOf(grid)
  const all = (on: boolean) => setLights(lights.map((l) => ({ ...l, on })))
  function toggle(on: boolean) {
    setGrid({ lighting: on, ...(on && darkness === 0 ? { light: 'dark' as const, darkness: 1 } : {}) })
    // Imported lights start off. With none on, a dark map would be black, so switch them on.
    if (on && lights.length && !lights.some((l) => l.on)) all(true)
  }
  return (
    <>
      <label className="battlemap-check">
        <input type="checkbox" data-testid="lighting-on" checked={!!grid.lighting} onChange={(e) => toggle(e.target.checked)} />
        Dynamic lighting
      </label>
      {!grid.lighting ? (
        <p className="faint" style={{ fontSize: 12 }}>Lights and senses decide what is seen. Dungeondraft paints its lights into the picture, so this starts off.</p>
      ) : (
        <>
          <label className="bm-slider">
            Darkness {Math.round(darkness * 100)}%
            <input type="range" data-testid="lighting-darkness" min={0} max={100} step={5} value={Math.round(darkness * 100)}
              onChange={(e) => {
                const d = Number(e.target.value) / 100
                setGrid({ darkness: d, light: lightStep(d) })
              }} />
          </label>
          <p className="faint" style={{ fontSize: 12 }}>
            {darkness >= DARK_FROM
              ? 'A square with no light is dark: only darkvision and other senses see there.'
              : `Every square has enough light to see. At ${DARK_FROM * 100}% or more, unlit squares are dark.`}
          </p>
          {lights.length > 0 && (
            <div className="row" style={{ gap: 6 }}>
              <button type="button" className="btn small" onClick={() => all(true)}>All lights on</button>
              <button type="button" className="btn small" onClick={() => all(false)}>All lights off</button>
            </div>
          )}
          <label>
            Lighting quality on this device
            <select className="select" data-testid="lighting-quality" value={quality} onChange={(e) => setLightQuality(e.target.value as LightQuality)}>
              <option value="auto">Auto</option>
              <option value="low">Low (slow devices)</option>
            </select>
          </label>
        </>
      )}
    </>
  )
}

const PRESETS = [...LIGHT_PRESETS, DARKNESS_PRESET]

/** The Light tool: tap the map to place a light, tap a light to edit it. */
export function useLightTool(grid: SceneGrid, lights: SceneLightSource[], commit: (next: SceneLightSource[]) => void) {
  const [active, setActive] = useState(false)
  const [preset, setPreset] = useState<string>('torch')
  const [picked, setPicked] = useState<string | null>(null)
  const selected = lights.find((l) => l.id === picked) ?? null
  function onBoardTap(p: { x: number; y: number }) {
    const col = (p.x - grid.offsetX) / grid.cellPx
    const row = (p.y - grid.offsetY) / grid.cellPx
    const hit = lights.find((l) => Math.hypot(l.col - col, l.row - row) <= 0.4)
    if (hit) return setPicked(hit.id)
    const from = PRESETS.find((x) => x.id === preset) ?? LIGHT_PRESETS[0]
    const light: SceneLightSource = {
      id: newId(),
      // Half squares: the middle of a square or a grid corner.
      col: Math.round(col * 2) / 2,
      row: Math.round(row * 2) / 2,
      brightFt: from.brightFt,
      dimFt: from.dimFt,
      on: true,
      ...('color' in from ? { color: from.color } : { kind: 'darkness' as const }),
      ...('flicker' in from ? { flicker: true } : {}),
    }
    setPicked(light.id)
    commit([...lights, light])
  }
  const patch = (p: Partial<SceneLightSource>) => commit(lights.map((l) => (l.id === picked ? { ...l, ...p } : l)))
  const remove = () => commit(lights.filter((l) => l.id !== picked))
  return { active, setActive, preset, setPreset, selected, onBoardTap, patch, remove }
}

export function LightBar({ tool }: { tool: ReturnType<typeof useLightTool> }) {
  const l = tool.selected
  return (
    <div className="row" data-testid="light-bar" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      <div className="bm-kchips" role="group" aria-label="Light to place">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" className={`bm-kchip${tool.preset === p.id ? ' on' : ''}`} aria-pressed={tool.preset === p.id} onClick={() => tool.setPreset(p.id)}>
            {p.label}
          </button>
        ))}
      </div>
      <span className="faint">Tap the map to place it. Tap a light to change it.</span>
      {l && (
        <div className="row" data-testid="light-selected" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {l.kind !== 'darkness' && (
            <label className="row" style={{ gap: 4 }}>
              Bright ft
              <input className="input" style={{ width: 70 }} type="number" min={0} step={5} value={l.brightFt} onChange={(e) => tool.patch({ brightFt: num(e.target.value) ?? 0 })} />
            </label>
          )}
          <label className="row" style={{ gap: 4 }}>
            {l.kind === 'darkness' ? 'Radius ft' : 'Dim ft'}
            <input className="input" style={{ width: 70 }} type="number" min={0} step={5} value={l.dimFt} onChange={(e) => tool.patch({ dimFt: num(e.target.value) ?? 0 })} />
          </label>
          <label className="row" style={{ gap: 4, minHeight: 44 }}>
            <input type="checkbox" checked={l.on === true} onChange={(e) => tool.patch({ on: e.target.checked })} /> On
          </label>
          {l.kind !== 'darkness' && (
            <label className="row" style={{ gap: 4, minHeight: 44 }}>
              <input type="checkbox" data-testid="light-flicker" checked={l.flicker === true} onChange={(e) => tool.patch({ flicker: e.target.checked })} /> Flicker
            </label>
          )}
          <button type="button" className="btn danger small" onClick={tool.remove}>Delete light</button>
        </div>
      )}
      <button type="button" className="btn small" onClick={() => tool.setActive(false)}>Done</button>
    </div>
  )
}

const SENSE_FIELDS: [keyof TokenVision, string][] = [
  ['darkvisionFt', 'Darkvision'],
  ['blindsightFt', 'Blindsight'],
  ['truesightFt', 'Truesight'],
  ['devilsSightFt', 'Devil’s sight'],
]

/** A token's carried light and senses. A blank sense comes from the sheet. */
export function TokenLighting({ token, npcs, characters, patch }: {
  token: SceneToken
  npcs: NPC[]
  characters: LibraryCharacter[]
  patch: (p: Partial<SceneToken>) => void
}) {
  const sheet = sheetVision(token, npcs, characters)
  const vision = token.vision ?? {}
  const carried = token.light
  const preset = !carried ? '' : LIGHT_PRESETS.find((p) => p.brightFt === carried.brightFt && p.dimFt === carried.dimFt && p.color === carried.color)?.id ?? 'custom'
  function set(key: keyof TokenVision, value: number | boolean | undefined) {
    const next: Record<string, unknown> = { ...vision, [key]: value }
    if (value === undefined) delete next[key]
    patch({ vision: Object.keys(next).length ? (next as TokenVision) : null })
  }
  return (
    <div className="field" data-testid="token-lighting">
      <label>
        Carries a light
        <select className="select" data-testid="token-light" value={preset}
          onChange={(e) => {
            const p = LIGHT_PRESETS.find((x) => x.id === e.target.value)
            patch({ light: p ? { brightFt: p.brightFt, dimFt: p.dimFt, color: p.color, ...('flicker' in p ? { flicker: true } : {}) } : null })
          }}>
          <option value="">None</option>
          {LIGHT_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label} ({p.brightFt}/{p.dimFt} ft)</option>)}
          {preset === 'custom' && <option value="custom">Custom ({carried!.brightFt}/{carried!.dimFt} ft)</option>}
        </select>
      </label>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        {SENSE_FIELDS.map(([key, label]) => (
          <label key={key} style={{ width: 110 }}>
            {label} ft
            <input className="input" type="number" min={0} step={5} data-testid={`token-${key}`}
              value={(vision[key] as number | undefined) ?? ''}
              placeholder={String(sheet[key] ?? 'none')}
              onChange={(e) => set(key, num(e.target.value))} />
          </label>
        ))}
      </div>
      <label className="battlemap-check">
        <input type="checkbox" checked={vision.sees !== false} onChange={(e) => set('sees', e.target.checked ? undefined : false)} />
        Gives the party sight
      </label>
    </div>
  )
}
