// Core domain types for Squonk's Table (formerly D&D Codex).
//
// Every persisted record carries a string `id` (crypto.randomUUID) plus
// `createdAt` / `updatedAt` ISO timestamps. Records that belong to a campaign
// carry `campaignId`. Keeping these conventions uniform lets generic helpers
// (create/update/delete, linking, export) work across every entity type.

export type Id = string
export type ISODate = string // e.g. "2026-08-04T12:00:00.000Z" or "2026-08-04"

/** Every entity kind that can be linked to another. */
export type EntityKind =
  | 'campaign'
  | 'session'
  | 'npc'
  | 'location'
  | 'item'
  | 'note'
  | 'playernote'

export interface BaseRecord {
  id: Id
  createdAt: ISODate
  updatedAt: ISODate
}

/**
 * Whether this campaign is one the user runs (DM section, full world-building)
 * or one they merely play in (Player section, a lightweight notes home).
 */
export type CampaignRole = 'dm' | 'player'

/** A labeled external link (e.g. a D&D Beyond page) shown as a button. */
export interface ExternalLink {
  id: Id
  label: string
  /** An http(s) URL. */
  url: string
}

/** A single campaign / world. The top-level container for everything else. */
export interface Campaign extends BaseRecord {
  name: string
  /** Short pitch / summary shown on cards. */
  summary: string
  /** Long-form world overview (markdown). */
  description: string
  /** Accent color used for the campaign's cards and headers. */
  color: string
  /** IDs of other campaigns referenced by this one (shared worlds, sequels). */
  relatedCampaignIds: Id[]
  archived: boolean
  /** Optional cover image (StoredImage id) shown on the overview page. */
  coverImageId: Id | null
  /** dm = you run it; player = you play in it (Player section only). */
  role: CampaignRole
  /** Health markers players may see on enemies (T-100). Each is an opt-in; all off when absent. */
  combatMarkers?: { injured?: boolean; bloodied?: boolean; deathsDoor?: boolean }
  /** DM's battle map switch (T-250): no glides, swings, flicker or fades for anyone at the table. */
  reduceEffects?: boolean
  /** Quick links to external tools (D&D Beyond, character sheets, VTT…). */
  externalLinks: ExternalLink[]
  /**
   * For a player campaign created by joining a DM's campaign: the cloud
   * campaign id it's linked to, so account-delivered shares land here. Null for
   * DM campaigns and manually-added player campaigns.
   */
  linkedCampaignId: Id | null
  /**
   * For a player campaign whose DM removed the player (T-212): the cloud campaign
   * it was linked to, so rejoining restores the link. Optional and not indexed.
   */
  removedFromCampaignId?: Id | null
  /**
   * When the next session is planned (ISO `yyyy-mm-dd`), set by the DM. Drives
   * the player header's session-status indicator. A lightweight stand-in until
   * the calendar add-on; null when nothing is scheduled.
   */
  nextSessionDate?: string | null
  /** Optional start time for the next session (`HH:mm`, 24h), shown with the date. */
  nextSessionTime?: string | null
  /**
   * If the DM moves the session off a day it was planned for, the date it was
   * moved *from* (ISO `yyyy-mm-dd`). Lets the indicator show "Rescheduled to …"
   * on the original day. Cleared once that day has passed.
   */
  rescheduledFrom?: string | null
  /**
   * Discord server (guild) and voice-channel IDs for the "Join voice" link and
   * the future live-roster bot (T-42/T-43). Set by the DM from a channel link;
   * both null when voice isn't wired up. Optional, so no Dexie migration — the
   * fields ride the generic `records` sync channel like the rest of the campaign.
   */
  discordGuildId?: string | null
  discordVoiceChannelId?: string | null
}

/**
 * An uploaded image, stored as a base64 data URL so it serializes into the JSON
 * backup and renders directly without object-URL lifecycle management. Uploads
 * are downscaled on the client (see lib/image.ts) to keep storage reasonable.
 */
export interface StoredImage extends BaseRecord {
  campaignId: Id
  /** Original filename, used as default alt text. */
  name: string
  mime: string
  /** base64 data URL (e.g. "data:image/webp;base64,…"). Kept locally for offline
   *  render; for map images with a `storagePath` it is NOT synced to the cloud. */
  dataUrl: string
  /** For battle-map images: the object path in the `battlemaps` Storage bucket
   *  (migration 0021). When set, the base64 `dataUrl` is stripped from the cloud
   *  `records` sync and other devices re-fetch the binary from Storage. */
  storagePath?: string
  width: number
  height: number
  /** Approximate decoded byte size, for display. */
  bytes: number
  /** True for images uploaded into the campaign Gallery (vs. a cover/portrait). */
  inGallery?: boolean
  /** True for images uploaded as a Handout (its own surface, separate from the
   *  Gallery album). Handouts publish to shared_images with kind = 'handout'. */
  isHandout?: boolean
  /** Optional caption shown in the gallery and to players. */
  caption?: string
  /** True when this gallery image is shared to the campaign's players (live). */
  sharedWithPlayers?: boolean
}

/** A play session with a date and notes. */
export interface Session extends BaseRecord {
  campaignId: Id
  title: string
  /** Calendar date of the session (YYYY-MM-DD). */
  date: ISODate
  /** Player-facing recap / notes (markdown). */
  notes: string
  /** Private DM-only notes for this session (markdown). */
  dmNotes: string
  /** Free-form organizational tags. */
  tags: string[]
  /** Live-shared to players (Phase 3c). */
  sharedWithPlayers?: boolean
  sharedPushedHash?: string
  /** Section keys the DM chose to share (see lib/reveal SECTIONS); undefined = all. */
  sharedSections?: string[]
}

// Ordered roughly from largest to smallest scope. The nesting hierarchy is
// world > region > kingdom > city/town/village, with dungeon/landmark/other as
// leaf places that can sit anywhere.
/** All location types, as a runtime list (largest → smallest for the tree). */
export const LOCATION_TYPES = [
  'world',
  'region',
  'kingdom',
  'city',
  'town',
  'village',
  'dungeon',
  'landmark',
  'other',
] as const
export type LocationType = (typeof LOCATION_TYPES)[number]

