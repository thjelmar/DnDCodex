import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  addWall, addRun, moveEndpoint, splitWall, deleteWall, joinNearby, findGaps, joinGap,
  snapPoint, nearestOnPieces, addDoor, setPieceType, pieceType, deletePiece, movePieceEnd,
  emptyHistory, pushHistory, undoHistory, redoHistory, setDoorLocked,
} from '../src/lib/wallEdit.ts'

const W = (id, a, b, extra = {}) => ({ id, a, b, ...extra })
let n = 0
const gen = (p) => `${p}x${++n}`

test('addWall adds a piece and ignores a zero-length one', () => {
  const r = addWall([], [1, 1], [4, 1], gen)
  assert.equal(r.length, 1)
  assert.deepEqual(r[0].a, [1, 1])
  assert.deepEqual(r[0].b, [4, 1])
  assert.equal(addWall(r, [2, 2], [2, 2], gen).length, 1)
})

test('addRun makes one piece between each pair of points', () => {
  const r = addRun([], [[0, 0], [3, 0], [3, 2]], gen)
  assert.equal(r.length, 2)
  assert.deepEqual(r[1].a, [3, 0])
  assert.deepEqual(r[1].b, [3, 2])
  assert.equal(addRun([], [[0, 0]], gen).length, 0)
})

test('moveEndpoint moves every piece sharing that point', () => {
  const walls = [W('a', [0, 0], [3, 0]), W('b', [3, 0], [3, 3]), W('c', [5, 5], [6, 5])]
  const r = moveEndpoint(walls, [3, 0], [4, 1])
  assert.deepEqual(r[0].b, [4, 1])
  assert.deepEqual(r[1].a, [4, 1])
  assert.deepEqual(r[2], walls[2])
  assert.deepEqual(r[0].a, [0, 0])
})

test('moveEndpoint drops a piece that collapses to a point', () => {
  const walls = [W('a', [0, 0], [3, 0])]
  assert.equal(moveEndpoint(walls, [3, 0], [0, 0]).length, 0)
})

test('movePieceEnd moves one end of one piece, and the pieces joined at that end', () => {
  const walls = [W('a', [0, 0], [3, 0]), W('b', [3, 0], [3, 3])]
  const r = movePieceEnd(walls, 'a', 'b', [2, 2], true)
  assert.deepEqual(r[0].b, [2, 2])
  assert.deepEqual(r[1].a, [2, 2])
  const alone = movePieceEnd(walls, 'a', 'b', [2, 2], false)
  assert.deepEqual(alone[0].b, [2, 2])
  assert.deepEqual(alone[1].a, [3, 0])
})

test('splitWall cuts a piece in two and keeps its kind', () => {
  const walls = [W('a', [0, 0], [4, 0], { kind: 'window' })]
  const r = splitWall(walls, 'a', [1, 0.3], gen)
  assert.equal(r.length, 2)
  assert.deepEqual(r[0].b, [1, 0])
  assert.deepEqual(r[1].a, [1, 0])
  assert.deepEqual(r[1].b, [4, 0])
  assert.equal(r[1].kind, 'window')
  assert.notEqual(r[0].id, r[1].id)
})

test('splitWall does nothing near an end', () => {
  const walls = [W('a', [0, 0], [4, 0])]
  assert.equal(splitWall(walls, 'a', [0.02, 0], gen).length, 1)
  assert.equal(splitWall(walls, 'zzz', [1, 0], gen).length, 1)
})

test('deleteWall removes one piece', () => {
  const walls = [W('a', [0, 0], [1, 0]), W('b', [1, 0], [2, 0])]
  assert.deepEqual(deleteWall(walls, 'a').map((w) => w.id), ['b'])
})

test('findGaps finds ends that almost touch but are not joined', () => {
  const walls = [W('a', [0, 0], [3, 0]), W('b', [3.1, 0], [3.1, 3]), W('c', [8, 8], [9, 8]), W('d', [9, 8], [9, 9])]
  const gaps = findGaps(walls, 0.25)
  assert.equal(gaps.length, 1)
  assert.deepEqual(gaps[0].at, [3.05, 0])
  assert.deepEqual(gaps[0].points.sort(), [[3, 0], [3.1, 0]].sort())
})

