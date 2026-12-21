import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultFloorLabel, floorName, floorsOf, planAddFloor, planMoveFloor, planRemoveFloor } from '../src/lib/floors.ts'
import { shouldFollowDoor, transitionFor } from '../src/lib/liveDoor.ts'

const grid = { cellPx: 70, offsetX: 0, offsetY: 0, show: true, color: '#000' }
const S = (id, over = {}) => ({ id, campaignId: 'c', name: id, imageId: null, width: 700, height: 700, grid, tokens: [], createdAt: id, updatedAt: id, ...over })
const tk = (id, col, row, over = {}) => ({ id, label: id, color: '#fff', col, row, size: 1, ...over })
const gen = () => 'g1'

test('a map with no group is its own only floor, so there is no switcher', () => {
  const a = S('a')
  assert.deepEqual(floorsOf(a, [a, S('b')]).map((s) => s.id), ['a'])
})

test('floors of one group come back in floor order, and other groups are left out', () => {
  const all = [S('a', { floorGroupId: 'g', floorOrder: 1 }), S('b', { floorGroupId: 'g', floorOrder: 0 }), S('c', { floorGroupId: 'h', floorOrder: 0 }), S('d')]
  assert.deepEqual(floorsOf(all[0], all).map((s) => s.id), ['b', 'a'])
})

test('adding a floor to a plain map starts a group and names the first floor', () => {
  const a = S('a')
  const p = planAddFloor(a, [a], '', gen)
  assert.deepEqual(p.currentPatch, { floorGroupId: 'g1', floorLabel: 'Ground floor', floorOrder: 0 })
  assert.deepEqual(p.newFloor, { floorGroupId: 'g1', floorLabel: 'Floor 2', floorOrder: 1 })
})

test('adding to an existing group goes last and keeps the open map untouched', () => {
  const a = S('a', { floorGroupId: 'g', floorLabel: 'Cellar', floorOrder: 0 })
  const b = S('b', { floorGroupId: 'g', floorLabel: 'Ground', floorOrder: 1 })
  const p = planAddFloor(a, [a, b], '  Attic ', gen)
  assert.equal(p.currentPatch, null)
  assert.deepEqual(p.newFloor, { floorGroupId: 'g', floorLabel: 'Attic', floorOrder: 2 })
})

test('floor names fall back to Ground floor, Floor 2, ...', () => {
  const floors = [S('a', { floorGroupId: 'g', floorOrder: 0 }), S('b', { floorGroupId: 'g', floorOrder: 1, floorLabel: 'Attic' })]
  assert.equal(floorName(floors[0], floors), defaultFloorLabel(0))
  assert.equal(floorName(floors[1], floors), 'Attic')
})

test('moving a floor swaps it with its neighbour, and the ends cannot move off', () => {
  const f = [S('a'), S('b'), S('c')]
  assert.deepEqual(planMoveFloor(f, 'c', -1), [{ id: 'a', floorOrder: 0 }, { id: 'c', floorOrder: 1 }, { id: 'b', floorOrder: 2 }])
  assert.equal(planMoveFloor(f, 'a', -1), null)
  assert.equal(planMoveFloor(f, 'c', 1), null)
})

test('removing a floor leaves the rest renumbered; the last pair dissolves', () => {
  const f = [S('a'), S('b'), S('c')]
  const three = planRemoveFloor(f, 'b')
  assert.deepEqual(three.find((p) => p.id === 'b').patch, { floorGroupId: undefined, floorLabel: undefined, floorOrder: undefined })
  assert.deepEqual(three.filter((p) => p.id !== 'b').map((p) => p.patch), [{ floorOrder: 0 }, { floorOrder: 1 }])
  const two = planRemoveFloor([S('a'), S('b')], 'a')
  assert.equal(two.length, 2)
  assert.ok(two.every((p) => p.patch.floorGroupId === undefined && 'floorGroupId' in p.patch))
})

test('players follow a floor switch only from the floor on show, with no zoom', () => {
  const arrival = { id: 'x', kind: 'floor', fromSceneId: 'down', toSceneId: 'up', origin: null }
  assert.equal(transitionFor(arrival), null)
  assert.equal(shouldFollowDoor(arrival, 'down', 'up'), true)
  assert.equal(shouldFollowDoor(arrival, 'elsewhere', 'up'), false) // the old floor was not on show: stays private
  assert.equal(shouldFollowDoor(arrival, null, 'up'), false)
  assert.equal(transitionFor({ ...arrival, kind: 'enter' }).kind, 'enter')
})