/**
 * A place in the world. Locations nest via `parentLocationId` (the "auto-link"
 * up to its containing region/kingdom/world). Beyond the shared fields, each
 * type surfaces a relevant subset of the structured fields below in the editor
 * (e.g. currency/government on a kingdom; population/trade on a settlement).
 */
export interface Location extends BaseRecord {
  campaignId: Id
  name: string
  type: LocationType
  /** Header image (StoredImage id) shown at the top of the location. */
  imageId?: Id | null
  /** Rich-text (HTML) description. */
  description: string
  /** Containing location — the auto-link up the hierarchy. */
  parentLocationId: Id | null
  /** Free-form organizational tags. */
  tags: string[]

  // --- Structured world-building fields (all optional per type) ---
  /** Kingdom: form of government, e.g. "Feudal monarchy". */
  governmentType: string
  /** Kingdom/settlement: the ruler or leader, linked to an NPC. */
  rulerNpcId: Id | null
  /** Kingdom: official currency. */
  currency: string
  /** Kingdom/settlement: dominant religion(s). */
  religion: string
  /** Kingdom: governing departments / bodies (HTML). */
  departments: string
  /** Settlement: population, kept as text to allow "~5,000" etc. */
  population: string
  /** Settlement: prosperity level (see PROSPERITY_LEVELS). */
  prosperity: string
  /** Settlement: main imports. */
  imports: string
  /** Settlement: main exports. */
  exports: string
  /** Settlement: notable points of interest (HTML). */
  pointsOfInterest: string
  /** Other locations this one is allied with. */
  allyIds: Id[]
  /** Other locations this one is in conflict with. */
  enemyIds: Id[]
  /** Live-shared to players (Phase 3c). */
  sharedWithPlayers?: boolean
  sharedPushedHash?: string
  /** Section keys the DM chose to share (see lib/reveal SECTIONS); undefined = all. */
  sharedSections?: string[]
  /** shared_images row id of the portrait published to the player gallery. */
  sharedPortraitId?: Id | null
}

/** The six ability scores, keyed by their short names. */
export type AbilityKey = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha'

/** One named entry in a stat-block section (a trait, action, reaction, …). */
export interface StatBlockEntry {
  id: Id
  name: string
  /** Body text; plain text, line breaks preserved. */
  text: string
  /** Hidden from players when the stat block is shared (Phase 3d). */
  spoiler?: boolean
  /** Reveal-output only: this entry was redacted (show a "hidden" marker). */
  hidden?: boolean
}

/** A DM-only reference link on a stat block (source page, homebrew doc). Never
 *  included in the player-facing reveal — kept on the DM's side only. */
export interface StatBlockReference {
  id: Id
  /** Display text; falls back to the URL when empty. */
  label: string
  url: string
}

/** Fixed stat-block rows the DM can mark as spoilers (each hidden as a unit). */
export interface StatBlockSectionSpoilers {
  /** AC / HP / Speed / Initiative. */
  core?: boolean
  /** The six ability scores row. */
  abilities?: boolean
  /** Skills / resistances / immunities / vulnerabilities / senses / languages. */
  secondary?: boolean
  /** CR / PB / XP. */
  cr?: boolean
  /** Habitat / gear / treasure. */
  gear?: boolean
}

/**
 * A structured 5e (2024) monster/NPC stat block, matching the D&D Beyond field
 * order. Everything is optional/empty by default; the editor and renderer
 * compute ability modifiers, saving throws, proficiency bonus, and XP so the
 * DM never hand-maths them. Absent (undefined/null) means "no stat block yet".
 */
export interface StatBlock {
  size: string
  /** Creature type + any tags, e.g. "Humanoid (Wizard)". */
  creatureType: string
  alignment: string
  ac: string
  /** Hit points, incl. hit dice text, e.g. "170 (31d8 + 31)". */
  hp: string
  speed: string
  /** Initiative bonus text, e.g. "+7 (17)". Empty = derive from DEX. */
  initiative: string
  abilities: Record<AbilityKey, number>
  /** Ability keys the creature is proficient in for saving throws. */
  saveProficiencies: AbilityKey[]
  /** Proficiency bonus override; empty = derive from CR. */
  pb: string
  skills: string
  resistances: string
  immunities: string
  vulnerabilities: string
  senses: string
  languages: string
  /** Challenge rating as text, e.g. "12", "1/2", "1/8". */
  cr: string
  habitat: string
  gear: string
  treasure: string
  traits: StatBlockEntry[]
  actions: StatBlockEntry[]
  /** Spellcasting entries — spells count as actions, so they share the entry
   *  shape (name + text) and spoiler handling. Optional for blocks saved before
   *  this field existed. */
  spellcasting?: StatBlockEntry[]
  bonusActions: StatBlockEntry[]
  reactions: StatBlockEntry[]
  legendaryActions: StatBlockEntry[]
  /** DM-only reference links (source page, homebrew doc). Stripped from the
   *  player reveal, so they never leave the DM's browser. */
  referenceLinks?: StatBlockReference[]
  /** Fixed rows hidden from players when shared (per-entry spoilers live on the
   *  entries themselves). */
  sectionSpoilers?: StatBlockSectionSpoilers
}

/** A non-player character. */
export interface NPC extends BaseRecord {
  campaignId: Id
  name: string
  /** Role / occupation (e.g. "Innkeeper", "Big Bad"). */
  role: string
  /** Ancestry / species (e.g. "Human", "Mind Flayer"). */
  race: string
  /** Portrait image (StoredImage id), shown in the editor and list. */
  imageId?: Id | null
  /** Token icon override (T-64), a slug from lib/tokenIconCatalog; unset = automatic. */
  tokenIcon?: string | null
  description: string
  /** Where this NPC is usually found. */
  locationId: Id | null
  /** The family/house this NPC belongs to (T-38), or null. Clusters and colors
   *  them together on the thought map. */
  familyId?: Id | null
  /** Structured stat block. Null/undefined until the DM builds one. */
  statBlockData?: StatBlock | null
  /** Freeform additional mechanical notes (markdown), below the stat block. */
  statBlock: string
  /** Disposition toward the party. */
  disposition: 'friendly' | 'neutral' | 'hostile' | 'unknown'
  /** Free-form organizational tags. */
  tags: string[]
  /** Live-shared to players (Phase 3c). */
  sharedWithPlayers?: boolean
  /** Content hash of the last snapshot pushed to players (for change detection). */
  sharedPushedHash?: string
  /** Section keys the DM chose to share (see lib/reveal SECTIONS); undefined = all. */
  sharedSections?: string[]
  /** shared_images row id of the portrait published to the player gallery (when
   *  the Portrait section is shared); lets us retract the right gallery copy on
   *  change/remove/stop. */
  sharedPortraitId?: Id | null
}

