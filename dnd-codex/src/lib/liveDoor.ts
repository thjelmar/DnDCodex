import type { Id } from '../db/types'
import type { DoorOrigin } from './doorToken'

/**
 * Pushing a door move to players (T-219). The DM's editor for the map they just opened
 * gets one of these from the Battle Maps page. If the map they came from was the one on
 * show, the new map takes its place on the players' screens, with the move recorded.
 */
export interface DoorArrival {
  /** New for every move, so one move is pushed once. */
  id: string
  /** 'floor' is a switch between floors of one building (T-274): players follow, with no zoom. */
  kind: 'enter' | 'leave' | 'floor'
  /** The map the DM came from. */
  fromSceneId: Id
  /** The map now open. */
  toSceneId: Id
  /** The door's cell (the zoom origin), or null. */
  origin: DoorOrigin | null
}

/** Push only when the map the DM left is the one players are on, and this editor is the
 *  map the DM opened. A map that was not on show stays private after a door move. */
export function shouldFollowDoor(arrival: DoorArrival | null | undefined, liveSceneId: Id | null | undefined, editorSceneId: Id): boolean {
  return !!arrival && !!liveSceneId && arrival.toSceneId === editorSceneId && arrival.fromSceneId === liveSceneId
}

/** What the live row records for a door move. */
export function transitionFor(arrival: DoorArrival, at: Date = new Date()): LiveTransition | null {
  if (arrival.kind === 'floor') return null
  return { kind: arrival.kind, col: arrival.origin?.col ?? null, row: arrival.origin?.row ?? null, at: at.toISOString() }
}

/** The DM opened a door's map ('enter') or left it ('leave'). `col`/`row` is the door's
 *  cell, where the zoom starts; null means the middle of the map. Never the door's link. */
export interface LiveTransition {
  kind: 'enter' | 'leave'
  col: number | null
  row: number | null
  /** ISO time of the move. */
  at: string
}

/** The shared_scenes columns for a transition (migration 0056); all null for none. */
export function transitionToColumns(t: LiveTransition | null) {
  return { transition: t?.kind ?? null, transition_col: t?.col ?? null, transition_row: t?.row ?? null, transition_at: t?.at ?? null }
}

/** Reads a transition back from a shared_scenes row. A row from before the migration has no columns: none. */
export function transitionFromRow(r: Record<string, unknown>): LiveTransition | null {
  if (r.transition !== 'enter' && r.transition !== 'leave') return null
  return {
    kind: r.transition,
    col: r.transition_col == null ? null : Number(r.transition_col),
    row: r.transition_row == null ? null : Number(r.transition_row),
    at: (r.transition_at as string) ?? '',
  }
}
