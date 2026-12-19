import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createTestSurface } from './fixtures/surfaceGame.js'
import { createSurveyMissions } from '../game/core/Mission.js'
import { landingPosition, surfaceCoordinates } from '../game/core/coordinates.js'
import { createExplorationPath } from '../game/core/ExplorationPath.js'
import { getGameWorld } from '../game/worlds/index.js'

// A flat test site with one signal and a stationary target. No Mars assets or factories.
const testWorld = {
  id: 'test-site', radius: 1000000, latitude: -10, longitude: 32, gravity: 1.5,
  chunkSize: 200, spawnOffset: { x: 6, z: 2 }, supplyRange: 4,
  createTerrain() {
    const rockMaterial = new THREE.MeshStandardMaterial()
    return {
      getHeight: () => 12, getMeshHeight: () => 12, rockMaterial,
      update() {}, shiftOrigin() {}, teleport() {}, dispose() { rockMaterial.dispose() },
    }
  },
  createExpedition(scene, camera, height, x, z, collision, origin) {
    const rover = new THREE.Group(), scanner = new THREE.Group()
    const baseTarget = new THREE.Vector3(x, height(x, z), z)
    const position = baseTarget.clone().add(new THREE.Vector3(6, 0, 2))
    rover.position.copy(baseTarget).sub(origin).setX(-40)
    scene.add(camera, rover)
    camera.add(scanner)
    return {
      rover, scanner, baseTarget, signals: [{ id: 'ice', position }],
      update() {}, shiftOrigin() {}, dispose() { rover.removeFromParent(); scanner.removeFromParent() },
    }
  },
  createMissions(signals, base) {
    return createSurveyMissions([
      { id: 'test-survey', number: 'A', signalId: 'ice', radius: 2, label: 'test.ice', prompt: 'game.scan_target' },
    ], signals, base, 0.5, this.supplyRange)
  },
  createEnemy({ scene, x, z, ground, rockMaterial }) {
    const root = new THREE.Mesh(new THREE.BoxGeometry(), rockMaterial)
    root.position.set(x + 6, ground(x, z) + 1.7, z - 4)
    scene.add(root)
    return {
      root, health: 40, state: 'idle', update() {}, shiftOrigin() {},
      takeDamage(amount) { this.health -= amount },
      dispose() { root.removeFromParent(); root.geometry.dispose() },
    }
  },
}

test('an unregistered world can play a survey and scan a different enemy without enabling a landing button', t => {
  assert.equal(getGameWorld(testWorld.id), undefined)
  const canvas = new EventTarget()
  const game = createTestSurface(t, testWorld, 10000, -8000, canvas)
  game.resumeExploration()
  game.update(0)
  assert.deepEqual(game.getPlayerPosition().toArray(), [10006, 13.7, -7998])
  assert.equal(game.getMissionState().stage, 'ready')
  game.interact()
  game.update(0.5)
  assert.equal(game.getMissionState().stage, 'return')
  game.pause()
  game.resumeExploration('survival')
  game.interact()
  game.update(0)
  const state = game.getCombatState()
  assert.deepEqual([state.scan, state.scanHealth, state.scanMaxHealth], ['idle', 40, 40])
  game.onKeyDown({ key: '2' })
  game.update(0.4)
  canvas.dispatchEvent(Object.assign(new Event('mousedown'), { button: 0 }))
  game.onKeyDown({ key: '1' })
  game.update(0.4)
  assert.equal(state.scanHealth, 20)
  game.camera.position.set(3.5, 13.7, 0)
  game.update(0)
  game.interact()
  assert.equal(game.getMissionState().stage, 'complete')
  assert.equal(state.canSupply, true)
})

test('landing and HUD coordinates use the chosen radius and reference point', () => {
  for (const world of [getGameWorld('mars'), testWorld]) {
    const point = { lat: world.latitude + 1, lon: world.longitude - 2 }
    const { spawnX, spawnZ } = landingPosition(world, point)
    assert.equal(spawnX, -2 * (Math.PI * world.radius / 180))
    const { lat, lon } = surfaceCoordinates(world, { x: spawnX, z: spawnZ })
    assert.ok(Math.abs(lat - point.lat) < 1e-9 && Math.abs(lon - point.lon) < 1e-9)
  }
})

test('each world saves and clears its own trail, preserving existing Mars data', () => {
  const saved = new Map([['mars_exploration_path', '[{"x":9,"z":2}]']])
  const storage = { getItem: k => saved.get(k), setItem: (k, v) => saved.set(k, v), removeItem: k => saved.delete(k) }
  const path = createExplorationPath(storage, testWorld.id)
  assert.deepEqual(path.points, [])
  path.record({ x: 10, z: 10 })
  path.dispose()
  const reloaded = createExplorationPath(storage, testWorld.id)
  assert.deepEqual(reloaded.points, [{ x: 10, z: 10 }])
  reloaded.clear({ x: 0, z: 0 })
  assert.deepEqual(createExplorationPath(storage, 'mars').points, [{ x: 9, z: 2 }])
})
