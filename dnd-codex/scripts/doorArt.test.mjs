import { test } from 'node:test'
import assert from 'node:assert/strict'
import { doorLeaves, leafAngle, pictureMatrix, pictureEnds, easeInOut, swingAt } from '../src/lib/doorArt.ts'

// Door 1 of the owner's Tavern Interior map: a single door at the bottom, hinge at the right end.
const single = {
  a: [8.5, 10], b: [7.5, 10],
  anim: { img: 'x', origin: [8.5, 10.1875], axisX: [-1, 0], axisY: [0, -0.375], hinge: 'a', swing: 90, dir: 1 },
}
// Door 2: a double door on the left edge.
const double = {
  a: [0, 1.422], b: [0, 0.493],
  anim: { img: 'x', origin: [0.125, 0.493], axisX: [0, 0.929], axisY: [-0.25, 0], hinge: 'a', swing: 90, dir: -1, double: true },
}
const near = (p, q) => assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.01, `${p} vs ${q}`)

test('the picture ends sit on the wall line', () => {
  const [p0, p1] = pictureEnds(single.anim)
  near(p0, [8.5, 10])
  near(p1, [7.5, 10])
})

test('a single door turns about the hinge end it names', () => {
  const [leaf, ...rest] = doorLeaves(single)
  assert.equal(rest.length, 0)
  near(leaf.pivot, [8.5, 10])
  assert.deepEqual(leaf.clip, [0, 1])
  // The other hinge end:
  const [other] = doorLeaves({ ...single, anim: { ...single.anim, hinge: 'b' } })
  near(other.pivot, [7.5, 10])
})

test('a double door has two leaves, hinged at opposite ends, turning opposite ways', () => {
  const [l1, l2] = doorLeaves(double)
  near(l1.pivot, [0, 0.493])
  near(l2.pivot, [0, 1.422])
  assert.deepEqual(l1.clip, [0, 0.5])
  assert.deepEqual(l2.clip, [0.5, 1])
  assert.equal(leafAngle(l1, double.anim, 1), -90)
  assert.equal(leafAngle(l2, double.anim, 1), 90)
})

test('the angle follows the swing, the direction and the progress', () => {
  const [leaf] = doorLeaves(single)
  assert.equal(leafAngle(leaf, single.anim, 0), 0)
  assert.equal(leafAngle(leaf, single.anim, 0.5), 45)
  assert.equal(leafAngle(leaf, single.anim, 1), 90)
  assert.equal(leafAngle(leaf, { ...single.anim, dir: -1, swing: 120 }, 1), -120)
})

test('opening turns the free end of a single door into the room', () => {
  // Turn the free end (7.5, 10) about the hinge (8.5, 10) by 90 degrees clockwise on screen (y down).
  const [leaf] = doorLeaves(single)
  const deg = leafAngle(leaf, single.anim, 1) * Math.PI / 180
  const dx = -1
  const dy = 0
  const x = leaf.pivot[0] + dx * Math.cos(deg) - dy * Math.sin(deg)
  const y = leaf.pivot[1] + dx * Math.sin(deg) + dy * Math.cos(deg)
  near([x, y], [8.5, 9])
})

test('the picture matrix maps the unit square to pixels and follows the grid offset', () => {
  assert.deepEqual(pictureMatrix(single.anim, 100, 0, 0), [-100, 0, 0, -37.5, 850, 1018.75])
  assert.deepEqual(pictureMatrix(single.anim, 50, 10, 20), [-50, 0, 0, -18.75, 435, 529.375])
})

test('easing starts and ends at rest and is symmetric', () => {
  assert.equal(easeInOut(0), 0)
  assert.equal(easeInOut(1), 1)
  assert.equal(easeInOut(0.5), 0.5)
  assert.ok(easeInOut(0.1) < 0.1)
  assert.equal(easeInOut(-3), 0)
  assert.equal(easeInOut(9), 1)
})

test('a swing runs from one openness to the other and then reports done', () => {
  const s = { from: 0, to: 1, t0: 1000, ms: 750 }
  assert.deepEqual(swingAt(s, 1000), { progress: 0, done: false })
  assert.equal(swingAt(s, 1375).progress, 0.5)
  assert.deepEqual(swingAt(s, 1750), { progress: 1, done: true })
  assert.deepEqual(swingAt(s, 5000), { progress: 1, done: true })
  // Closing from fully open.
  assert.equal(swingAt({ from: 1, to: 0, t0: 0, ms: 100 }, 50).progress, 0.5)
  // A swing with no time finishes at once.
  assert.deepEqual(swingAt({ from: 0, to: 1, t0: 0, ms: 0 }, 0), { progress: 1, done: true })
})