export type ItemRarity =
  | 'common'
  | 'uncommon'
  | 'rare'
  | 'very rare'
  | 'legendary'
  | 'artifact'

/** A piece of loot / equipment. */
export interface Item extends BaseRecord {
  campaignId: Id
  name: string
  rarity: ItemRarity
  /** Type (e.g. "Weapon", "Wondrous Item", "Potion"). */
  category: string
  /** Image (StoredImage id) of the item. */
  imageId?: Id | null
  description: string
  attunement: boolean
  /** Approximate value in gp (freeform text to allow "priceless" etc.). */
  value: string
  /** Free-form organizational tags. */
  tags: string[]
  /** Live-shared to players (Phase 3c). */
  sharedWithPlayers?: boolean
  sharedPushedHash?: string
  /** Section keys the DM chose to share (see lib/reveal SECTIONS); undefined = all. */
  sharedSections?: string[]
  /** shared_images row id of the portrait published to the player gallery. */
  sharedPortraitId?: Id | null
}

/** A freeform world-building note / wiki page within a campaign. */
export interface Note extends BaseRecord {
  campaignId: Id
  title: string
  /** Body (markdown). */
  body: string
  /** Organizational tags (e.g. "Lore", "Factions", "History"). */
  tags: string[]
  /** Live-shared to players (Phase 3c). */
  sharedWithPlayers?: boolean
  sharedPushedHash?: string
  /** Section keys the DM chose to share (see lib/reveal SECTIONS); undefined = all. */
  sharedSections?: string[]
}

/** Sections of a player campaign's home. */
export type PlayerNoteSection = 'journal' | 'character' | 'quests' | 'people' | 'notes'

/** One class entry on a character sheet (multiclass = more than one). */
export interface CharacterClass {
  name: string
  level: number
  subclass?: string
}

/** One inventory line on a character sheet. */
export interface CharacterItem {
  name: string
  qty: number
  equipped: boolean
  attuned?: boolean
  rarity?: string
  type?: string
}

/** A feature or trait (racial trait, class/subclass feature). Import-derived. */
export interface CharacterFeature {
  name: string
  /** Short one-line summary (HTML/template markup stripped). */
  snippet?: string
  /** Where it came from — e.g. "Dwarf", "Barbarian", "Path of Wild Magic". */
  source?: string
  /** Class/level a class feature is gained at. */
  level?: number
}

/** A weapon or special attack, with the to-hit and damage we could compute. */
export interface CharacterAttack {
  name: string
  /** e.g. "Melee", "Ranged", "Thrown (30/120)". */
  range?: string
  /** Attack bonus (e.g. +8) — null when we couldn't resolve it reliably. */
  toHit?: number | null
  /** Damage string incl. ability/magic mods, e.g. "1d12 + 6 slashing". */
  damage?: string
  /** Notes — properties (Heavy, Two-Handed…), magic bonus, or "verify". */
  note?: string
}

/** One spell known/prepared. Level 0 = cantrip. */
export interface CharacterSpell {
  name: string
  level: number
  school?: string
  prepared?: boolean
  concentration?: boolean
  ritual?: boolean
  /** Where it came from — e.g. "Wizard", "Amulet of…", "Feat". */
  source?: string
}

/** Spellcasting summary for the primary spellcasting class. */
export interface Spellcasting {
  ability?: AbilityKey
  saveDc?: number | null
  attackBonus?: number | null
}

/** One row of the spell-slot ladder. */
export interface SpellSlot {
  level: number
  total: number
}

/**
 * A structured player character sheet (v1). Holds what we can reliably import
 * from D&D Beyond; freeform backstory stays in PlayerNote.body. Ability scores
 * and HP are the FINAL values (after racial/feat modifiers). AC and other
 * derived values may be absent (flagged "verify" in the UI) until a full
 * modifier engine lands (v2). Non-indexed — no Dexie migration, like
 * NPC.statBlockData.
 */
export interface CharacterSheet {
  species: string
  classes: CharacterClass[]
  background: string
  alignment: string
  /** Total character level (sum of class levels). */
  level: number
  xp?: number
  /** Final ability scores (after modifiers). */
  abilities: Record<AbilityKey, number>
  saveProficiencies: AbilityKey[]
  /** Skill names the character is proficient in (from DDB proficiency modifiers). */
  skillProficiencies: string[]
  proficiencyBonus?: number
  /** Armor Class — null when we couldn't compute it reliably (verify). */
  ac?: number | null
  maxHp?: number | null
  currentHp?: number | null
  tempHp?: number
  speeds: { walk?: number; fly?: number; swim?: number; climb?: number; burrow?: number }
  senses?: string
  currency?: { pp: number; gp: number; ep: number; sp: number; cp: number }
  // Tier 1 sections (matching D&D Beyond) — all optional / import-driven.
  languages?: string[]
  proficiencies?: { armor: string[]; weapons: string[]; tools: string[] }
  resistances?: string[]
  immunities?: string[]
  feats?: string[]
  backgroundFeature?: string
  personality?: { traits?: string; ideals?: string; bonds?: string; flaws?: string }
  inventory?: CharacterItem[]
  // Tier 2 sections — import-derived, shown read-only.
  features?: CharacterFeature[]
  attacks?: CharacterAttack[]
  spells?: CharacterSpell[]
  spellcasting?: Spellcasting
  /** Spell-slot ladder (levels 1–9 that have any slots). */
  spellSlots?: SpellSlot[]
  /** Warlock Pact Magic slots, kept separate from regular slots. */
  pactMagic?: SpellSlot[]
  /** Local StoredImage id for the portrait, once imported. */
  imageId?: Id | null
  /** Remote D&D Beyond avatar URL (source / fallback until stored locally). */
  avatarUrl?: string
  /** Import provenance — present only on DDB-linked sheets. */
  ddb?: { characterId: number; url: string; lastImportedAt: ISODate }
}

