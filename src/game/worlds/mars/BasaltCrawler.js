import * as THREE from 'three'
import { createRockGeometry } from '../../graphics/SurfaceAssets.js'
import { createDebris } from '../../combat/Debris.js'

const { lerp, smoothstep } = THREE.MathUtils
const up = new THREE.Vector3(0, 1, 0)

// The same shell rests on the sand and rises on four articulated limbs.
function buildCrawler(root, rockMaterial, getHeight) {
  const shell = new THREE.Group()
  const limbs = new THREE.Group()
  root.add(shell, limbs)
  const joint = new THREE.MeshStandardMaterial({ color: 0x392d28, roughness: 1 })
  const amber = new THREE.MeshBasicMaterial({ color: 0xffa532, toneMapped: false })
  const rock = createRockGeometry(2, 13)
  const slab = createRockGeometry(1, 21)
  const sphere = new THREE.SphereGeometry(1, 12, 8)
  const claw = new THREE.ConeGeometry(1, 1, 6)
  function part(parent, geometry, material, position, size) {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(...position)
    mesh.scale.set(...size)
    mesh.castShadow = mesh.receiveShadow = material !== amber
    parent.add(mesh)
    return mesh
  }

  // An uneven crown and chipped overlapping plates hide the folded legs.
  part(shell, rock, rockMaterial, [0, 0, 0], [0.78, 0.49, 0.84])
  part(shell, slab, rockMaterial, [-0.09, 0.22, -0.14], [0.68, 0.35, 0.64]).rotation.z = 0.19
  part(shell, slab, rockMaterial, [0, 0.07, 0.54], [0.67, 0.29, 0.51]).rotation.x = 0.23
  const face = new THREE.Group()
  shell.add(face)
  part(face, rock, rockMaterial, [0, -0.13, 0.73], [0.41, 0.25, 0.32])
  part(face, slab, rockMaterial, [0, -0.245, 0.84], [0.30, 0.085, 0.22]).rotation.x = -0.16
  const legs = []
  for (const side of [-1, 1]) {
    const brow = part(face, slab, rockMaterial, [side * 0.18, -0.028, 0.925], [0.22, 0.069, 0.18])
    brow.rotation.z = side * 0.24
    const socket = new THREE.Group()
    face.add(socket)
    socket.position.set(side * 0.17, -0.1, 1.017)
    socket.rotation.set(-0.34, side * 0.23, side * 0.32)
    part(socket, sphere, joint, [0, 0, 0], [0.091, 0.046, 0.047])
    part(socket, sphere, amber, [0, 0, 0.032], [0.058, 0.021, 0.022])
    part(socket, sphere, joint, [0, 0, 0.053], [0.008, 0.021, 0.004])
    for (const end of [-1, 1]) {
      const plate = part(shell, slab, rockMaterial, [side * 0.53, 0, end * 0.29], [0.38, 0.37, 0.53])
      plate.rotation.set(end * 0.18, side * end * -0.22, -side * 0.32)
      const upper = part(limbs, rock, rockMaterial, [0, 0, 0], [0.195, 1, 0.21])
      const lower = part(limbs, slab, rockMaterial, [0, 0, 0], [0.15, 1, 0.175])
      const knee = part(limbs, sphere, joint, [0, 0, 0], [0.143, 0.154, 0.143])
      const foot = part(limbs, rock, rockMaterial, [0, 0, 0], [0.18, 0.15, 0.205])
      const toes = []
      for (let toe = -1; toe <= 1; toe++) {
        const nail = part(limbs, claw, joint, [0, 0, 0], [0.052, 0.19, 0.052])
        nail.rotation.set(1.94, toe * 0.30, 0, 'YXZ')
        toes.push(nail)
      }
      legs.push({ side, end, upper, lower, knee, foot, plate, toes })
    }
  }

  const axis = new THREE.Vector3(), hip = new THREE.Vector3(), groundPoint = new THREE.Vector3()
  function span(mesh, start, end) {
    axis.subVectors(end, start)
    mesh.position.lerpVectors(start, end, 0.5)
    mesh.scale.y = axis.length() * 0.99
    mesh.quaternion.setFromUnitVectors(up, axis.normalize())
  }

  function pose(open, stride, walking, crouch, leap, swipe = 0, flinch = 0) {
    shell.position.y = 0.10 + open * 0.40 - crouch * 0.18 + leap * 0.32
    shell.rotation.x = crouch * 0.14 - leap * 0.17 - flinch * 0.18
    shell.rotation.z = walking ? Math.sin(stride) * 0.045 : 0
    face.visible = open > 0.1
    face.position.z = open * 0.09
    face.rotation.x = -0.07 - crouch * 0.12
    amber.color.setRGB(0.95, 0.26, 0.018).multiplyScalar(0.85 + 1.1 * crouch)
    limbs.visible = open > 0.04
    for (const { side, end, upper, lower, knee, foot, plate, toes } of legs) {
      plate.position.y = -0.10 + open * 0.15
      if (!limbs.visible) continue
      const phase = side * end
      const step = walking ? Math.sin(stride) * phase : 0
      const lift = walking ? Math.max(0, Math.cos(stride) * phase) * 0.15 : 0
      hip.set(side * 0.44, shell.position.y, end * 0.34)
      knee.position.set(side * (0.42 + open * 0.48), shell.position.y * 0.87 + lift * 0.6, end * 0.51 + step * 0.12)
      foot.position.set(side * (0.38 + open * 0.61), 0.075 + lift + leap * 0.25,
        end * (0.32 + open * 0.44 + leap * 0.23) + step * 0.25)
      if (side === -1 && end === 1) {
        foot.position.x += swipe * 0.92
        foot.position.z += swipe * 0.88
        foot.position.y += swipe * 0.53
        knee.position.y += swipe * 0.31
      }
      groundPoint.copy(foot.position).applyQuaternion(root.quaternion).add(root.position)
      foot.position.y += getHeight(groundPoint.x, groundPoint.z) - root.position.y
      span(upper, hip, knee.position)
      span(lower, knee.position, foot.position)
      toes.forEach((nail, i) => {
        nail.position.copy(foot.position)
        nail.position.x += (i - 1) * 0.1
        nail.position.z += 0.189
      })
    }
  }

  return {
    pose,
    dispose() {
      for (const asset of [joint, amber, rock, slab, sphere, claw]) asset.dispose()
      root.removeFromParent()
    },
  }
}

