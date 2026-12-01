import test from 'node:test'
import assert from 'node:assert/strict'
import { createMinimapTrailCache, strokeMinimapTrail } from '../planets/Mars/MarsMinimapTrail.js'

function recordingCache() {
  return createMinimapTrailCache(() => ({
    vertices: [],
    moveTo(x, y) { assert.equal(this.vertices.length, 0); this.vertices.push([x, y]) },
    lineTo(x, y) { assert.ok(this.vertices.length > 0); this.vertices.push([x, y]) },
  }))
}

test('expanded trail retains every turn of a 301-point zigzag and its final endpoint', () => {
  const points = Array.from({ length: 301 }, (_, i) => ({ x: i * 6, z: (i % 2) * 6 }))
  const trail = recordingCache()(points, true, 1)
  assert.deepEqual(trail.path.vertices, points.map(({ x, z }) => [x, z]))
})

test('a short loop and backtracking survive inside a long history', () => {
  const points = Array.from({ length: 1000 }, (_, i) => ({ x: i * 8, z: 0 }))
  points.splice(501, 0, { x: 4000, z: 8 }, { x: 4008, z: 8 }, { x: 4008, z: 0 }, { x: 4000, z: 0 })
  const trail = recordingCache()(points, true, 1)
  assert.deepEqual(trail.path.vertices.slice(500, 505), [[4000, 0], [4000, 8], [4008, 8], [4008, 0], [4000, 0]])
  assert.deepEqual(trail.path.vertices.at(-1), [7992, 0])
})

test('collapsed trail shows the most recent 50 samples and refreshes when capped history rolls', () => {
  const get = recordingCache()
  const points = Array.from({ length: 2048 }, (_, i) => ({ x: i * 6, z: -i }))
  const full = get(points, true, 1), compact = get(points, false, 1)
  assert.equal(full.path.vertices.length, 2048)
  assert.equal(compact.first, points.at(-50))
  assert.equal(compact.path.vertices.length, 50)
  assert.deepEqual(compact.path.vertices.at(-1), [294, -49])
  points.shift()
  points.push({ x: 12288, z: 500 })
  const next = get(points, false, 1)
  assert.notEqual(next, compact)
  assert.equal(next.first, points.at(-50))
  assert.deepEqual(next.path.vertices.at(-1), [294, 2499])
})

test('pan reuses geometry at large world coordinates; zoom changes vertices but not stroke width or dash', () => {
  const get = recordingCache()
  const points = [{ x: 1e9, z: -1e9 }, { x: 1e9 + 6, z: -1e9 + 8 }]
  const a = get(points, true, 1), b = get(points, true, 2)
  assert.deepEqual(a.path.vertices, [[0, 0], [6, 8]])
  assert.deepEqual(b.path.vertices, [[0, 0], [12, 16]])
  const calls = []
  const ctx = { save() { calls.push('save') }, restore() { calls.push('restore') },
    translate(x, y) { calls.push([x, y]) }, setLineDash(dash) { calls.push(dash) },
    stroke(path) { assert.equal(path, b.path); calls.push(this.lineWidth) },
  }
  strokeMinimapTrail(ctx, b, 250, 250, 1e9, -1e9)
  assert.equal(get(points, true, 2), b)
  strokeMinimapTrail(ctx, b, 250, 250, 1e9 + 10, -1e9 - 5)
  assert.deepEqual(calls, ['save', [250, 250], [5, 5], 2, 'restore', 'save', [230, 260], [5, 5], 2, 'restore'])
})

test('empty, single-point, append, and reset do not reuse stale geometry', () => {
  const get = recordingCache(), points = [{ x: 0, z: 0 }]
  const one = get(points, true, 1)
  assert.deepEqual(one.path.vertices, [[0, 0]])
  points.push({ x: 6, z: 6 })
  const two = get(points, true, 1)
  assert.deepEqual(two.path.vertices, [[0, 0], [6, 6]])
  assert.equal(get([], true, 1), null)
  assert.notEqual(get(points, true, 1), two)
  strokeMinimapTrail(null, null, 0, 0, 0, 0)
})