/**
 * A character in the player's account library (T-138): not linked to any campaign.
 * GLOBAL, synced per-user through the user_records channel. Assigning it to a campaign
 * turns it into a `section: 'character'` PlayerNote there and removes this record;
 * unassigning does the reverse. The portrait is the cropped image inline (a small data
 * URL), because stored images belong to a campaign.
 */
export interface LibraryCharacter {
  id: Id
  title: string
  body: string
  tags: string[]
  portrait?: string | null
  tokenIcon?: string | null
  characterData?: CharacterSheet | null
  createdAt: ISODate
  updatedAt: ISODate
}

/**
 * A battle map the user keeps for themself (T-231, "My maps"): an image, a name and a grid,
 * in no campaign. GLOBAL; synced per-user through `user_records` (kind 'myMap'). The image
 * is NOT part of this record: it lives in `myMapImages` on each device and in the private
 * `my-maps` Storage bucket (migration 0058).
 */
export interface MyMap {
  id: Id
  name: string
  mime: string
  /** Image size in pixels. The image never changes after upload. */
  width: number
  height: number
  bytes: number
  grid: SceneGrid
  /** The account it belongs to; null when made signed out (T-239). See myMapOwner. */
  ownerId?: Id | null
  /** The `updatedAt` last known to be in the cloud (T-239). */
  cloudAt?: ISODate
  createdAt: ISODate
  updatedAt: ISODate
}

/** This device's copy of a My maps image. Local-only: never synced or exported. */
export interface MyMapImage {
  /** The MyMap id. */
  id: Id
  dataUrl: string
  /** A small preview for lists, so they don't decode every full map. */
  thumbUrl: string
  /** The account whose Storage folder holds this image; unset until an upload worked. */
  uploadedFor?: Id
}

/**
 * A player's personal entry for a campaign — kept separate from the DM's World
 * Notes. Each entry lives in a section of the player's campaign home.
 */
export interface PlayerNote extends BaseRecord {
  campaignId: Id
  /** Which section of the player home this entry belongs to. */
  section: PlayerNoteSection
  title: string
  /** Body (rich-text HTML, supports images and [[wiki links]]). */
  body: string
  tags: string[]
  /** Journal entries: the session date (YYYY-MM-DD). Empty otherwise. */
  date: string
  /** Quests: 'active' | 'completed' | 'failed'. Empty otherwise. */
  status: string
  /** "My Character" entries (section === 'character'): a structured sheet.
   *  Non-indexed like NPC.statBlockData — no Dexie migration. */
  characterData?: CharacterSheet | null
  /** Characters (T-138): portrait (StoredImage id), shown in the list, the sheet and as
   *  the token art. Non-indexed and optional, so older records and older releases are fine. */
  imageId?: Id | null
  /** Characters (T-138): a token icon picked on purpose, a slug from lib/tokenIconCatalog;
   *  unset = the portrait, else the automatic icon. */
  tokenIcon?: string | null
  /** Characters (T-138): the one the live Me tab and the Join form use. At most one per
   *  campaign; when none is set the most recently edited character stands in. */
  active?: boolean
  /** Journal entries written from a live session: the DM's Session id this entry
   *  belongs to, so re-joining the same session reopens the same notes.
   *  Non-indexed — no Dexie migration. */
  sessionRef?: string
}

/** One row of a roll table. Weight controls how many die faces it covers. */
export interface RollTableEntry {
  id: Id
  /** The result text shown when this entry is rolled (markdown). */
  text: string
  /** Relative likelihood — how many consecutive die numbers this row spans. */
  weight: number
}

/**
 * A random table (loot, encounters, wild magic, rumors…). Entries are weighted;
 * the effective die size is the sum of all weights, and each entry occupies a
 * contiguous range of that die (computed in lib/roll.ts).
 */
/** A generator suggestion the DM declined, kept with the time it was dismissed
 *  so it lapses (and can be re-offered) after the retention window rather than
 *  nagging forever. Pending suggestions themselves are derived (the built-in
 *  reservoir minus the table's own entries minus active dismissals), so only
 *  the dismissals need to persist. */
export interface DismissedSuggestion {
  text: string
  /** When it was dismissed (ISO) — drives the retention window. */
  dismissedAt: ISODate
}

export interface RollTable extends BaseRecord {
  campaignId: Id
  name: string
  /** Optional grouping label shown in the tables list (e.g. "Loot"). */
  category: string
  description: string
  entries: RollTableEntry[]
  /** Free-form organizational tags. */
  tags: string[]
}

/** A global one-click-generator word list, keyed by its slot (see lib/genTables
 *  GenSlot). Universal across every campaign — edited under Tools → Generators,
 *  stored locally (not campaign-scoped, not mirrored). A slot with no row falls
 *  back to the built-in list. */
export interface GenTable {
  /** The generator slot this list drives (e.g. "tavern-name"). Primary key. */
  slot: string
  entries: RollTableEntry[]
  /** Built-in suggestions the DM declined; expire after the retention window. */
  dismissedSuggestions?: DismissedSuggestion[]
  updatedAt: ISODate
}

/** One finished Daily Duel (T-63), kept for the player's battle history. Keyed
 *  by the UTC day, so a replay can never create a second entry. Account-level:
 *  rides the global `user_records` sync channel when signed in. */
export interface DuelRecord {
  /** UTC day, `YYYY-MM-DD`. Primary key. */
  day: string
  tier: 'easy' | 'standard' | 'hard'
  heroId: string
  foeId: string
  outcome: 'won' | 'lost'
  rounds: number
  heroHpLeft: number
  heroHpMax: number
  dealt: number
  taken: number
  /** The roll-by-roll grid (see lib/dailyDuel GridCell). */
  grid: string
  updatedAt: ISODate
}

