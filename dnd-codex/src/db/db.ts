import Dexie, { type EntityTable } from 'dexie'
import { markdownToHtml } from '../lib/mdToHtml'
import { isDemo, DEMO_DB_NAME, REAL_DB_NAME } from '../lib/demo'
import type {
  Campaign,
  Session,
  Location,
  NPC,
  Item,
  Note,
  RollTable,
  PlayerNote,
  StoredImage,
  Link,
  Encounter,
  Scene,
  WorldMap,
  PlotThread,
  TimelineEvent,
  Family,
  RaceGroup,
  GenTable,
  DuelRecord,
  OverviewLayoutRecord,
  CampaignPinsRecord,
  LibraryCharacter,
  MyMap,
  MyMapImage,
  Template,
  PendingChange,
  SyncStateRow,
  SyncOptOutRow,
  PendingGlobalChange,
  GlobalSyncStateRow,
} from './types'

// The Dexie instance. Each table is keyed by `id`; the strings after `id`
// declare additional indexes used for lookups (e.g. all sessions in a
// campaign). Only indexed fields are listed here — Dexie stores the whole
// object regardless.
export class CodexDB extends Dexie {
  campaigns!: EntityTable<Campaign, 'id'>
  sessions!: EntityTable<Session, 'id'>
  locations!: EntityTable<Location, 'id'>
  npcs!: EntityTable<NPC, 'id'>
  items!: EntityTable<Item, 'id'>
  notes!: EntityTable<Note, 'id'>
  rollTables!: EntityTable<RollTable, 'id'>
  playerNotes!: EntityTable<PlayerNote, 'id'>
  images!: EntityTable<StoredImage, 'id'>
  links!: EntityTable<Link, 'id'>
  encounters!: EntityTable<Encounter, 'id'>
  scenes!: EntityTable<Scene, 'id'>
  worldMaps!: EntityTable<WorldMap, 'id'>
  plotThreads!: EntityTable<PlotThread, 'id'>
  timelineEvents!: EntityTable<TimelineEvent, 'id'>
  families!: EntityTable<Family, 'id'>
  raceGroups!: EntityTable<RaceGroup, 'id'>
  // Global one-click-generator word lists, keyed by slot. Universal across all
  // campaigns, so NOT campaign-scoped and not mirrored through the per-campaign
  // records channel; it rides along in JSON backups instead.
  genTables!: EntityTable<GenTable, 'slot'>
  // Reusable, cross-campaign entity templates (T-8). GLOBAL (not campaign-scoped);
  // synced per-user through the user_records channel (see globalSync).
  templates!: EntityTable<Template, 'id'>
  // Daily Duel battle history (T-63), one row per UTC day. GLOBAL; synced per-user
  // through the user_records channel like templates.
  duelHistory!: EntityTable<DuelRecord, 'day'>
  overviewLayout!: EntityTable<OverviewLayoutRecord, 'id'>
  // The user's pinned campaigns (T-230). GLOBAL; rides the user_records channel.
  campaignPins!: EntityTable<CampaignPinsRecord, 'id'>
  // The player's account-level character library (T-138). GLOBAL; rides the user_records channel.
  characters!: EntityTable<LibraryCharacter, 'id'>
  // The user's own battle maps (T-231). GLOBAL; rides the user_records channel. The image
  // bytes are kept apart, per device, so they never travel inside a synced record.
  myMaps!: EntityTable<MyMap, 'id'>
  myMapImages!: EntityTable<MyMapImage, 'id'>
  // Local-only sync bookkeeping (Phase 3). Not exported, not mirrored.
  pending!: EntityTable<PendingChange, 'id'>
  syncState!: EntityTable<SyncStateRow, 'campaignId'>
  syncOptOut!: EntityTable<SyncOptOutRow, 'campaignId'>
  // Local-only GLOBAL sync bookkeeping (the user_records outbox + cursor).
  pendingGlobal!: EntityTable<PendingGlobalChange, 'id'>
  globalSyncState!: EntityTable<GlobalSyncStateRow, 'ownerId'>

