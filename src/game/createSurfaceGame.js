import * as THREE from 'three'
import { createCombat } from './combat/Combat.js'
import { createVehicle } from './vehicles/Vehicle.js'
import { createControls } from './core/Controls.js'
import { createExplorationPath } from './core/ExplorationPath.js'
import { createPlayerCollision } from './core/PlayerCollision.js'
import { createMission } from './core/Mission.js'

// The session owns input and gameplay. A world supplies its terrain and landing site.
export function createSurfaceGame(renderer, world, options = {}) {
  const collision = createPlayerCollision()
  const scene = new THREE.Scene()
  const explorationPath = createExplorationPath(localStorage, world.id)
  const clearPath = () => explorationPath.clear(getPlayerPosition())

  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 5000)
  // Optimization: Enable Layer 1 so decorative/interactive elements (POIs, etc.) remain visible
  // if they are moved to Layer 1 for raycast pruning.
  camera.layers.enable(1)

  // Start location: use provided coordinates or randomize
  let spawnX = options.spawnX !== undefined ? options.spawnX : (Math.random() - 0.5) * 5000;
  let spawnZ = options.spawnZ !== undefined ? options.spawnZ : (Math.random() - 0.5) * 5000;

  const { chunkSize } = world
  const origin = new THREE.Vector3(Math.round(spawnX / chunkSize) * chunkSize, 0, Math.round(spawnZ / chunkSize) * chunkSize)
  const playerPosition = new THREE.Vector3()
  let vehicle = null
  const getPlayerPosition = () => playerPosition.copy(vehicle?.state.mode === 'IN_VEHICLE' ? vehicle.getPosition() : camera.position).add(origin)
  camera.position.set(spawnX - origin.x, 5, spawnZ - origin.z)

  // Audio
  const listener = new THREE.AudioListener()
  camera.add(listener)

  // Procedural Wind (Brownian Noise)
  const ctx = THREE.AudioContext.getContext()
  const bufferSize = 2 * ctx.sampleRate
  const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate)
  const output = noiseBuffer.getChannelData(0)
  let lastOut = 0.0
  for (let i = 0; i < bufferSize; i++) {
    const white = Math.random() * 2 - 1
    output[i] = (lastOut + (0.02 * white)) / 1.02
    lastOut = output[i]
    output[i] *= 1.5 // Adjust volume
  }
  const wind = new THREE.Audio(listener)
  wind.setBuffer(noiseBuffer)
  wind.setLoop(true)
  wind.setVolume(0.1)

  // Muffle the wind to simulate thin atmosphere
  const windFilter = ctx.createBiquadFilter()
  windFilter.type = 'lowpass'
  windFilter.frequency.setValueAtTime(400, ctx.currentTime)
  wind.setFilter(windFilter)

  // Short synthesized effects share the same pause and disposal lifecycle.
  const effects = new Set()
  const envelopes = {
    step: ['sine', 120, 40, 0.1, 0.1, 200],
    pulse: ['sawtooth', 1100, 70, 0.17, 0.16, 2200],
    impact: ['triangle', 210, 34, 0.26, 0.38, 700],
    fracture: ['sawtooth', 320, 23, 0.44, 0.22, 660],
    heartbeat: ['sine', 92, 48, 0.24, 0.20, 170],
    scan: ['sine', 560, 960, 0.17, 0.06, 1250],
    eject: ['square', 430, 120, 0.13, 0.05, 850],
    insert: ['triangle', 150, 690, 0.12, 0.12, 1250],
  }
  function sound(name) {
    const [wave, from, to, duration, volume, cutoff] = envelopes[name]
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    const filter = ctx.createBiquadFilter()

    osc.type = wave
    osc.frequency.setValueAtTime(from, ctx.currentTime)
    osc.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + duration)
    gain.gain.setValueAtTime(volume, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration)
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(cutoff, ctx.currentTime)

    osc.connect(gain)
    gain.connect(filter)
    filter.connect(ctx.destination)
    const release = () => { osc.disconnect(); gain.disconnect(); filter.disconnect(); effects.delete(stop) }
    const stop = () => { osc.stop(); release() }
    effects.add(stop)
    osc.onended = release

    osc.start()
    osc.stop(ctx.currentTime + duration)
  }

  const terrain = world.createTerrain({ renderer, scene, camera, origin, collision, chunkSize, spawnX, spawnZ })
  const { getHeight: getH, getMeshHeight, rockMaterial } = terrain
  const getLocalMeshHeight = (x, z) => getMeshHeight(x + origin.x, z + origin.z)
  const getLocalH = (x, z) => getH(x + origin.x, z + origin.z)

  // Performance Optimization: Cache ground height for the player to avoid redundant Perlin calls
  // when stationary or moving sub-millimeter distances.
  const _groundCache = { x: Infinity, z: Infinity, h: 0 };
  const getCachedH = (x, z) => {
    // Only recalculate if camera moved more than 0.01m (threshold)
    if (Math.abs(x - _groundCache.x) > 0.01 || Math.abs(z - _groundCache.z) > 0.01) {
      _groundCache.x = x;
      _groundCache.z = z;
      _groundCache.h = getLocalH(x, z);
    }
    return _groundCache.h;
  }

  let expedition = world.createExpedition(scene, camera, getH, spawnX, spawnZ, collision, origin)
  vehicle = createVehicle(expedition.rover, camera, collision, getLocalH, expedition.scanner)
  let combat = null
  function startSurvival() {
    combat?.dispose()
    combat = createCombat({
      scene, camera, scanner: expedition.scanner, rockMaterial, sound,
      gravity: world.gravity, supplyRange: world.supplyRange,
      base: expedition.baseTarget.clone().sub(origin),
      ground: getLocalMeshHeight,
      createEnemy: onDamage => world.createEnemy({
        scene, rockMaterial, collision, ground: getLocalMeshHeight, onDamage,
        x: spawnX - origin.x, z: spawnZ - origin.z,
      }),
    })
  }
  const landerPos = expedition.baseTarget.clone()
  function placeAtBase() {
    camera.position.copy(landerPos).sub(origin)
    camera.position.x += world.spawnOffset.x
    camera.position.z += world.spawnOffset.z
    camera.position.y = getLocalH(camera.position.x, camera.position.z) + 1.7
  }
  placeAtBase()
  let mission = createMission(world.createMissions(expedition.signals, landerPos))
  let scanTone = null
  function stopScanTone() {
    if (!scanTone) return
    scanTone.oscillator.stop()
    scanTone.oscillator.disconnect()
    scanTone.gain.disconnect()
    scanTone = null
  }
  function interact() {
    if (controls.mode !== 'explore') return
    if (vehicle.interact()) {
      clearKeys()
      yaw = vehicle.state.mode === 'ON_FOOT' ? expedition.rover.rotation.y + Math.PI : yaw
      pitch = 0
      return
    }
    if (mission.interact(getPlayerPosition())) {
      if (mission.state.stage === 'scanning') combat?.equip('scanner')
      ctx.resume().catch(() => {})
    } else if (mission.state.stage !== 'scanning') {
      combat?.interact()
    }
  }
  function updateScanTone(active) {
    if (!active) { stopScanTone(); return }
    if (!scanTone) {
      const oscillator = ctx.createOscillator(), gain = ctx.createGain()
      gain.gain.value = 0.025
      oscillator.connect(gain); gain.connect(listener.getInput())
      oscillator.start()
      scanTone = { oscillator, gain }
    }
    scanTone.oscillator.frequency.setTargetAtTime(320 + mission.state.progress * 700, ctx.currentTime, 0.08)
  }
  let elapsed = 0

  // Only translate the local frame. Global chunk keys, terrain samples and mission
  // anchors are unchanged, so rebasing never reloads terrain or restarts a mission.
  function rebaseOrigin() {
    if (Math.max(Math.abs(camera.position.x), Math.abs(camera.position.z)) <= 2000) return
    const dx = Math.round(camera.position.x / chunkSize) * chunkSize
    const dz = Math.round(camera.position.z / chunkSize) * chunkSize
    origin.x += dx; origin.z += dz
    camera.position.x -= dx; camera.position.z -= dz
    expedition.shiftOrigin(dx, dz)
    terrain.shiftOrigin(dx, dz)
    combat?.shiftOrigin(dx, dz)
    collision.shiftOrigin(dx, dz)
    _groundCache.x = Infinity
  }

  // Controls state
  const keys = { w: false, a: false, s: false, d: false, shift: false }
  let yaw = 0
  let pitch = 0

  // Scratch variables for update loop to avoid per-frame GC
  const _vForward = new THREE.Vector3();
  const _vRight = new THREE.Vector3();
  const _vMove = new THREE.Vector3();
  const _qYaw = new THREE.Quaternion();
  const _vAxisY = new THREE.Vector3(0, 1, 0);

  let stepTimer = 0
  let edgeTurn = 0, edgePitch = 0
  const pitchLimit = Math.PI / 2.1
  const controls = createControls(renderer.domElement, mode => {
    clearKeys()
    stepTimer = 0
    mission.state.paused = mode === 'paused'
    if (mode === 'paused') {
      stopScanTone()
      for (const stop of effects) stop()
      if (wind.isPlaying) wind.stop()
    }
    options.onControlModeChange?.(mode)
  })
  function updateOnFoot(delta) {
    yaw -= edgeTurn * Math.min(delta, 0.1) * 1.8
    pitch = THREE.MathUtils.clamp(pitch - edgePitch * Math.min(delta, 0.1), -pitchLimit, pitchLimit)
    camera.rotation.order = 'YXZ'
    camera.rotation.y = yaw
    camera.rotation.x = pitch

    if (controls.mode !== 'explore') clearKeys()
    const speed = combat && keys.shift && !combat.state.aiming ? 12 : 8
    const moveZ = Number(keys.w) - Number(keys.s)
    const moveX = Number(keys.d) - Number(keys.a)

    if (moveZ !== 0 || moveX !== 0) {
      _qYaw.setFromAxisAngle(_vAxisY, yaw)

      _vForward.set(0, 0, -1).applyQuaternion(_qYaw)
      _vRight.set(1, 0, 0).applyQuaternion(_qYaw)

      _vMove.set(0, 0, 0)
      _vMove.addScaledVector(_vForward, moveZ)
      _vMove.addScaledVector(_vRight, moveX)
      _vMove.normalize().multiplyScalar(speed * delta)

      collision.move(camera.position, _vMove, getLocalH)

      stepTimer += delta
      if (stepTimer > 10.0 / speed) { // Adjusted frequency for higher speed
        sound('step')
        stepTimer = 0
      }
    } else {
      stepTimer = 0
    }

    const groundH = getCachedH(camera.position.x, camera.position.z)
    const targetY = groundH + 1.7

    // Snappier height adjustment (increased from 0.2 to 0.8)
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetY, 0.8)

    // Safety check: Ensure camera never drops below ground level even during rapid movement
    const minHeight = groundH + 0.5
    if (camera.position.y < minHeight) {
      camera.position.y = minHeight
    }

    // Apply head bobbing AFTER lerp and safety check
    if (moveZ !== 0 || moveX !== 0) {
      camera.position.y += Math.sin(Date.now() * 0.01) * 0.05
    }
  }

  function update(delta) {
    if (controls.mode === 'paused') return
    elapsed += delta
    expedition.update(elapsed, mission.state)
    if (!wind.isPlaying) {
      wind.play()
    }

    explorationPath.record(getPlayerPosition())

    vehicle.update(delta, keys, controls.mode === 'explore')
    const onFoot = vehicle.state.mode === 'ON_FOOT'
    if (onFoot) updateOnFoot(delta)
    if (combat && controls.mode === 'explore') {
      combat.update(delta, onFoot, onFoot ? camera.position : vehicle.getPosition())
      if (combat.state.dead) {
        controls.pause()
        return
      }
    }
    rebaseOrigin()
    mission.update(delta, getPlayerPosition(), onFoot)
    updateScanTone(mission.state.stage === 'scanning')
    terrain.update(delta, elapsed, getPlayerPosition())
  }

  function clearKeys() {
    stopEdgeTurn()
    combat?.releaseAim()
    vehicle?.clearInput()
    for (const key of Object.keys(keys)) keys[key] = false
  }
  function onKeyDown(e) {
    if (e.key === 'Escape') { controls.pause(); return }
    if (controls.mode !== 'explore' || e.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return
    if (!e.repeat) {
      if (e.key.toLowerCase() === 'e') interact()
      else if (vehicle.state.mode === 'ON_FOOT' && mission.state.stage !== 'scanning') {
        combat?.keyDown(e.key.toLowerCase())
      }
    }
    const key = ({ ArrowUp: 'w', ArrowDown: 's', ArrowLeft: 'a', ArrowRight: 'd' })[e.key] || e.key.toLowerCase()
    if (e.key.startsWith('Arrow')) e.preventDefault()
    if (keys.hasOwnProperty(key)) keys[key] = true
  }

  function onKeyUp(e) {
    const key = ({ ArrowUp: 'w', ArrowDown: 's', ArrowLeft: 'a', ArrowRight: 'd' })[e.key] || e.key.toLowerCase()
    if (keys.hasOwnProperty(key)) keys[key] = false
  }

  function onMouseMove(e) {
    if (controls.mode !== 'explore') return
    if (vehicle.state.mode === 'IN_VEHICLE') {
      vehicle.steerMouse(e.movementX || 0)
      return
    }
    const sensitivity = combat?.state.aiming ? 0.00135 : 0.002
    yaw -= (e.movementX || 0) * sensitivity
    pitch = THREE.MathUtils.clamp(pitch - (e.movementY || 0) * sensitivity, -pitchLimit, pitchLimit)
    // Locked mouse events retain the screen coordinates from before capture.
    if (document.pointerLockElement === renderer.domElement) return stopEdgeTurn()
    // Continue turning at the horizontal edges so a free cursor can turn a full circle.
    const rect = renderer.domElement.getBoundingClientRect()
    const edgeWidth = Math.min(rect.width * 0.05, 42)
    const x = e.clientX - rect.left
    edgeTurn = THREE.MathUtils.smoothstep(x, rect.width - edgeWidth, rect.width)
      - (1 - THREE.MathUtils.smoothstep(x, 0, edgeWidth))
    // A free cursor can reach the viewport edge before the sight reaches a nearby target.
    if (combat && rect.height) {
      const y = e.clientY - rect.top
      const edge = Math.min(rect.height * 0.04, 28)
      edgePitch = THREE.MathUtils.smoothstep(y, rect.height - edge, rect.height)
        - (1 - THREE.MathUtils.smoothstep(y, 0, edge))
    }
  }

  function canUseTool() {
    return combat && controls.mode === 'explore' && vehicle.state.mode === 'ON_FOOT' && mission.state.stage !== 'scanning'
  }
  function onMouseDown(event) {
    if (canUseTool()) combat.mouseDown(event.button)
  }
  function onMouseUp(event) {
    if (event.button === 2) combat?.releaseAim()
  }
  function onContextMenu(event) {
    if (canUseTool()) event.preventDefault()
  }
  renderer.domElement.addEventListener('mousedown', onMouseDown)
  renderer.domElement.addEventListener('contextmenu', onContextMenu)
  window.addEventListener('mouseup', onMouseUp)
  function stopEdgeTurn() { edgeTurn = edgePitch = 0 }
  renderer.domElement.addEventListener('mousemove', onMouseMove)
  renderer.domElement.addEventListener('mouseleave', stopEdgeTurn)

  function resumeExploration(mode) {
    if (combat?.state.dead) return
    if (mode === 'survival' && !combat) startSurvival()
    if (mode === 'exploration' && combat) {
      combat.dispose()
      combat = null
      expedition.scanner.visible = vehicle.state.mode === 'ON_FOOT'
    }
    ctx.resume().catch(() => {})
    controls.requestExplore(!!combat)
  }

  function respawn() {
    if (!combat?.state.dead) return
    // Keep the expedition and its mission progress. The rover may now occupy the original spawn.
    placeAtBase()
    collision.move(camera.position, _vMove.set(0, 0, 0), getLocalH)
    yaw = pitch = 0
    camera.rotation.set(0, 0, 0, 'YXZ')
    expedition.scanner.visible = true
    startSurvival()
    resumeExploration()
  }

  const markerPosition = new THREE.Vector3()
  const baseMarker = { x: 0, y: 0, visible: false }
  function getBaseMarker() {
    camera.updateMatrixWorld()
    markerPosition.copy(mission.state.activeTarget?.position || landerPos).sub(origin)
    markerPosition.y += 2.2
    markerPosition.project(camera)
    baseMarker.visible = (mission.state.stage === 'return' || mission.state.stage === 'upload') && markerPosition.z > -1 && markerPosition.z < 1 && Math.abs(markerPosition.x) < 1 && Math.abs(markerPosition.y) < 1
    baseMarker.x = (markerPosition.x + 1) * 50
    baseMarker.y = (1 - markerPosition.y) * 50
    return baseMarker
  }

  return {
    scene,
    camera,
    getVehicleState: () => vehicle.state,
    getEnemyNotice: () => combat?.notice || '',
    getCombatState: () => combat?.state,
    respawn,
    getPlayerYaw: () => vehicle.state.mode === 'IN_VEHICLE' ? expedition.rover.rotation.y + Math.PI : yaw,
    update,
    onKeyDown,
    onKeyUp,
    resumeExploration,
    enterUi: controls.enterUi,
    pause: controls.pause,
    getExplorationPath: () => explorationPath.points,
    getPlayerPosition,
    getLanderPosition: () => landerPos,
    getSignalPosition: () => mission.state.scanTarget.position,
    getMissionState: () => mission.state,
    getBaseMarker,
    interact,
    clearPath,
    teleport: (x, z) => {
      spawnX = x
      spawnZ = z
      origin.set(Math.round(x / chunkSize) * chunkSize, 0, Math.round(z / chunkSize) * chunkSize);
      terrain.teleport(x, z)
      camera.position.set(x - origin.x, getH(x, z) + 1.7, z - origin.z);
      vehicle.dispose();
      expedition.dispose();
      expedition = world.createExpedition(scene, camera, getH, x, z, collision, origin);
      vehicle = createVehicle(expedition.rover, camera, collision, getLocalH, expedition.scanner);
      _groundCache.x = Infinity;
      landerPos.copy(expedition.baseTarget);
      placeAtBase()
      if (combat) startSurvival()
      stopScanTone(); clearKeys();
      mission = createMission(world.createMissions(expedition.signals, landerPos));
      // Clear path when teleporting to a new POI
      clearPath();
      terrain.update(0, elapsed, getPlayerPosition())
    },
    dispose: () => {
      renderer.domElement.removeEventListener('mousedown', onMouseDown)
      renderer.domElement.removeEventListener('contextmenu', onContextMenu)
      window.removeEventListener('mouseup', onMouseUp)
      renderer.domElement.removeEventListener('mousemove', onMouseMove)
      renderer.domElement.removeEventListener('mouseleave', stopEdgeTurn)
      controls.dispose()
      vehicle.dispose()
      combat?.dispose()
      collision.clear()
      expedition.dispose()
      terrain.dispose()
      if (wind.isPlaying) wind.stop()
      explorationPath.dispose()
    }
  }
}