test('findGaps ignores ends that already meet, and ends too far apart', () => {
  const walls = [W('a', [0, 0], [3, 0]), W('b', [3, 0], [3, 3]), W('c', [3.6, 0], [5, 0])]
  assert.equal(findGaps(walls, 0.25).length, 0)
})

test('findGaps ignores the two ends of one tiny piece', () => {
  assert.equal(findGaps([W('a', [0, 0], [0.1, 0])], 0.25).length, 0)
})

test('joinGap moves both ends to the middle', () => {
  const walls = [W('a', [0, 0], [3, 0]), W('b', [3.1, 0], [3.1, 3])]
  const [g] = findGaps(walls, 0.25)
  const r = joinGap(walls, g)
  assert.deepEqual(r[0].b, [3.05, 0])
  assert.deepEqual(r[1].a, [3.05, 0])
  assert.equal(findGaps(r, 0.25).length, 0)
})

test('joinNearby closes every gap and reports how many', () => {
  const walls = [W('a', [0, 0], [3, 0]), W('b', [3.1, 0], [3.1, 3]), W('c', [3.1, 3.2], [0, 3])]
  const r = joinNearby(walls, 0.25)
  assert.equal(r.count, 2)
  assert.equal(findGaps(r.walls, 0.25).length, 0)
})

test('snapPoint snaps to grid corners and edge midpoints', () => {
  assert.deepEqual(snapPoint([2.1, 3.9], []), [2, 4])
  assert.deepEqual(snapPoint([2.45, 3.02], []), [2.5, 3])
  assert.deepEqual(snapPoint([2.4, 3.3], []), [2.5, 3])
})

test('snapPoint prefers an existing wall end close by', () => {
  const walls = [W('a', [2.2, 3.1], [6, 3.1])]
  assert.deepEqual(snapPoint([2.3, 3.2], walls), [2.2, 3.1])
})

test('snapPoint in free mode only rounds', () => {
  assert.deepEqual(snapPoint([2.1234, 3.9876], [], { free: true }), [2.123, 3.988])
})

test('nearestOnPieces finds the closest spot along a wall within range', () => {
  const walls = [W('a', [0, 0], [4, 0])]
  const hit = nearestOnPieces([2.2, 0.2], walls, [], 0.4)
  assert.deepEqual(hit.point, [2.2, 0])
  assert.equal(hit.id, 'a')
  assert.equal(nearestOnPieces([2.2, 1.5], walls, [], 0.4), null)
})

test('addDoor adds a closed door', () => {
  const r = addDoor([], [1, 1], [2, 1], gen)
  assert.equal(r.length, 1)
  assert.equal(r[0].open, false)
  assert.equal(addDoor(r, [1, 1], [1, 1], gen).length, 1)
})

test('pieceType names wall, window, door, secret door', () => {
  const s = {
    walls: [W('w1', [0, 0], [1, 0]), W('w2', [1, 0], [2, 0], { kind: 'window' })],
    wallDoors: [{ id: 'd1', a: [3, 0], b: [4, 0], open: false }, { id: 'd2', a: [5, 0], b: [6, 0], open: false, secret: true }],
    lights: [],
  }
  assert.deepEqual(['w1', 'w2', 'd1', 'd2'].map((id) => pieceType(s, id)), ['wall', 'window', 'door', 'secret'])
  assert.equal(pieceType(s, 'nope'), null)
})

test('setPieceType turns a wall into a door and back, keeping its ends', () => {
  const s = { walls: [W('w1', [0, 0], [2, 0])], wallDoors: [], lights: [] }
  const d = setPieceType(s, 'w1', 'door', gen)
  assert.equal(d.walls.length, 0)
  assert.equal(d.wallDoors.length, 1)
  assert.deepEqual(d.wallDoors[0].a, [0, 0])
  assert.equal(d.wallDoors[0].open, false)
  assert.equal(d.wallDoors[0].secret, undefined)
  const sec = setPieceType(d, d.wallDoors[0].id, 'secret', gen)
  assert.equal(sec.wallDoors[0].secret, true)
  const back = setPieceType(sec, sec.wallDoors[0].id, 'window', gen)
  assert.equal(back.wallDoors.length, 0)
  assert.equal(back.walls[0].kind, 'window')
  const plain = setPieceType(back, back.walls[0].id, 'wall', gen)
  assert.equal(plain.walls[0].kind, undefined)
})