  constructor() {
    // In demo mode the whole app runs on a separate, throwaway database so real
    // data is never touched (and it resets on exit). Chosen once at startup.
    super(isDemo() ? DEMO_DB_NAME : REAL_DB_NAME)
    this.version(1).stores({
      campaigns: 'id, name, updatedAt, archived',
      sessions: 'id, campaignId, date, updatedAt',
      locations: 'id, campaignId, name, type, parentLocationId',
      npcs: 'id, campaignId, name, locationId',
      items: 'id, campaignId, name, rarity',
      notes: 'id, campaignId, title, category',
      // Compound indexes let us efficiently find links touching an entity from
      // either side.
      links: 'id, campaignId, [fromKind+fromId], [toKind+toId]',
    })
    // v2 adds roll tables. Dexie carries the v1 stores forward automatically;
    // only the changed/new store needs to be declared here.
    this.version(2).stores({
      rollTables: 'id, campaignId, name, category',
    })
    // v3 adds free-form `tags` to every campaign-scoped entity, indexed with a
    // multiEntry (`*tags`) index so we can query by tag. The upgrade migrates
    // each note's single `category` into its new `tags` array and backfills an
    // empty array on everything else.
    this.version(3)
      .stores({
        sessions: 'id, campaignId, date, updatedAt, *tags',
        locations: 'id, campaignId, name, type, parentLocationId, *tags',
        npcs: 'id, campaignId, name, locationId, *tags',
        items: 'id, campaignId, name, rarity, *tags',
        notes: 'id, campaignId, title, *tags',
        rollTables: 'id, campaignId, name, category, *tags',
      })
      .upgrade(async (tx) => {
        await tx
          .table('notes')
          .toCollection()
          .modify((n: { tags?: string[]; category?: string }) => {
            if (n.tags == null) n.tags = n.category ? [n.category] : []
            delete n.category
          })
        for (const name of ['sessions', 'locations', 'npcs', 'items', 'rollTables']) {
          await tx
            .table(name)
            .toCollection()
            .modify((r: { tags?: string[] }) => {
              if (r.tags == null) r.tags = []
            })
        }
      })
    // v4 adds an `images` store (uploaded images as base64 data URLs) and a
    // `coverImageId` on campaigns.
    this.version(4)
      .stores({
        images: 'id, campaignId',
      })
      .upgrade(async (tx) => {
        await tx
          .table('campaigns')
          .toCollection()
          .modify((c: { coverImageId?: string | null }) => {
            if (c.coverImageId === undefined) c.coverImageId = null
          })
      })
    // v5 adds player notes — a player-scoped notes collection, separate from
    // the DM's per-campaign World Notes.
    this.version(5).stores({
      playerNotes: 'id, campaignId, title, *tags',
    })
    // v6 converts every markdown prose field into the rich-text HTML that the
    // WYSIWYG editor stores. Inline ![](img:<id>) references are resolved to
    // embedded data URLs, after which images that were only used inline (i.e.
    // not a campaign cover) are pruned.
    this.version(6)
      .stores({})
      .upgrade(async (tx) => {
        const images = await tx.table('images').toArray()
        const imageMap = new Map<string, string>(images.map((i) => [i.id, i.dataUrl]))
        const md = (v: unknown) => markdownToHtml(typeof v === 'string' ? v : '', imageMap)

        await tx.table('campaigns').toCollection().modify((c: { description?: string }) => {
          c.description = md(c.description)
        })
        await tx.table('sessions').toCollection().modify((s: { notes?: string; dmNotes?: string }) => {
          s.notes = md(s.notes)
          s.dmNotes = md(s.dmNotes)
        })
        await tx.table('notes').toCollection().modify((n: { body?: string }) => {
          n.body = md(n.body)
        })
        await tx.table('playerNotes').toCollection().modify((n: { body?: string }) => {
          n.body = md(n.body)
        })
        await tx.table('npcs').toCollection().modify((n: { description?: string }) => {
          n.description = md(n.description)
        })
        await tx.table('locations').toCollection().modify((l: { description?: string }) => {
          l.description = md(l.description)
        })
        await tx.table('items').toCollection().modify((i: { description?: string }) => {
          i.description = md(i.description)
        })

        // Images now live inline in the HTML; keep only those used as covers.
        const campaigns = await tx.table('campaigns').toArray()
        const coverIds = new Set(
          campaigns.map((c) => c.coverImageId).filter((id): id is string => Boolean(id)),
        )
        const orphans = images.filter((i) => !coverIds.has(i.id)).map((i) => i.id)
        if (orphans.length) await tx.table('images').bulkDelete(orphans)
      })
    // v7 backfills the new structured world-building fields on locations.
    this.version(7).upgrade(async (tx) => {
      await tx
        .table('locations')
        .toCollection()
        .modify((l: Record<string, unknown>) => {
          l.governmentType ??= ''
          l.rulerNpcId ??= null
          l.currency ??= ''
          l.religion ??= ''
          l.departments ??= ''
          l.population ??= ''
          l.prosperity ??= ''
          l.imports ??= ''
          l.exports ??= ''
          l.pointsOfInterest ??= ''
          l.allyIds ??= []
          l.enemyIds ??= []
        })
    })
    // v8: campaigns gain a dm/player role (existing ones are DM campaigns);
    // player notes gain a section + journal date + quest status.
    this.version(8).upgrade(async (tx) => {
      await tx
        .table('campaigns')
        .toCollection()
        .modify((c: Record<string, unknown>) => {
          c.role ??= 'dm'
        })
      await tx
        .table('playerNotes')
        .toCollection()
        .modify((n: Record<string, unknown>) => {
          n.section ??= 'notes'
          n.date ??= ''
          n.status ??= ''
        })
    })
    // v9: campaigns gain a list of external quick links.
    this.version(9).upgrade(async (tx) => {
      await tx
        .table('campaigns')
        .toCollection()
        .modify((c: Record<string, unknown>) => {
          c.externalLinks ??= []
        })
    })
    // v10: player campaigns can link to a cloud campaign (for account shares).
    this.version(10).upgrade(async (tx) => {
      await tx
        .table('campaigns')
        .toCollection()
        .modify((c: Record<string, unknown>) => {
          c.linkedCampaignId ??= null
        })
    })
    // v11 adds local-only sync bookkeeping tables (Phase 3 full campaign sync):
    // `pending` is the push outbox, `syncState` tracks each campaign's pull
    // cursor. No existing data is touched.
    this.version(11).stores({
      pending: '++id, campaignId, [table+recordId]',
      syncState: 'campaignId',
    })
    // v12 adds a local-only per-device sync opt-out list (presence = don't sync
    // this campaign in this browser). Also not exported / not mirrored.
    this.version(12).stores({
      syncOptOut: 'campaignId',
    })
    // v13 adds prepared combat encounters (the encounter builder).
    this.version(13).stores({
      encounters: 'id, campaignId, name, updatedAt',
    })
    // v14 adds battle maps (VTT scenes). Additive; no existing data touched.
    this.version(14).stores({
      scenes: 'id, campaignId, name, updatedAt',
    })
    // v15 adds global generator word-list tables, keyed by slot. Local-only.
    this.version(15).stores({
      genTables: 'slot',
    })
    // v16 adds world maps (prep/reference maps with pins). Additive; synced.
    this.version(16).stores({
      worldMaps: 'id, campaignId, name, updatedAt',
    })
    // v17 adds the campaign timeline: plot threads + dated events. Additive; synced.
    this.version(17).stores({
      plotThreads: 'id, campaignId, updatedAt',
      timelineEvents: 'id, campaignId, sortKey, updatedAt',
    })
    // v18 adds reusable entity templates (T-8) and the GLOBAL sync bookkeeping
    // (per-user outbox + cursor for the user_records channel). Additive.
    this.version(18).stores({
      templates: 'id, kind, updatedAt',
      pendingGlobal: '++id, [table+recordId]',
      globalSyncState: 'ownerId',
    })
    // v19 adds campaign race groups (T-38). Additive; synced.
    this.version(19).stores({
      raceGroups: 'id, campaignId, name, updatedAt',
    })
    // v20 adds campaign families (T-38). Additive; synced.
    this.version(20).stores({
      families: 'id, campaignId, name, updatedAt',
    })
    // v21 adds the Daily Duel battle history (T-63), keyed by UTC day. Additive;
    // rides the global user_records channel (no Supabase migration).
    this.version(21).stores({
      duelHistory: 'day, updatedAt',
    })
    // v22 adds the saved campaign Overview layout (T-88): one record per account, keyed
    // by a fixed UUID (the cloud id column is a uuid). Additive; rides the global user_records channel
    // (no Supabase migration).
    this.version(22).stores({
      overviewLayout: 'id, updatedAt',
    })
    // v23 adds the player's account-level character library (T-138). Additive; rides the global
    // user_records channel (kind 'character', no Supabase migration).
    this.version(23).stores({
      characters: 'id, updatedAt',
    })
    // v24 adds the pinned campaigns (T-230): one record per account. Additive; rides the global
    // user_records channel (kind 'campaignPins', no Supabase migration).
    this.version(24).stores({
      campaignPins: 'id, updatedAt',
    })
    // v25 adds "My maps" (T-231). Additive; `myMaps` rides the global user_records channel
    // (kind 'myMap'), `myMapImages` is local-only.
    this.version(25).stores({
      myMaps: 'id, updatedAt',
      myMapImages: 'id',
    })
  }
}

export const db = new CodexDB()

/** Convenience for generating record ids consistently across the app. */
export function newId(): string {
  return crypto.randomUUID()
}

/** Current timestamp as an ISO string. */
export function now(): string {
  return new Date().toISOString()
}