// ---------------------------------------------------------------------------
// Templates (T-8). A reusable starting point for a new entity. GLOBAL (not tied
// to a campaign) so it's reusable everywhere, and synced through the per-user
// `user_records` channel (see globalSync). Built-in templates ship in code and
// are NOT stored here; only the user's own saved templates live in this table.
// ---------------------------------------------------------------------------

/** Which entity type a template seeds (T-8 sessions; T-30 npc/location). */
export type TemplateKind = 'session' | 'npc' | 'location'

export interface Template {
  id: Id
  kind: TemplateKind
  /** The name shown in the "New from template" menu and the manager. */
  label: string
  /**
   * The fields pre-filled into the new entity. Shape depends on `kind`; for a
   * session it's a Partial of the session's own fields (title/notes/dmNotes/tags).
   */
  data: Record<string, unknown>
  createdAt: ISODate
  updatedAt: ISODate
}

/**
 * A typed link between two entities, e.g. an NPC "resides in" a Location, or a
 * Location "allied with" another Location. Links are undirected in meaning but
 * stored directionally (from -> to); the UI shows them from both sides.
 */
export interface Link extends BaseRecord {
  campaignId: Id
  fromKind: EntityKind
  fromId: Id
  toKind: EntityKind
  toId: Id
  /** Human-readable relationship label, e.g. "ally of", "located in". */
  label: string
}

// ---------------------------------------------------------------------------
// Sync bookkeeping (Phase 3). These tables are LOCAL-ONLY — they never appear in
// the JSON backup and are not mirrored to the cloud. They track what still needs
// to be pushed (the outbox) and how far each campaign has been pulled.
// ---------------------------------------------------------------------------

/** The Dexie tables that participate in cloud sync (campaign + its children). */
export type SyncTable =
  | 'campaigns'
  | 'sessions'
  | 'locations'
  | 'npcs'
  | 'items'
  | 'notes'
  | 'playerNotes'
  | 'rollTables'
  | 'images'
  | 'links'
  | 'encounters'
  | 'scenes'
  | 'worldMaps'
  | 'plotThreads'
  | 'timelineEvents'
  | 'families'
  | 'raceGroups'

/**
 * One queued local mutation waiting to be pushed to the cloud. `put` mirrors the
 * current record; `del` sends a tombstone. Coalesced by (table+recordId) at push.
 */
export interface PendingChange {
  id?: number
  table: SyncTable
  recordId: Id
  campaignId: Id
  op: 'put' | 'del'
  at: ISODate
}

/**
 * A LOCAL-ONLY, per-device opt-out. Presence of a row means "keep this campaign
 * off cloud sync in this browser." Kept out of the synced `Campaign` record on
 * purpose, so the preference never propagates to the user's other devices.
 */
export interface SyncOptOutRow {
  campaignId: Id
}

// ---------------------------------------------------------------------------
// Global (account-level) sync bookkeeping. The mirror of the campaign outbox +
// cursor above, but for data that belongs to the USER and is reusable across
// campaigns (templates today). Also LOCAL-ONLY; backed by `user_records`.
// ---------------------------------------------------------------------------

/** The user's saved campaign Overview layout (T-88): one record per account, shared by
 *  every campaign. Its key is the fixed UUID OVERVIEW_LAYOUT_ID, because the cloud
 *  `user_records.id` column is a uuid. The card ids and widths are
 *  validated by lib/overviewCards.reconcile on every read, so this stores them loosely.
 *  Rides the global `user_records` channel, last write wins on `updatedAt`. */
export interface OverviewLayoutRecord {
  id: string
  /** Schema version of `cards`; a newer version than the app knows is ignored. */
  version: number
  /** Visible cards in display order, each with a width in 12-column units. */
  cards: { id: string; span: number }[]
  /** Card ids the user removed from the page. */
  hidden: string[]
  /** Every card id that existed when the layout was last saved. */
  knownIds: string[]
  updatedAt: ISODate
}

/** The user's pinned campaigns (T-230): one record per account, at most one DM campaign and
 *  one player campaign, shown at the top of the sidebar. Its key is the fixed UUID
 *  CAMPAIGN_PINS_ID. A pinned id may name a campaign that is archived, deleted or not on this
 *  device yet, so every read resolves it (lib/campaignPins.resolvePins). Rides the global
 *  `user_records` channel, last write wins on `updatedAt`. */
export interface CampaignPinsRecord {
  id: string
  dm: Id | null
  player: Id | null
  updatedAt: ISODate
}

/** Dexie tables synced through the per-user `user_records` channel. */
export type GlobalSyncTable = 'templates' | 'genTables' | 'duelHistory' | 'overviewLayout' | 'characters' | 'campaignPins' | 'myMaps'

/** One queued local mutation of global data waiting to be pushed. */
export interface PendingGlobalChange {
  id?: number
  table: GlobalSyncTable
  recordId: Id
  op: 'put' | 'del'
  at: ISODate
}

/** The signed-in user's global pull cursor + status. One row, keyed by ownerId. */
export interface GlobalSyncStateRow {
  ownerId: Id
  /** Server `updated_at` high-water mark; the next pull fetches rows after it. */
  pullCursor: string
  lastSyncedAt: ISODate | null
  lastError?: string | null
}

/** Per-campaign sync progress. Presence of a row = this campaign is synced. */
export interface SyncStateRow {
  campaignId: Id
  /** The cloud campaign owner (always the current user for their own campaigns). */
  ownerId: Id
  /** Server `updated_at` high-water mark; the next pull fetches rows after it. */
  pullCursor: string
  /** When the last successful sync completed (ISO), or null if never. */
  lastSyncedAt: ISODate | null
  /** Last sync error message, if the most recent attempt failed. */
  lastError?: string | null
}

/** One line in a saved encounter: a monster (from a data source or custom) and
 *  how many of them. HP/AC/DEX are snapshotted so running it later needs no
 *  re-fetch, even for non-bundled (Open5e / custom) monsters. */