export function createBasaltCrawler(scene, x, z, rockMaterial, getHeight, collision, onClaw, gravity) {
  const root = new THREE.Group()
  root.name = 'Basalt Crawler'
  const home = new THREE.Vector3(x, getHeight(x, z), z)
  root.position.copy(home)
  scene.add(root)
  const model = buildCrawler(root, rockMaterial, getHeight)
  const movement = new THREE.Vector3(), aim = new THREE.Vector3()
  let state = 'dormant', age = 0, stride = 0, open = 0
  let hit = false, travel = 0, crouch = 0, leap = 0, swipe = 0
  let health = 120, flinch = 0, debris = null
  model.pose(0, 0, false, 0, 0)

  // While disguised it blocks the rover just like the other outcrops.
  function registerRock() {
    const { x, y, z } = root.position
    return collision.addBox({ x: x - 0.68, y: y - 0.15, z: z - 0.74 },
      { x: x + 0.68, y: y + 0.58, z: z + 0.74 })
  }
  let removeRock = registerRock()
  function enter(next) {
    if (state === 'dormant') {
      removeRock()
      removeRock = null
    }
    if (next === 'dormant') removeRock = registerRock()
    state = next
    age = 0
  }

  function move(direction, distance) {
    const { x, z } = root.position
    movement.copy(direction).multiplyScalar(distance)
    collision.move(root.position, movement, getHeight)
    root.position.y = getHeight(root.position.x, root.position.z)
    stride += Math.hypot(root.position.x - x, root.position.z - z) * 6
  }

  function tick(dt, player, onFoot) {
    const previousAge = age
    age += dt
    const p = root.position
    const distance = Math.hypot(player.x - p.x, player.z - p.z)
    const inRange = onFoot && Math.hypot(player.x - home.x, player.z - home.z) < 14
    crouch = 0
    leap = 0
    swipe = 0
    flinch = Math.max(0, flinch - dt * 6)
    if (state === 'dormant') {
      if (!onFoot || distance > 8) return
      enter('sensing')
    }
    if (!inRange && state !== 'returning' && state !== 'settling') enter('returning')

    if (onFoot && distance < 1.15) {
      movement.set(player.x - p.x, 0, player.z - p.z)
      if (distance === 0) movement.z = 1
      movement.setLength(1.15 - distance)
      collision.move(player, movement, getHeight)
    }
    if (state === 'sensing') {
      open = 0.08 * smoothstep(age, 0, 0.35)
      if (distance <= 5 || age > 0.7) enter('waking')
    } else if (state === 'waking') {
      const turn = Math.atan2(player.x - p.x, player.z - p.z) - root.rotation.y
      root.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 8)
      open = lerp(0.08, 1, smoothstep(age, 0, 0.68))
      if (age >= 0.68) enter('chasing')
    } else if (state === 'chasing') {
      aim.set(player.x - p.x, 0, player.z - p.z).normalize()
      root.rotation.y = Math.atan2(aim.x, aim.z)
      if (distance <= 3) {
        // Stop just outside the body separation radius. Only the swipe pushes the player.
        travel = Math.max(0, distance - 1.16)
        hit = false
        enter('warning')
      } else {
        move(aim, dt * 4.6)
      }
    } else if (state === 'warning') {
      // Commit to one direction so a sidestep during the wind-up works.
      crouch = smoothstep(age, 0, 0.57)
      if (age >= 0.78) enter('pouncing')
    } else if (state === 'pouncing') {
      const t = Math.min(1, age / 0.36)
      leap = Math.sin(t * Math.PI)
      move(aim, travel * Math.min(dt, 0.36 - (age - dt)) / 0.36)
      if (t === 1) enter('clawing')
    } else if (state === 'clawing') {
      swipe = Math.sin(Math.min(1, age / 0.38) * Math.PI)
      // Resolve once at full extension. The preceding leap can never deal damage.
      if (previousAge < 0.19 && age >= 0.19) {
        const forward = (player.x - p.x) * aim.x + (player.z - p.z) * aim.z
        if (distance <= 1.85 && forward > distance * 0.5) {
          hit = true
          collision.move(player, movement.copy(aim).multiplyScalar(1.65), getHeight)
          onClaw(15)
        }
      }
      if (age >= 0.38) enter('recovering')
    } else if (state === 'recovering') {
      crouch = 0.56 * (1 - smoothstep(age, 0, 0.8))
      if (age >= 1.2) enter('chasing')
    } else if (state === 'returning') {
      const remaining = Math.hypot(home.x - p.x, home.z - p.z)
      if (remaining < 0.04) enter('settling')
      else {
        aim.subVectors(home, p).setY(0).normalize()
        root.rotation.y = Math.atan2(aim.x, aim.z)
        move(aim, Math.min(remaining, dt * 3))
      }
    } else if (state === 'settling') {
      open = Math.max(0, open - dt * 1.6)
      if (!open) enter('dormant')
    }
  }

  return {
    root,
    get state() { return state },
    get health() { return health },
    get debrisGroup() { return debris?.group },
    takeDamage(amount) {
      if (health <= 0 || !(amount > 0)) return
      health = Math.max(0, health - amount)
      if (health > 0) {
        flinch = 1
        if (state === 'dormant') enter('waking')
        return
      }
      enter('dead')
      const center = root.position.clone()
      center.y += 0.19
      model.dispose()
      debris = createDebris(scene, center, rockMaterial, getHeight, gravity, true)
    },
    get notice() {
      if (state === 'waking') return 'crawler_wake'
      if (state === 'warning' || state === 'pouncing') return 'crawler_dodge'
      if (hit && state === 'recovering' && age < 0.65) return 'crawler_hit'
      return ''
    },
    update(delta, player, onFoot) {
      if (!health) {
        if (debris?.update(delta)) {
          debris.dispose()
          debris = null
        }
        return
      }
      const wasDormant = state === 'dormant'
      for (let left = Math.min(delta, 0.25); left > 0; left -= 1 / 60) {
        tick(Math.min(left, 1 / 60), player, onFoot)
      }
      if (!wasDormant || state !== 'dormant') {
        model.pose(open, stride, state === 'chasing' || state === 'returning', crouch, leap, swipe, flinch)
      }
    },
    shiftOrigin(dx, dz) {
      if (debris) {
        debris.group.position.x -= dx
        debris.group.position.z -= dz
      }
      home.x -= dx; home.z -= dz
      root.position.x -= dx; root.position.z -= dz
    },
    dispose() {
      removeRock?.()
      if (health) model.dispose()
      debris?.dispose()
    },
  }
}
