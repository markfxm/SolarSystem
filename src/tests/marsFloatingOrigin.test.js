import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createMarsSurface } from '../planets/Mars/MarsSurface.js'
import { createPlayerCollision } from '../planets/Mars/PlayerCollision.js'

// Exercise the real surface, geometry, streaming, mission and collision code.
// Only browser audio, texture IO and GPU environment-map generation are stubbed.
function surfaceFixture(t, spawnX, spawnZ, element = new EventTarget()) {
  const previous = Object.fromEntries(['document', 'window', 'localStorage'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  const context = new Proxy({}, {
    get: (_, key) => key === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {},
    set: () => true,
  })
  const doc = Object.assign(new EventTarget(), {
    createElement: () => ({ getContext: () => context }), hasFocus: () => true,
    hidden: false,
  })
  globalThis.document = doc
  globalThis.window = Object.assign(new EventTarget(), { innerWidth: 1000, innerHeight: 800 })
  const saved = new Map()
  globalThis.localStorage = { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value), removeItem: key => saved.delete(key) }
  const parameter = () => ({ value: 0, setValueAtTime() {}, setTargetAtTime() {}, exponentialRampToValueAtTime() {} })
  const audioNode = () => ({ connect() {}, disconnect() {}, start() {}, stop() {}, gain: parameter(), frequency: parameter(), detune: parameter(), playbackRate: parameter() })
  t.mock.method(THREE.AudioContext, 'getContext', () => ({
    sampleRate: 10, currentTime: 0, destination: {},
    listener: { setPosition() {}, setOrientation() {} },
    createGain: audioNode, createBiquadFilter: audioNode, createOscillator: audioNode, createBufferSource: audioNode,
    createBuffer: () => ({ getChannelData: () => new Float32Array(20) }), resume: () => Promise.resolve(),
  }))
  t.mock.method(THREE.PMREMGenerator.prototype, 'fromScene', () => ({ texture: new THREE.Texture(), dispose() {} }))
  t.mock.method(THREE.TextureLoader.prototype, 'load', () => new THREE.Texture())
  const renderer = { domElement: element, compile() {}, capabilities: { getMaxAnisotropy: () => 1 } }
  let surface
  t.after(() => {
    surface?.dispose()
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    }
  })
  surface = createMarsSurface(renderer, { spawnX, spawnZ })
  return surface
}

test('visible cursor turns on the canvas and edge turning stops over the HUD or on pause', t => {
  const canvas = new EventTarget()
  canvas.getBoundingClientRect = () => ({ left: 0, width: 1000 })
  const surface = surfaceFixture(t, 0, 0, canvas)
  const move = x => canvas.dispatchEvent(Object.assign(new Event('mousemove'), {
    clientX: x, movementX: 12, movementY: 0,
  }))
  surface.resumeExploration()
  move(500)
  const center = surface.getPlayerYaw()
  assert.ok(center < 0)
  surface.update(0.02)
  assert.equal(surface.getPlayerYaw(), center)
  move(999)
  const edge = surface.getPlayerYaw()
  surface.update(0.02)
  assert.ok(surface.getPlayerYaw() < edge)
  canvas.dispatchEvent(new Event('mouseleave'))
  const outside = surface.getPlayerYaw()
  surface.update(0.02)
  assert.equal(surface.getPlayerYaw(), outside)
  surface.pause()
  move(999)
  assert.equal(surface.getPlayerYaw(), outside)
})

test('survival uses relative motion without edge drift and restores free look on switching modes', t => {
  const canvas = new EventTarget()
  const surface = surfaceFixture(t, 0, 0, canvas)
  const change = () => document.dispatchEvent(new Event('pointerlockchange'))
  canvas.requestPointerLock = () => { document.pointerLockElement = canvas; change() }
  document.exitPointerLock = () => { document.pointerLockElement = null; change() }
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 800 })
  const move = () => canvas.dispatchEvent(Object.assign(new Event('mousemove'), {
    clientX: 999, clientY: 799, movementX: 10, movementY: 5,
  }))
  surface.resumeExploration('survival')
  assert.equal(document.pointerLockElement, canvas)
  move()
  surface.update(0.1)
  near(surface.getPlayerYaw(), -0.02)
  near(surface.camera.rotation.x, -0.01)
  surface.onKeyDown({ key: 'Escape' })
  assert.equal(document.pointerLockElement, null)
  move()
  near(surface.getPlayerYaw(), -0.02)
  surface.resumeExploration()
  assert.equal(document.pointerLockElement, canvas)
  surface.pause()
  surface.resumeExploration('exploration')
  assert.equal(document.pointerLockElement, null)
  move()
  surface.update(0.1)
  assert.ok(surface.getPlayerYaw() < -0.04)
})

