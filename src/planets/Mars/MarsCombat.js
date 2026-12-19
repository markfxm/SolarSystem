import * as THREE from 'three'
import { createBasaltCrawler } from './BasaltCrawler.js'
import { createMarsDebris } from './MarsDebris.js'
import { createPulseRifle } from './MarsPulseRifle.js'
import { BASE_RANGE } from './MarsMission.js'

const magazine = 20
const reserve = 60
const shotRange = 80
const scanRange = 25
const switchTime = 0.34
const countdown = (remaining, dt) => remaining - dt < 1e-8 ? 0 : remaining - dt

// One survival life. Ground, collision and the shared rock material belong to the landing.
export function createMarsCombat({ scene, camera, scanner, rockMaterial, ground, collision, home, base, sound }) {
  const state = {
    health: 100, armor: 50, dead: false, seconds: 0, metres: 0, kills: 0,
    weapon: 'scanner', ammo: magazine, reserve, reload: 0, aiming: false,
    damageFlash: 0, hitMarker: 0, notice: '', canSupply: false,
    scan: '', scanDistance: 0, scanHealth: 0,
  }
  const rifle = createPulseRifle(camera)
  const crawler = createBasaltCrawler(scene, home.x, home.z, rockMaterial, ground, collision, takeClaw)
  const ray = new THREE.Raycaster()
  const center = new THREE.Vector2()
  const previous = camera.position.clone()
  let time = 0, distance = 0, heartbeat = 0, cooldown = 0, recoil = 0
  let messageTime = 0, switching = 0, held = 'scanner', scanned = false
  let chips = null

  function notify(key, duration = 1.4) {
    state.notice = key
    messageTime = duration
  }
  function takeClaw(amount) {
    const absorbed = Math.min(state.armor, amount)
    state.armor -= absorbed
    state.health = Math.max(0, state.health - (amount - absorbed))
    state.damageFlash = 1
    if (absorbed && !state.armor) notify('armor_lost', 2)
    sound('impact')
    if (!state.health) state.dead = true
  }

  // Both tools use the first solid surface along the reticle. Ignore view models,
  // decorative sprites, inactive mission props, and the sky.
  function trace(range) {
    scene.updateMatrixWorld(true)
    ray.setFromCamera(center, camera)
    ray.far = range
    const hits = []
    for (const child of scene.children) {
      if (child === camera || child === chips?.group || child === crawler.debrisGroup) continue
      child.traverseVisible(object => {
        if (!object.isMesh || object.material.side === THREE.BackSide || object.material.transparent) return
        object.raycast(ray, hits)
      })
    }
    let closest = null
    for (const hit of hits) {
      if (hit.distance <= range && (!closest || hit.distance < closest.distance)) closest = hit
    }
    return closest
  }
  function isCreature(hit) {
    for (let obj = hit?.object; obj; obj = obj.parent) if (obj === crawler.root) return true
    return false
  }
  function scan() {
    if (switching > 0 || state.weapon !== 'scanner') return
    scanned = isCreature(trace(scanRange))
    sound('scan')
    if (!scanned) notify('no_life')
    else state.notice = ''
  }
  function shoot() {
    if (switching > 0 || state.reload > 0 || cooldown > 0) return
    if (!state.ammo) {
      notify(state.reserve ? 'reload_hint' : 'empty_cells')
      return
    }
    state.ammo--
    cooldown = 0.25
    recoil = 1
    const hit = trace(shotRange)
    if (hit) rifle.impact.copy(hit.point)
    else ray.ray.at(shotRange, rifle.impact)
    sound('pulse')
    if (!hit) return
    if (isCreature(hit)) {
      state.hitMarker = 0.22
      crawler.takeDamage(20)
      if (!crawler.health) {
        state.kills++
        sound('fracture')
        notify('crawler_down')
        return
      }
    }
    chips?.dispose()
    chips = createMarsDebris(scene, hit.point, rockMaterial, ground)
  }

  function equip(weapon) {
    if (state.weapon === weapon) return
    state.aiming = false
    state.reload = 0
    switching = switchTime
    state.weapon = weapon
  }
  function keyDown(key) {
    if (key === '1') equip('scanner')
    if (key === '2') equip('rifle')
    if (key === 'r' && state.weapon === 'rifle' && !state.reload && !switching && state.ammo < magazine) {
      if (!state.reserve) return notify('empty_cells')
      state.aiming = false
      state.reload = 1.8
      state.notice = ''
      sound('eject')
    }
  }
  function mouseDown(button) {
    if (button === 0) {
      if (state.weapon === 'rifle') shoot()
      else scan()
    }
    if (button === 2 && state.weapon === 'rifle' && !switching && !state.reload) state.aiming = true
  }
  function interact() {
    if (state.canSupply) {
      state.ammo = magazine
      state.reserve = reserve
      state.reload = 0
      notify('supplied')
      sound('insert')
    } else scan()
  }
  function update(delta, onFoot, player) {
    time += delta
    state.seconds = Math.floor(time)
    distance += Math.hypot(player.x - previous.x, player.z - previous.z)
    previous.copy(player)
    state.metres = Math.round(distance)
    state.canSupply = onFoot && Math.hypot(player.x - base.x, player.z - base.z) <= BASE_RANGE
    messageTime -= delta
    if (messageTime <= 0) state.notice = ''
    state.damageFlash = Math.max(0, state.damageFlash - delta * 2.2)
    state.hitMarker = Math.max(0, state.hitMarker - delta)
    cooldown = countdown(cooldown, delta)
    if (chips?.update(delta)) {
      chips.dispose()
      chips = null
    }
    crawler.update(delta, camera.position, onFoot)
    if (state.health < 25 && state.health > 0) {
      heartbeat -= delta
      if (heartbeat <= 0) {
        sound('heartbeat')
        heartbeat = 0.85
      }
    }
    if (!onFoot) {
      state.aiming = false
      state.reload = 0
    }
    if (state.reload > 0) {
      state.reload = countdown(state.reload, delta)
      if (!state.reload) {
        const count = Math.min(magazine - state.ammo, state.reserve)
        state.ammo += count
        state.reserve -= count
        sound('insert')
      }
    }
    switching = countdown(switching, delta)
    if (switching <= switchTime / 2) held = state.weapon
    const draw = Math.sin(Math.PI * switching / switchTime)
    scanner.visible = onFoot && held === 'scanner'
    scanner.position.y -= draw * 0.5
    const p = crawler.root.position
    const range = Math.hypot(p.x - player.x, p.z - player.z)
    if (!crawler.health || range > scanRange + 1) scanned = false
    state.scan = scanned && scanner.visible ? crawler.state : ''
    if (state.scan) {
      state.scanDistance = Math.round(range * 10) / 10
      state.scanHealth = crawler.health
    }
    if (onFoot) {
      camera.rotation.x += recoil * 0.026 + Math.sin(time * 67) * state.damageFlash * 0.025
      camera.rotation.y += Math.sin(time * 48) * state.damageFlash * 0.022
    }
    rifle.update(delta, state, onFoot && held === 'rifle', recoil, draw)
    recoil = Math.max(0, recoil - delta * 6)
  }

  return {
    state, update, keyDown, mouseDown, interact, equip,
    get notice() { return crawler.notice },
    releaseAim() { state.aiming = false },
    shiftOrigin(dx, dz) {
      crawler.shiftOrigin(dx, dz)
      for (const p of [previous, base, chips?.group.position, rifle.impact]) {
        if (!p) continue
        p.x -= dx
        p.z -= dz
      }
    },
    dispose() {
      rifle.dispose()
      crawler.dispose()
      chips?.dispose()
    },
  }
}