export interface EncounterCombatant {
  id: Id
  /** Monster slug if it came from a data source; null for a custom entry. */
  slug: string | null
  name: string
  /** Challenge rating as a number (0.125 = 1/8). */
  cr: number
  hp: number | null
  ac: number | null
  dex: number | null
  count: number
}

/** A prepared combat encounter, built against a party's level for difficulty. */
export interface Encounter extends BaseRecord {
  campaignId: Id
  name: string
  /** Party size assumed for the difficulty rating. */
  players: number
  /** Party level assumed for the difficulty rating (1–20). */
  level: number
  combatants: EncounterCombatant[]
}

/** A battle-map grid, in map-image pixels. Tokens sit in grid cells, so
 *  re-calibrating the grid carries the tokens with it. */
export interface SceneGrid {
  /** Size of one square cell, in image pixels. */
  cellPx: number
  /** Where the grid's first cell line sits, in image pixels (0 ≤ offset < cellPx). */
  offsetX: number
  offsetY: number
  show: boolean
  color: string
  /** Grid line opacity, 0.1 to 1. Unset keeps the original look (0.55). */
  opacity?: number
  /** Ambient light over the map. Unset = bright. Shared with players, because
   *  `shared_scenes.grid` is a JSON column that carries the whole grid. */
  light?: SceneLight
  /** Dynamic lighting (T-249): lights and senses decide what is seen. Off by default, because
   *  Dungeondraft paints its light into the picture. An old client ignores it. */
  lighting?: boolean
  /** How dark the map is, 0 to 1. Unset = from `light` (bright 0, dim 0.5, dark 1). */
  darkness?: number
  /** "Reduce effects for everyone" (T-250). Never stored: the DM's device stamps it on the
   *  grid it sends to players, from `Campaign.reduceEffects`. */
  calm?: boolean
}

/** A torch or lantern a token carries. */
export interface TokenLight {
  brightFt: number
  dimFt: number
  color?: string
  /** A flame: drawn with a flicker (T-250). Drawing only. */
  flicker?: boolean
}

/** What a token can see with, in feet. A key left unset comes from its sheet; 0 means none.
 *  Unknown keys are kept, so a new sense needs no migration. */
export interface TokenVision {
  /** false = this token gives the party no sight. */
  sees?: boolean
  /** Normal sight. Unset = unlimited in light. */
  sightFt?: number
  darkvisionFt?: number
  blindsightFt?: number
  truesightFt?: number
  devilsSightFt?: number
  /** Reserved; not drawn yet. */
  tremorsenseFt?: number
}

/** Terrain and cover markers for a prop (T-103). The range ring reads `blocks` and `difficult` (T-133). */
export interface TokenTerrain {
  /** Difficult terrain: movement costs double. */
  difficult?: boolean
  /** Cover a creature gets behind this prop. */
  cover?: 'half' | 'three-quarters'
  /** The prop blocks movement. */
  blocks?: boolean
}

export type SceneLight = 'bright' | 'dim' | 'dark'

/** One token on a battle map. `col`/`row` are the top-left cell it occupies. */
export interface SceneToken {
  id: Id
  label: string
  color: string
  col: number
  row: number
  /** Footprint in cells (1 = Medium, 2 = Large, 3 = Huge, 4 = Gargantuan). */
  size: number
  /** Campaign NPC this token represents, if any. */
  npcId?: Id | null
  /** Portrait image (StoredImage id), usually the NPC's. */
  imageId?: Id | null
  /** An emoji shown inside the token (custom object tokens — 🐴 ⛵ 📦). Takes
   *  precedence over initials; an uploaded image still wins over the emoji. */
  icon?: string | null
  /** Default line icon (T-64): a game-icons.net slug from lib/tokenIconCatalog.
   *  Unset = pick by keyword from the label. A portrait or emoji still wins. */
  tokenIcon?: string | null
  /** Outline shape; defaults to a circle when unset. */
  shape?: TokenShape | null
  /** Never sent to players (not even as a placeholder). */
  hidden?: boolean
  /** The player (account id) allowed to move this token on the live map. */
  controlledBy?: string | null
  /** Combatant (in the DM's combat tracker) this token represents, if linked. */
  combatantId?: Id | null
  /** DM-marked ally: players see this token's real HP even though the DM runs
   *  it (e.g. an allied NPC). PCs and player-controlled tokens are allies too. */
  friendly?: boolean
  /** How the battle map inspector files this token (Characters, NPCs, Enemies,
   *  Props). Unset = inferred from the token's links (`resolveKind`). Scenes saved
   *  before T-103 can hold the older `hero`, `foe` and `object` values; they read as
   *  Character, Enemy and Prop. DM-only: the live scene payload is built field by
   *  field (`toLiveTokens`), so this never reaches players. */
  kind?: TokenKind | LegacyTokenKind
  /** Door tokens (T-217): the campaign battle map this door leads to. DM-only: never
   *  sent to players (`toLiveTokens` builds the live token field by field). */
  doorSceneId?: Id | null
  /** Manual walking speed in feet. Overrides the linked stat block's speed. */
  speedFt?: number | null
  /** Terrain and cover markers on a prop. The range ring walks around `blocks` and
   *  pays double on `difficult` (T-133); cover is a label only. */
  terrain?: TokenTerrain
  /** Footprint in cells for a prop that is not square; each falls back to `size`.
   *  The board draws it as a zone under the token, which stays on its top-left cell. */
  w?: number
  h?: number
  /** The monster group (`Scene.groups`) this token belongs to. DM-only prep data:
   *  like `kind`, it never reaches the live scene payload. */
  groupId?: Id | null
  /** A light this token carries (T-249). */
  light?: TokenLight | null
  /** The DM's override of this token's senses (T-249). Unset = from its sheet. */
  vision?: TokenVision | null
}

export type TokenKind = 'character' | 'npc' | 'enemy' | 'prop' | 'door'
/** Values written by T-95. Read as `character`, `enemy` and `prop`. */
export type LegacyTokenKind = 'hero' | 'foe' | 'object'