test('walking past the solar array in survival leads to a warned attack', t => {
  const surface = surfaceFixture(t, 0, 0)
  surface.resumeExploration('survival')
  function walk(key, metres) {
    surface.onKeyDown({ key })
    for (let i = 0; i < metres * 8; i++) surface.update(1 / 64)
    surface.onKeyUp({ key })
  }
  walk('w', 12)
  walk('d', 14)
  walk('w', 18)
  walk('a', 4)
  const notices = new Set()
  for (let i = 0; i < 240; i++) {
    surface.update(1 / 60)
    notices.add(surface.getCrawlerNotice())
  }
  assert.ok(notices.has('crawler_wake'))
  assert.ok(notices.has('crawler_dodge'))
  assert.ok(notices.has('crawler_hit'))
})

test('only survival creates a crawler, retained on resume and rebuilt on teleport', t => {
  const surface = surfaceFixture(t, 9000000, -9000000)
  const findCrawler = () => surface.scene.getObjectByName('Basalt Crawler')
  surface.resumeExploration()
  assert.equal(findCrawler(), undefined)
  surface.pause()
  surface.resumeExploration('survival')
  const crawler = findCrawler()
  assert.ok(crawler)
  surface.camera.position.copy(crawler.position).add(new THREE.Vector3(0, 1.7, 4))
  surface.update(0.2)
  assert.equal(surface.getCrawlerNotice(), 'crawler_wake')
  surface.pause()
  surface.update(5)
  surface.resumeExploration()
  assert.equal(findCrawler(), crawler)
  surface.enterUi()
  for (let i = 0; i < 10; i++) surface.update(0.2)
  assert.equal(surface.getCrawlerNotice(), 'crawler_wake')
  surface.resumeExploration()
  const before = crawler.position.clone().add(originOf(surface))
  surface.camera.position.x += 2500
  surface.update(0)
  assert.deepEqual(crawler.position.clone().add(originOf(surface)), before)
  surface.teleport(-9000000, 9000000)
  assert.equal(crawler.parent, null)
  assert.ok(findCrawler())
  assert.equal(surface.getCrawlerNotice(), '')
  surface.pause()
  surface.resumeExploration('exploration')
  assert.equal(findCrawler(), undefined)
})

const chunks = surface => surface.scene.children.filter(object => object.userData.cx !== undefined)

