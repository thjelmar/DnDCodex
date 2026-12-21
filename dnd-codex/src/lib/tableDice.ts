// The table's shared rolls for the current live session (T-266). Held in memory
// only: nothing is written to the database or to this device. No React and no
// Supabase here; useTableDice.ts connects it to the broadcast channel.
//
// To send a roll from anywhere (T-267), call shareRoll(result, label). It does
// nothing when no live session is connected.

import type { RollResult } from './dice'
import { parseRollMsg, type RollMsg } from './diceMsg'
import { allowSend } from './pings'

export const MAX_TABLE_ROLLS = 30
const SEND_BURST = 20
const RECV_BURST = 30
const WINDOW_MS = 10_000

export interface TableRoll extends RollMsg {
  mine: boolean
  /** 'private' was never sent; 'unsent' could not be sent. */
  state: 'shared' | 'private' | 'unsent'
  at: number
}

export interface TableHost {
  /** One live session: the rolls and the private switch reset when this changes. */
  key: string
  userId: string
  name: string
  isDm: boolean
  /** Returns false when the message was dropped. */
  send: (m: RollMsg) => boolean
}

export interface TableState {
  connected: boolean
  isDm: boolean
  /** The DM's private-roll switch. On by default; it only ever applies to the DM. */
  privateRolls: boolean
  rolls: TableRoll[]
}

let host: TableHost | null = null
let sessionKey: string | null = null
let state: TableState = { connected: false, isDm: false, privateRolls: true, rolls: [] }
const listeners = new Set<() => void>()
const sendLog: number[] = []
const recvLog = new Map<string, number[]>()

function set(patch: Partial<TableState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

export const getTable = () => state
export function subscribeTable(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Start sharing rolls. Returns the function that stops it. */
export function connectTable(next: TableHost): () => void {
  const fresh = next.key !== sessionKey
  if (fresh) {
    sessionKey = next.key
    sendLog.length = 0
    recvLog.clear()
  }
  host = next
  set({ connected: true, isDm: next.isDm, ...(fresh ? { rolls: [], privateRolls: true } : {}) })
  return () => {
    if (host !== next) return
    host = null
    set({ connected: false })
  }
}

export function setPrivateRolls(on: boolean): void {
  set({ privateRolls: on })
}

function add(roll: TableRoll) {
  set({ rolls: [roll, ...state.rolls].slice(0, MAX_TABLE_ROLLS) })
}

/** Share one of your own rolls with everyone in the live session. */
export function shareRoll(result: RollResult, label = ''): void {
  if (!host) return
  const msg = parseRollMsg({
    t: 'r',
    id: crypto.randomUUID(),
    k: host.userId,
    n: host.name,
    d: host.isDm,
    x: result.expression,
    l: label,
    total: result.total,
    g: result.terms.filter((t) => t.rolls.length).map((t) => ({ l: t.label, r: t.rolls, i: t.keptIndex })),
  })
  if (!msg) return
  const now = Date.now()
  // A private roll stops here: it is never handed to the channel.
  if (host.isDm && state.privateRolls) {
    add({ ...msg, mine: true, state: 'private', at: now })
    return
  }
  // Listed before sending, so an echo of it is recognized as already there.
  add({ ...msg, mine: true, state: 'shared', at: now })
  const sent = allowSend(sendLog, now, 0, SEND_BURST, WINDOW_MS) && host.send(msg)
  if (!sent) set({ rolls: state.rolls.map((r) => (r.id === msg.id ? { ...r, state: 'unsent' as const } : r)) })
}

/** A roll that arrived from someone else. */
export function receiveRoll(msg: RollMsg, now = Date.now()): void {
  if (!host || state.rolls.some((r) => r.id === msg.id)) return
  const log = recvLog.get(msg.k) ?? []
  if (!allowSend(log, now, 0, RECV_BURST, WINDOW_MS)) return
  recvLog.set(msg.k, log)
  add({ ...msg, mine: false, state: 'shared', at: now })
}