/** Combat info overlaid on a battle-map token. Privacy-filtered by whoever
 *  builds it: the DM board gets full hp/maxHp; players get hp/maxHp only for
 *  ally tokens and just `damageTaken` for enemies. */
export interface TokenCombat {
  active?: boolean
  conditions?: string[]
  hp?: number | null
  maxHp?: number | null
  damageTaken?: number
}

/** Fog of war: the DM reveals grid cells; players see only revealed ones and
 *  never the tokens standing entirely in fog. */
export interface SceneFog {
  enabled: boolean
  /** Revealed cells as "col,row" keys; every other cell is covered. */
  revealed: string[]
  /** Automatic fog (T-248): the DM's device adds what the party can see to `revealed`.
   *  An old client ignores it and sees an ordinary fog list. */
  auto?: boolean
  /** Automatic fog is on but adds nothing, so the DM can paint by hand. */
  paused?: boolean
}

/** Token outline: NPCs and creatures read as circles; objects (crates, boats,
 *  doors) can be squares. */
export type TokenShape = 'circle' | 'square'

/** A placed area/measurement template (spell area, breath cone, wall). Shared
 *  with players on the live map. Sizes are in feet; the origin is in fractional
 *  grid cells so it rides along when the grid is re-aligned (like tokens). */
/** `cube` (T-103): a square of `sizeFt` per side, aimed like a line. A stale client
 *  that does not know it draws a 5 ft wide line instead. */
export type TemplateShape = 'circle' | 'cone' | 'line' | 'cube'
export interface SceneTemplate {
  id: Id
  shape: TemplateShape
  /** Origin in fractional cells: circle center, cone apex, or line start. */
  col: number
  row: number
  /** Radius (circle) or length (cone/line), in feet. */
  sizeFt: number
  /** Aim direction in radians (cone/line); ignored for a circle. */
  dir?: number
  color: string
  /** Optional caption ("Fireball", "Breath"). */
  label?: string
  /** Line width in feet; 5 when unset. */
  widthFt?: number
}

/** A battle map (VTT scene): a map image, its grid, and the tokens on it. */
/** A mark the Game Master draws on a battle map (T-268). Points are in grid cells, measured
 *  like templates, from the grid's offset. */
export type DrawingShape = 'pen' | 'line' | 'arrow' | 'rect' | 'circle'
export interface SceneDrawing {
  id: Id
  shape: DrawingShape
  /** pen: the stroke. line and arrow: start and end. rect: two corners. circle: center and edge. */
  pts: [number, number][]
  color: string
  /** Line width in grid cells. */
  width: number
}

export interface Scene extends BaseRecord {
  campaignId: Id
  name: string
  /** Map image (StoredImage id), or null for a blank grid. */
  imageId: Id | null
  /** Board size in pixels (the map image's size, or a blank-grid default). */
  width: number
  height: number
  grid: SceneGrid
  tokens: SceneToken[]
  /** Fog of war state; absent/undefined = no fog (players see the whole map). */
  fog?: SceneFog
  /** Placed area templates; absent/undefined = none. */
  templates?: SceneTemplate[]
  /** Freehand lines and shapes the Game Master drew (T-268); absent = none. */
  drawings?: SceneDrawing[]
  /** Monster groups built while prepping (DM-only; never sent to players). */
  groups?: SceneGroup[]
  /** Set when the scene was copied from the battle map library. A plain local
   *  copy: the library can change or vanish without affecting this scene. */
  source?: SceneSource
  /** Wall pieces that stop sight, from a Dungeondraft import (T-246). In grid cells,
   *  so they survive a re-align or downscale. DM-only: never sent to players in step 1.
   *  An old client ignores the field. */
  walls?: SceneWall[]
  /** Doors set into walls. They open and close. DM-only, like `walls`. */
  wallDoors?: SceneWallDoor[]
  /** Light sources placed on the map. DM-only, like `walls`. */
  lights?: SceneLightSource[]
  /** Floors of one building (T-274): scenes that share a `floorGroupId` are floors of one
   *  battle map, shown with a floor switcher. All three fields are optional and local to the
   *  scene record, so old maps and an old client ignore them. Each floor keeps its own picture,
   *  walls, doors, lights and fog. */
  floorGroupId?: Id
  /** The floor's name, such as "Ground floor". */
  floorLabel?: string
  /** Position in the switcher, lowest first. */
  floorOrder?: number
}

/** One wall piece. Two end points in fractional grid cells, from the map's top-left corner. */
export interface SceneWall {
  id: Id
  a: [number, number]
  b: [number, number]
  /** 'wall' blocks sight. 'window' lets sight through but stops a body (later). */
  kind?: 'wall' | 'window'
}

/** A door set into a wall. Not a door token: it stops or allows sight on this map. */
export interface SceneWallDoor {
  id: Id
  a: [number, number]
  b: [number, number]
  open: boolean
  /** A locked door can't be opened by the DM's quick click. */
  locked?: boolean
  /** Hidden from players until found. */
  secret?: boolean
  /** The door's picture and swing, from an animated door in a Dungeondraft file (T-251). DM-only. */
  anim?: SceneDoorAnim
}

/**
 * The picture and swing of one animated door. The picture is a unit square mapped onto the map:
 * a point (u, v) in the picture, both 0 to 1, sits at origin + u * axisX + v * axisY, in grid cells
 * from the map's top-left corner. That way it survives a grid re-align. The picture is drawn in the
 * closed position; opening turns it about the hinge.
 */
export interface SceneDoorAnim {
  /** The picture as a small `data:` URL. */
  img: string
  origin: [number, number]
  axisX: [number, number]
  axisY: [number, number]
  /** Which end of the door holds the hinge: 'a' or 'b'. */
  hinge: 'a' | 'b'
  /** How far the door turns when open, in degrees. */
  swing: number
  /** 1 turns clockwise on screen, -1 anticlockwise. */
  dir: 1 | -1
  /** Two leaves, each hinged at its own end. */
  double?: boolean
  /** How long the swing takes, in milliseconds. Default 750. */
  ms?: number
}