for (const coordinate of [-9000000, 9000000]) {
  test(`vehicle integration at ${coordinate}: E edge, global player, pause, teleport and exit`, t => {
    const surface = surfaceFixture(t, coordinate, coordinate)
    const rover = surface.scene.getObjectByName('Nomad six-wheel rover')
    const origin = surface.getPlayerPosition().clone().sub(surface.camera.position)
    const local = rover.getWorldPosition(new THREE.Vector3())
    surface.camera.position.copy(local).add(new THREE.Vector3(-4, 1.7, 0))
    surface.resumeExploration()
    surface.onKeyDown({ key: 'e', repeat: false })
    assert.equal(surface.getVehicleState().mode, 'IN_VEHICLE')
    surface.onKeyDown({ key: 'e', repeat: true })
    assert.equal(surface.getVehicleState().mode, 'IN_VEHICLE')
    const expected = local.clone().add(origin)
    assert.ok(surface.getPlayerPosition().distanceTo(expected) < 1e-7)
    const mission = surface.getMissionState()
    surface.update(0.05)
    assert.equal(surface.getMissionState(), mission)
    surface.pause()
    const parked = rover.position.clone()
    surface.update(1)
    assert.deepEqual(rover.position, parked)
    surface.resumeExploration()
    surface.onKeyDown({ key: 'e', repeat: false })
    assert.equal(surface.getVehicleState().mode, 'ON_FOOT')
    surface.teleport(-coordinate, -coordinate)
    assert.equal(surface.getVehicleState().mode, 'ON_FOOT')
    assert.ok(Math.abs(surface.getPlayerPosition().x + coordinate) < 100)
  })
}
const settle = surface => { for (let i = 0; i < 30; i++) surface.update(0) }
const originOf = surface => surface.getPlayerPosition().clone().sub(surface.camera.position)
const setGlobalPlayer = (surface, position) => {
  const origin = originOf(surface)
  surface.camera.position.copy(position).sub(origin)
}
const near = (actual, expected, tolerance = 1e-7) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`)
const horizontalDistance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

test('small gravel intersects the rendered hillside across a chunk boundary', t => {
  const surface = surfaceFixture(t, 9000198, -9000160)
  settle(surface)
  surface.scene.updateMatrixWorld(true)
  const gravel = surface.scene.getObjectByName('Gravel')
  const terrain = chunks(surface)
  const matrix = new THREE.Matrix4()
  const ray = new THREE.Raycaster()
  ray.ray.direction.set(0, -1, 0)
  const sampledChunks = new Set()
  for (let i = 0; i < gravel.count; i += 83) {
    gravel.getMatrixAt(i, matrix)
    matrix.premultiply(gravel.matrixWorld)
    ray.ray.origin.setFromMatrixPosition(matrix)
    ray.ray.origin.y += 1
    const [hit] = ray.intersectObjects(terrain, false)
    sampledChunks.add(hit.object)
    const local = hit.point.applyMatrix4(matrix.invert())
    assert.ok(local.length() < 0.5, 'terrain passes through the pebble interior')
  }
  assert.ok(sampledChunks.size > 1)
})

for (const sign of [-1, 1]) {
  test(`surface at ${sign * 9000000}m keeps local GPU data, global anchors and centimeter movement`, t => {
    const x = sign * 9000000 + 123.25, z = -sign * 9000000 - 79.5
    const surface = surfaceFixture(t, x, z)
    settle(surface)
    const player = surface.getPlayerPosition().clone()
    near(player.x, x - 2)
    near(player.z, z - 17)
    near(surface.getLanderPosition().x, x - 12)
    near(surface.getSignalPosition().x, x + 26)
    near(surface.getSignalPosition().z, z - 112)
    assert.ok(Math.abs(surface.camera.position.x) < 400)
    assert.ok(Math.abs(surface.camera.position.z) < 400)
    const cameraX = Math.fround(surface.camera.position.x)
    surface.camera.position.x += 0.01
    near(Math.fround(surface.camera.position.x) - cameraX, 0.01, 0.00002)
    near(surface.getPlayerPosition().x - player.x, 0.01)
    surface.update(0)
    assert.deepEqual(surface.getExplorationPath()[0], { x: Math.round(player.x), z: Math.round(player.z) })
    surface.scene.updateMatrixWorld(true)
    surface.scene.traverse(object => {
      const positions = object.geometry?.attributes.position
      if (positions) for (let i = 0; i < positions.count; i++) {
        assert.ok(Math.abs(positions.getX(i)) < 10000 && Math.abs(positions.getZ(i)) < 10000)
      }
      if (object.isInstancedMesh) for (let i = 0; i < object.count; i++) {
        assert.ok(Math.abs(object.instanceMatrix.array[i * 16 + 12]) < 2000)
        assert.ok(Math.abs(object.instanceMatrix.array[i * 16 + 14]) < 2000)
      }
    })
    assert.equal(chunks(surface).length, 25)
    for (const chunk of chunks(surface)) {
      near(chunk.position.x + originOf(surface).x, chunk.userData.cx * 400)
      near(chunk.position.z + originOf(surface).z, chunk.userData.cz * 400)
    }
  })
}

test('rebasing preserves chunk objects and buffers, global path, task distance and mission identity', t => {
  const surface = surfaceFixture(t, 9000000, -9000000)
  surface.camera.position.x = 1999
  settle(surface)
  const beforeChunks = chunks(surface)
  const buffers = beforeChunks.map(chunk => ({ chunk, position: chunk.geometry.attributes.position.array.slice(), rocks: chunk.children[0].instanceMatrix.array.slice() }))
  const state = surface.getMissionState(), target = state.activeTarget
  const targetPosition = target.position.clone()
  const path = surface.getExplorationPath(), oldPath = structuredClone(path)
  const origin = originOf(surface)
  surface.camera.position.x += 2
  const globalBefore = surface.getPlayerPosition().clone()
  const distanceBefore = horizontalDistance(globalBefore, target.position)
  surface.update(0)
  assert.ok(Math.abs(surface.camera.position.x) < 400)
  assert.equal(originOf(surface).x - origin.x, 2000)
  near(surface.getPlayerPosition().x, globalBefore.x)
  near(surface.getPlayerPosition().z, globalBefore.z)
  near(horizontalDistance(surface.getPlayerPosition(), target.position), distanceBefore)
  assert.equal(surface.getMissionState(), state)
  assert.equal(state.activeTarget, target)
  assert.deepEqual(target.position, targetPosition)
  assert.equal(surface.getExplorationPath(), path)
  assert.deepEqual(path, oldPath)
  assert.deepEqual(chunks(surface), beforeChunks)
  for (const { chunk, position, rocks } of buffers) {
    assert.deepEqual(chunk.geometry.attributes.position.array, position)
    assert.deepEqual(chunk.children[0].instanceMatrix.array, rocks)
    near(chunk.position.x + originOf(surface).x, chunk.userData.cx * 400)
  }
  // Record a real movement after the frame shift; the map still gets global meters.
  surface.camera.position.x += 6
  surface.update(0)
  assert.deepEqual(path.at(-1), { x: Math.round(globalBefore.x + 6), z: Math.round(globalBefore.z) })
})

test('opposite distant POI teleports rebuild only the landing session and retain local collision alignment', t => {
  const surface = surfaceFixture(t, 9000000, -9000000)
  for (const sign of [-1, 1]) {
    const x = sign * 9000000 + 123.25, z = sign * 9000000 + 79.5
    surface.teleport(x, z)
    settle(surface)
    near(surface.getPlayerPosition().x, x - 2)
    near(surface.getPlayerPosition().z, z - 17)
    assert.equal(surface.getMissionState().completedCount, 0)
    assert.ok(surface.getExplorationPath().every(p => Math.abs(p.x - x) < 400))
    const target = surface.getMissionState().activeTarget.position
    const probe = surface.scene.getObjectByName('Signal 01 / crashed survey probe')
    const renderedTarget = probe.getWorldPosition(new THREE.Vector3()).add(originOf(surface))
    near(renderedTarget.x, target.x)
    near(renderedTarget.z, target.z)
    // Walk west into the upload terminal's collider in the actual surface loop.
    surface.resumeExploration()
    surface.onKeyDown({ key: 'a' })
    for (let i = 0; i < 120; i++) surface.update(1 / 60)
    surface.onKeyUp({ key: 'a' })
    const player = surface.getPlayerPosition(), base = surface.getLanderPosition()
    near(player.x - base.x, 0.80001, 0.002)
    near(player.z, base.z)
  }
})

test('returning across an origin shift regenerates identical chunks and completes the existing global mission', t => {
  const surface = surfaceFixture(t, -9000000, 9000000)
  settle(surface)
  const originalChunks = new Map(chunks(surface).map(chunk => [
    `${chunk.userData.cx},${chunk.userData.cz}`,
    { terrain: chunk.geometry.attributes.position.array.slice(), rocks: chunk.children[0].instanceMatrix.array.slice() },
  ]))
  const state = surface.getMissionState(), firstTarget = state.activeTarget
  // Move west far enough to rebase and unload the original chunks.
  surface.camera.position.x = -2401
  settle(surface)
  assert.ok(Math.abs(surface.camera.position.x) < 400)
  assert.equal(state, surface.getMissionState())
  assert.equal(state.activeTarget, firstTarget)
  assert.ok(chunks(surface).every(chunk => !originalChunks.has(`${chunk.userData.cx},${chunk.userData.cz}`)))
  // Re-enter the original global site, which also crosses the rebase threshold.
  setGlobalPlayer(surface, firstTarget.position.clone().add(new THREE.Vector3(6, 1.7, 0)))
  settle(surface)
  assert.equal(state.stage, 'ready')
  near(horizontalDistance(surface.getPlayerPosition(), firstTarget.position), 6)
  assert.equal(chunks(surface).length, originalChunks.size)
  for (const chunk of chunks(surface)) {
    const saved = originalChunks.get(`${chunk.userData.cx},${chunk.userData.cz}`)
    assert.ok(saved)
    assert.deepEqual(chunk.geometry.attributes.position.array, saved.terrain)
    assert.deepEqual(chunk.children[0].instanceMatrix.array, saved.rocks)
  }
  surface.resumeExploration()
  surface.interact()
  surface.update(3)
  assert.equal(state.stage, 'return')
  const base = surface.getLanderPosition().clone()
  setGlobalPlayer(surface, base.clone().add(new THREE.Vector3(2, 1.7, 1)))
  surface.update(0)
  assert.equal(state.stage, 'upload')
  const expectedMarker = base.clone().sub(originOf(surface))
  expectedMarker.y += 2.2
  surface.camera.updateMatrixWorld()
  expectedMarker.project(surface.camera)
  const marker = surface.getBaseMarker()
  near(marker.x, (expectedMarker.x + 1) * 50)
  near(marker.y, (1 - expectedMarker.y) * 50)
  surface.interact()
  assert.equal(state.completedCount, 1)
  assert.equal(state.scanTarget.id, 'signal02')
  // Unlock registers its collider after the scene root has already been shifted.
  surface.update(0)
  const beacon = surface.scene.getObjectByName('Signal 02 / survey beacon')
  assert.equal(beacon.visible, true)
  const beaconGlobal = beacon.getWorldPosition(new THREE.Vector3()).add(originOf(surface))
  near(beaconGlobal.x, state.scanTarget.position.x)
  near(beaconGlobal.z, state.scanTarget.position.z)
  setGlobalPlayer(surface, state.scanTarget.position.clone().add(new THREE.Vector3(3, 1.7, 0)))
  surface.onKeyDown({ key: 'a' })
  for (let i = 0; i < 30; i++) surface.update(1 / 60)
  surface.onKeyUp({ key: 'a' })
  near(surface.getPlayerPosition().x - state.scanTarget.position.x, 1.10001, 0.002)
})

test('collision rebasing preserves sliding and owner removal across repeated positive and negative shifts', () => {
  const collision = createPlayerCollision()
  const remove = collision.addBox({ x: 2, y: 0, z: -10 }, { x: 2.05, y: 3, z: 10 })
  let originX = 0, originZ = 0
  for (const [dx, dz] of [[2000, -2400], [-4000, 4800], [2000, -2400]]) {
    collision.shiftOrigin(dx, dz)
    originX += dx; originZ += dz
    const player = { x: -originX, y: 1.7, z: -originZ }
    collision.move(player, { x: 5, z: 1 }, () => 0)
    near(player.x + originX, 1.59999, 0.00003)
    near(player.z + originZ, 1)
  }
  collision.shiftOrigin(2400, 0)
  remove(); remove()
  const player = { x: -2400, z: 0 }
  collision.move(player, { x: 5, z: 0 }, () => 0)
  near(player.x, -2395)
  collision.clear()
  collision.shiftOrigin(-2400, 0)
  collision.move(player, { x: 5, z: 0 }, () => 0)
  near(player.x, -2390)
})

test('scanner and PR-7 share an occluded reticle, with six uniform hits to shatter the crawler', t => {
  const canvas = new EventTarget()
  const surface = surfaceFixture(t, 0, 0, canvas)
  surface.resumeExploration('survival')
  const state = surface.getCombatState()
  const crawler = surface.scene.getObjectByName('Basalt Crawler')
  const camera = surface.camera
  camera.position.copy(crawler.position).add(new THREE.Vector3(0, 1.7, 10))
  settle(surface)
  const aim = (x, y) => camera.lookAt(crawler.position.x + x, crawler.position.y + y, crawler.position.z)
  const fire = () => canvas.dispatchEvent(Object.assign(new Event('mousedown'), { button: 0 }))
  const blocker = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 1), new THREE.MeshBasicMaterial())
  blocker.position.copy(camera.position)
  blocker.position.z -= 4
  surface.scene.add(blocker)
  aim(0, 0.3)
  surface.interact()
  assert.equal(state.notice, 'no_life')
  blocker.removeFromParent()
  blocker.geometry.dispose()
  blocker.material.dispose()
  surface.interact()
  surface.update(0)
  assert.deepEqual([state.scan, state.scanHealth, state.scanDistance], ['dormant', 120, 10])
  surface.onKeyDown({ key: '2' })
  surface.update(0.4)
  for (let shot = 1; shot <= 6; shot++) {
    aim(shot % 2 ? 0 : 0.5, shot === 1 ? 0.25 : 0.43)
    fire()
    fire()
    assert.equal(state.ammo, 20 - shot)
    assert.ok(state.hitMarker > 0)
    assert.equal(state.kills, shot < 6 ? 0 : 1)
    surface.update(0.25)
  }
  assert.equal(crawler.parent, null)
  assert.ok(surface.scene.getObjectByName('Basalt fragments'))
  for (let i = 0; i < 20; i++) surface.update(0.1)
  assert.equal(surface.scene.getObjectByName('Basalt fragments'), undefined)
})

test('PR-7 aim, pause, reload, terminal recharge and exploration cleanup', t => {
  const canvas = new EventTarget()
  const surface = surfaceFixture(t, 0, 0, canvas)
  const click = button => canvas.dispatchEvent(Object.assign(new Event('mousedown'), { button }))
  surface.resumeExploration('survival')
  const state = surface.getCombatState()
  surface.onKeyDown({ key: '2' })
  surface.update(0.35)
  click(2)
  surface.update(0.2)
  assert.ok(surface.camera.zoom > 1)
  click(0)
  surface.onKeyDown({ key: 'r' })
  assert.equal(state.aiming, false)
  surface.update(1.7)
  click(0)
  surface.pause()
  surface.update(2)
  click(0)
  assert.deepEqual([state.ammo, state.reserve], [19, 60])
  surface.resumeExploration()
  surface.update(0.1)
  assert.deepEqual([state.ammo, state.reserve], [20, 59])
  setGlobalPlayer(surface, surface.getLanderPosition())
  settle(surface)
  assert.ok(state.canSupply)
  surface.interact()
  assert.deepEqual([state.ammo, state.reserve], [20, 60])
  surface.pause()
  surface.resumeExploration('exploration')
  assert.equal(surface.getCombatState(), undefined)
  assert.equal(surface.scene.getObjectByName('AURORA PR-7'), undefined)
  assert.equal(surface.camera.zoom, 1)
})

test('claws drain armor first, death locks controls and respawn retains expedition progress', t => {
  const canvas = new EventTarget()
  const surface = surfaceFixture(t, 0, 0, canvas)
  surface.resumeExploration('survival')
  const state = surface.getCombatState()
  const mission = surface.getMissionState()
  const spawn = surface.camera.position.clone()
  const crawler = surface.scene.getObjectByName('Basalt Crawler')
  setGlobalPlayer(surface, mission.activeTarget.position.clone().add(new THREE.Vector3(6, 1.7, 0)))
  settle(surface)
  surface.interact()
  surface.update(3)
  setGlobalPlayer(surface, surface.getLanderPosition().clone().add(new THREE.Vector3(2, 1.7, 1)))
  surface.update(0)
  surface.interact()
  assert.equal(mission.completedCount, 1)
  surface.onKeyDown({ key: '2' })
  surface.update(0.4)
  canvas.dispatchEvent(Object.assign(new Event('mousedown'), { button: 0 }))
  assert.equal(state.ammo, 19)
  // Return to the same point after each knockback to stay inside the patrol radius.
  const target = crawler.position.clone().add(new THREE.Vector3(0, 1.7, 2.5))
  for (let strike = 1; strike <= 10; strike++) {
    surface.camera.position.copy(target)
    const total = state.health + state.armor
    for (let i = 0; i < 50 && total === state.health + state.armor; i++) surface.update(0.1)
    assert.equal(state.armor, Math.max(0, 50 - strike * 15))
    assert.equal(state.health, Math.min(100, 150 - strike * 15))
    assert.equal(state.dead, strike === 10)
  }
  const time = state.seconds
  surface.resumeExploration()
  surface.update(2)
  assert.equal(state.seconds, time)
  surface.respawn()
  const fresh = surface.getCombatState()
  assert.deepEqual([fresh.health, fresh.armor, fresh.dead, fresh.ammo, fresh.reserve], [100, 50, false, 20, 60])
  assert.equal(surface.getMissionState(), mission)
  assert.equal(mission.completedCount, 1)
  assert.equal(mission.scanTarget.id, 'signal02')
  assert.equal(surface.camera.position.distanceTo(spawn), 0)
  assert.notEqual(surface.scene.getObjectByName('Basalt Crawler'), crawler)
})