test('setPieceType on the same type changes nothing', () => {
  const s = { walls: [W('w1', [0, 0], [2, 0])], wallDoors: [], lights: [] }
  assert.deepEqual(setPieceType(s, 'w1', 'wall', gen), s)
})

test('deletePiece removes a wall or a door by id', () => {
  const s = { walls: [W('w1', [0, 0], [2, 0])], wallDoors: [{ id: 'd1', a: [3, 0], b: [4, 0], open: false }], lights: [] }
  assert.equal(deletePiece(s, 'w1').walls.length, 0)
  assert.equal(deletePiece(s, 'd1').wallDoors.length, 0)
})

test('history: undo and redo walk back and forth, a new edit clears redo', () => {
  let h = emptyHistory()
  h = pushHistory(h, 'A')
  h = pushHistory(h, 'B')
  const u = undoHistory(h, 'C')
  assert.equal(u.value, 'B')
  const u2 = undoHistory(u.history, 'B')
  assert.equal(u2.value, 'A')
  assert.equal(undoHistory(u2.history, 'A'), null)
  const r = redoHistory(u2.history, 'A')
  assert.equal(r.value, 'B')
  const cleared = pushHistory(r.history, 'Z')
  assert.equal(redoHistory(cleared, 'Q'), null)
})

test('history keeps at most 100 steps', () => {
  let h = emptyHistory()
  for (let i = 0; i < 150; i++) h = pushHistory(h, i)
  assert.equal(h.past.length, 100)
  assert.equal(h.past[0], 50)
})

// ---- Animated doors (T-251): editing an end point drops the picture; nothing else does ----

const ANIM = { img: 'data:image/png;base64,AAAA', origin: [2, 1], axisX: [1, 0], axisY: [0, -0.4], hinge: 'a', swing: 90, dir: 1 }
const AD = () => ({ id: 'd1', a: [2, 1], b: [3, 1], open: false, anim: { ...ANIM } })

test('moving an end of an animated door drops its picture, other doors keep theirs', () => {
  const doors = [AD(), { ...AD(), id: 'd2', a: [6, 1], b: [7, 1] }]
  const moved = movePieceEnd(doors, 'd1', 'b', [3.5, 1], true)
  assert.equal(moved.find((d) => d.id === 'd1').anim, undefined)
  assert.deepEqual(moved.find((d) => d.id === 'd1').b, [3.5, 1])
  assert.ok(moved.find((d) => d.id === 'd2').anim)
})

test('moving a wall end that an animated door shares drops that door\'s picture', () => {
  const doors = [AD()]
  const out = moveEndpoint(doors, [3, 1], [3, 2])
  assert.equal(out[0].anim, undefined)
})

test('moving a point that touches no animated door leaves its picture alone', () => {
  const out = moveEndpoint([AD()], [9, 9], [9, 8])
  assert.deepEqual(out[0].anim, ANIM)
})

test('switching an animated door between door and secret door keeps the picture; turning it into a wall drops it', () => {
  const data = { walls: [], wallDoors: [AD()], lights: [] }
  const secret = setPieceType(data, 'd1', 'secret', gen)
  assert.deepEqual(secret.wallDoors[0].anim, ANIM)
  const back = setPieceType(secret, 'd1', 'door', gen)
  assert.deepEqual(back.wallDoors[0].anim, ANIM)
  const wall = setPieceType(data, 'd1', 'wall', gen)
  assert.equal(wall.wallDoors.length, 0)
  assert.equal(wall.walls[0].anim, undefined)
  assert.equal('anim' in wall.walls[0], false)
})

test('locking an animated door keeps its picture', () => {
  const data = setDoorLocked({ walls: [], wallDoors: [AD()], lights: [] }, 'd1', true)
  assert.deepEqual(data.wallDoors[0].anim, ANIM)
})