/** A light on the map. Lights from Dungeondraft start off: it paints its light into the picture. */
export interface SceneLightSource {
  id: Id
  /** Position in fractional cells. */
  col: number
  row: number
  /** Full light, in feet. */
  brightFt: number
  /** Dim light, in feet, from the same center. */
  dimFt: number
  color?: string
  flicker?: boolean
  on?: boolean
  /** 'light' (default) or 'darkness' (magical darkness). */
  kind?: 'light' | 'darkness'
}

/**
 * Two or more monsters the DM runs as one. Grouping is prep only: it adds no one
 * to initiative. When the group is in initiative it is one turn slot, made of one
 * combatant per member that share `groupKey === id` (see lib/combat.ts).
 */
export interface SceneGroup {
  id: Id
  /** Shown under "Round N" on the group's turn ("Thugs"). */
  name: string
  /** The one initiative the group rolls; null until set or rolled. */
  init: number | null
  /** Starting HP for every member, or null when HP is not tracked. */
  hp: number | null
  /** Per-member starting HP, by token id, when the DM edits monsters one by one. */
  hpBy?: Record<Id, number> | null
}

/** Where a library-copied scene came from, plus its credit line. */
export interface SceneSource {
  libraryId: Id
  /** The template version that was copied. */
  version: number
  title: string
  /** Credit line to show for third-party art (empty when the owner made it). */
  credit: string
  creditUrl?: string | null
}

/** Discriminated union used by generic helpers and the export payload. */
/** A pin dropped on a world map, linked to a Location or NPC. */
export interface WorldPin {
  id: Id
  /** Position as a fraction of the image (0–1), so it survives zoom/resize. */
  x: number
  y: number
  label: string
  /** Pin color (hex), for grouping by kind/region. */
  color: string
  /** The entity this pin points to (click → open its sheet). Null = label only.
   *  A raceGroup pin marks where that people live. */
  ref: { kind: 'location' | 'npc' | 'raceGroup'; id: Id } | null
  /** The detail map this pin opens (T-94), or undefined for a plain pin. */
  detailMapId?: Id
}

/** A reference/prep map of the world or a region, with pins linked to entities.
 *  One per campaign (v1). Distinct from the live VTT Battle Map (Scene). */
export interface WorldMap extends BaseRecord {
  campaignId: Id
  name: string
  /** Map image (StoredImage id), or null until one is uploaded. */
  imageId: Id | null
  /** The image's pixel size (for aspect ratio); 0 until an image is set. */
  width: number
  height: number
  pins: WorldPin[]
  /** Live-shared read-only to players. */
  sharedWithPlayers?: boolean
  /** Set on a detail map (T-94): the map it belongs to. Absent on the campaign's
   *  root map. A detail map can exist with no pin pointing at it. */
  parentMapId?: Id | null
}

// --- Campaign timeline (T-5) -----------------------------------------------

export type ThreadStatus = 'open' | 'foreshadowed' | 'resolved'

/** A narrative arc (quest line, mystery, war) with a running status. Timeline
 *  events can belong to one, and it colors/filters them. */
export interface PlotThread extends BaseRecord {
  campaignId: Id
  name: string
  status: ThreadStatus
  color: string
  description: string
}

/** An entity a timeline event points at (click → open its sheet). */
export interface EventRef {
  kind: 'npc' | 'location' | 'session'
  id: Id
}

/** A dated in-world event on the campaign timeline. The date is free text (any
 *  homebrew calendar); `sortKey` is the number the DM sets to order the line. */
export interface TimelineEvent extends BaseRecord {
  campaignId: Id
  title: string
  /** Free-text in-world date, e.g. "15 Flamerule, 1492 DR". */
  dateLabel: string
  /** Chronological sort value the DM sets (ascending). */
  sortKey: number
  /** Optional in-world YEAR as a plain number (larger = later), used by the
   *  consistency check to catch events whose order disagrees with their dates. */
  year?: number | null
  /** Rich-text details (HTML). */
  body: string
  /** The plot thread this belongs to, or null. */
  threadId: Id | null
  /** Linked NPCs / locations / sessions. */
  refs: EventRef[]
}

// --- Families (T-38) -------------------------------------------------------

/** A family / house / clan that NPCs belong to. Members cluster and share a
 *  color on the thought map. */
export interface Family extends BaseRecord {
  campaignId: Id
  name: string
  color: string
}

// --- Race groups (T-38) ----------------------------------------------------

/** A named grouping of ancestries/species the DM uses in this campaign (e.g.
 *  "Elves" → High Elf, Wood Elf, Drow). Its races feed the NPC race picker, and
 *  the group can be pinned to the world map to mark where those peoples live. */
export interface RaceGroup extends BaseRecord {
  campaignId: Id
  name: string
  color: string
  /** The individual races/ancestries in this group. */
  races: string[]
  description: string
}

export interface DatabaseSnapshot {
  version: number
  exportedAt: ISODate
  campaigns: Campaign[]
  sessions: Session[]
  locations: Location[]
  npcs: NPC[]
  items: Item[]
  notes: Note[]
  playerNotes: PlayerNote[]
  rollTables: RollTable[]
  images: StoredImage[]
  links: Link[]
  /** My characters (T-263). Missing from older files, which leave them alone. */
  characters?: LibraryCharacter[]
  /** Daily Duel history and the Overview layout (T-313); older files lack them. */
  duelHistory?: DuelRecord[]
  overviewLayout?: OverviewLayoutRecord[]
  encounters?: Encounter[]
  scenes?: Scene[]
  worldMaps?: WorldMap[]
  plotThreads?: PlotThread[]
  timelineEvents?: TimelineEvent[]
  families?: Family[]
  raceGroups?: RaceGroup[]
  /** Global generator word lists (not campaign-scoped). */
  genTables?: GenTable[]
  /** Global reusable entity templates (not campaign-scoped). */
  templates?: Template[]
  /** Saved maps and their images, and pinned campaigns (T-240); older backups lack them. */
  myMaps?: MyMap[]
  myMapImages?: Pick<MyMapImage, 'id' | 'dataUrl' | 'thumbUrl'>[]
  campaignPins?: CampaignPinsRecord[]
}
