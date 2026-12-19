import * as THREE from 'three'
import { ImprovedNoise } from 'three/examples/jsm/math/ImprovedNoise.js'

// Seeded detail keeps the same site stable across frame updates and revisits.
export function marsRandom(seed = 71) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

// The cylinder unwraps once around the eight armor plates, starting at the front plate.
export function makeProbeArmorTexture(metalMap) {
  const canvas = document.createElement('canvas')
  const plate = 256
  canvas.width = plate * 8
  canvas.height = plate
  const ctx = canvas.getContext('2d')
  const random = marsRandom(107)
  for (let side = 0; side < 8; side++) {
    const left = side * plate
    ctx.drawImage(metalMap.image, left, 0, plate, plate)
    ctx.fillStyle = 'rgba(255,249,230,.62)'
    ctx.fillRect(left, 0, plate, plate)
    ctx.strokeStyle = '#80796c'
    ctx.lineWidth = 2
    ctx.strokeRect(left + 4, 5, 248, 246)
    ctx.fillStyle = '#585950'
    for (const x of [13, 243]) for (const y of [14, 242]) ctx.fillRect(left + x - 2, y - 2, 4, 4)
    // Recessed radiator louvers on the equipment bays flanking the ID plate.
    if (side % 2 === 1) {
      ctx.fillStyle = '#756e60'; ctx.fillRect(left + 38, 50, 177, 95)
      ctx.fillStyle = '#3e4240'; ctx.fillRect(left + 44, 56, 165, 83)
      for (let row = 0; row < 7; row++) {
        ctx.fillStyle = '#a29e8b'; ctx.fillRect(left + 48, 60 + row * 11, 157, 3)
      }
    }
    ctx.fillStyle = '#9d582e'; ctx.fillRect(left + 15, 19, 41, 8)
    ctx.fillStyle = '#484e4e'; ctx.fillRect(left + 60, 19, 18, 8)
    if (side === 0 || side === 4) {
      ctx.fillStyle = '#383c38'
      ctx.font = 'bold 44px sans-serif'
      ctx.fillText('KEPLER', left + 23, 122)
      ctx.font = '15px monospace'
      ctx.fillText('07  /  DEEP SPACE', left + 26, 147)
      ctx.fillStyle = '#676357'; ctx.fillRect(left + 26, 157, 163, 2)
    }
    // Impact scoring and dust accumulate along the skirt.
    for (let i = 0; i < 100; i++) {
      const x = random() * 225, y = 256 - random() ** 2 * 105
      ctx.strokeStyle = i % 4 ? 'rgba(124,79,47,.28)' : 'rgba(69,62,53,.58)'
      ctx.lineWidth = 0.7 + random() * 2
      ctx.beginPath(); ctx.moveTo(left + x, y); ctx.lineTo(left + x + random() * 14, y - random() * 8); ctx.stroke()
    }
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

export function createRockGeometry(detail = 2, seed = 1) {
  const geometry = new THREE.IcosahedronGeometry(1, detail)
  const position = geometry.attributes.position
  const color = new Float32Array(position.count * 3)
  const tone = new THREE.Color()
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
    // Continuous deformation preserves shared edges and avoids cracked triangles.
    const shape = 1 + 0.18 * Math.sin(x * 6 + seed) * Math.cos(z * 5 - seed) + 0.12 * Math.sin(y * 9 + x * 4)
    position.setXYZ(i, x * shape, y * shape * 0.72, z * shape)
    const strata = 0.74 + 0.14 * Math.sin(y * 18 + x * 4) + 0.08 * Math.cos(z * 13)
    const dust = THREE.MathUtils.smoothstep(y + x * 0.23, 0.15, 0.95)
    tone.setRGB(strata + dust * 0.54, strata + dust * 0.11, strata * 0.97)
    tone.toArray(color, i * 3)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3))
  geometry.computeVertexNormals()
  return geometry
}

// These small canvas textures are instrument readouts and manufactured surface detail.
export function makeSurfaceTexture(kind) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = kind === 'scanner' ? 512 : 256
  const ctx = canvas.getContext('2d')
  const size = canvas.width
  const random = marsRandom(31)
  if (kind === 'glow' || kind === 'dust') {
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    gradient.addColorStop(0, kind === 'glow' ? '#fff' : 'rgba(255,255,255,.24)')
    gradient.addColorStop(0.2, 'rgba(255,255,255,.28)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, size, size)
  } else if (kind === 'scanner') {
    ctx.fillStyle = '#031725'
    ctx.fillRect(0, 0, size, size)
    ctx.strokeStyle = '#153e53'
    ctx.lineWidth = 1
    for (let i = 24; i < size; i += 32) {
      ctx.beginPath(); ctx.moveTo(i, 95); ctx.lineTo(i, 420); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(24, i); ctx.lineTo(488, i); ctx.stroke()
    }
    ctx.strokeStyle = '#42caff'
    for (let r = 40; r <= 130; r += 45) {
      ctx.beginPath(); ctx.arc(256, 258, r, 0, Math.PI * 2); ctx.stroke()
    }
    ctx.lineWidth = 3
    ctx.beginPath(); ctx.moveTo(256, 258); ctx.lineTo(330, 160); ctx.stroke()
    ctx.fillStyle = '#b7f0ff'
    ctx.font = 'bold 29px monospace'; ctx.fillText('SPECTRAL SCANNER', 25, 46)
    ctx.font = '18px monospace'; ctx.fillText('CH -- / READY', 25, 78)
    ctx.fillStyle = '#64dfff'
    ctx.beginPath(); ctx.arc(320, 185, 7, 0, Math.PI * 2); ctx.fill()
    ctx.strokeStyle = '#8ceaff'; ctx.beginPath()
    for (let i = 0; i < 450; i++) {
      const h = 404 - Math.sin(i * 0.07) * 10 - Math.exp(-(((i - 285) / 35) ** 2)) * 75
      if (i === 0) ctx.moveTo(30 + i, h); else ctx.lineTo(30 + i, h)
    }
    ctx.stroke()
    ctx.font = '19px monospace'; ctx.fillText('SIGNAL --', 25, 458)
    ctx.fillStyle = '#ffb658'; ctx.fillRect(25, 481, 170, 5)
  } else if (kind === 'solar' || kind === 'crackedSolar') {
    ctx.fillStyle = '#10283e'; ctx.fillRect(0, 0, size, size)
    for (let x = 0; x < 4; x++) for (let y = 0; y < 6; y++) {
      ctx.fillStyle = `rgb(${12 + x * 2}, ${33 + y * 2}, ${57 + x * 3})`
      ctx.fillRect(x * 64 + 3, y * 42 + 3, 58, 36)
      ctx.strokeStyle = '#54728b'; ctx.lineWidth = 0.6
      for (let line = 0; line < 12; line++) {
        ctx.beginPath(); ctx.moveTo(x * 64 + 5, y * 42 + 5 + line * 2.6); ctx.lineTo(x * 64 + 59, y * 42 + 5 + line * 2.6); ctx.stroke()
      }
      ctx.fillStyle = '#a1a8a7'; ctx.fillRect(x * 64 + 19, y * 42 + 3, 1, 36); ctx.fillRect(x * 64 + 43, y * 42 + 3, 1, 36)
    }
    if (kind === 'crackedSolar') {
      ctx.fillStyle = 'rgba(117,147,178,.24)'
      ctx.fillRect(0, 0, size, size)
      ctx.strokeStyle = '#9ba7a5'; ctx.lineWidth = 1.6
      for (const [bendX, bendY, endX, endY] of [
        [178, 175, 131, 168], [211, 163, 204, 118], [228, 184, 256, 155],
        [234, 210, 256, 223], [199, 222, 183, 256], [166, 209, 151, 223],
      ]) {
        ctx.beginPath(); ctx.moveTo(208, 193); ctx.lineTo(bendX, bendY); ctx.lineTo(endX, endY); ctx.stroke()
      }
    }
  } else {
    ctx.fillStyle = '#b9b2a5'; ctx.fillRect(0, 0, size, size)
    for (let i = 0; i < 14000; i++) {
      const value = 110 + Math.floor(random() * 120)
      ctx.fillStyle = `rgba(${value},${value},${value},.24)`
      ctx.fillRect(random() * size, random() * size, 1 + random() * 3, 1)
    }
    for (let i = 0; i < 80; i++) {
      ctx.strokeStyle = `rgba(62,42,25,${random() * 0.18})`
      const x = random() * size, y = random() * size
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + random() * 20, y + random() * 2); ctx.stroke()
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  if (kind === 'metal' || kind === 'solar') texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}

export function createMarsLandscape(scene, getHeight, x, z, rockMaterial, collision, origin = { x: 0, z: 0 }) {
  const originX = origin.x, originZ = origin.z, globalHeight = getHeight
  x -= originX; z -= originZ
  getHeight = (lx, lz) => globalHeight(lx + originX, lz + originZ)
  const root = new THREE.Group()
  const removeColliders = []
  root.name = 'Mars geological layers'
  scene.add(root)
  const random = marsRandom(826)
  const baseY = getHeight(x, z)
  const geometries = []
  const materials = []
  const erosion = new ImprovedNoise()
  // Three eroded ridgelines, each with a different silhouette and atmospheric value.
  for (let layer = 0; layer < 3; layer++) {
    const radius = 340 + layer * 240
    const segments = layer === 0 ? 720 : 360
    const rows = 40
    const vertices = [], colors = [], uvs = [], indices = []
    const color = new THREE.Color()
    for (let row = 0; row <= rows; row++) {
      const v = row / rows
      for (let i = 0; i <= segments; i++) {
        const angle = i / segments * Math.PI * 2
        const sx = Math.sin(angle), sz = -Math.cos(angle)
        // Sample around a circle so the gullies join across the panorama seam.
        const massif = erosion.noise(sx * 4, sz * 4, layer + 0.4)
        const gully = erosion.noise(sx * 23, sz * 23, layer + v * 1.6)
        const rubble = erosion.noise(sx * 81, sz * 81, v * 13)
        const ridge = Math.min(79, 54 + massif * 87 + gully * 10) + rubble * 4
        const sunAngle = Math.atan2(Math.sin(angle + 0.13), Math.cos(angle + 0.13))
        const valley = 1 - 0.7 * Math.exp(-(sunAngle * sunAngle) / 0.1)
        const profile = Math.sin(v * Math.PI) ** 2
        const ledge = THREE.MathUtils.smoothstep(profile + gully * 0.15, 0.64, 0.81)
        const elevation = (profile * 0.66 + ledge * 0.34) * ridge * (1 + layer * 0.55) * valley
        const r = radius + (v - 0.5) * 230 + massif * 46 + gully * 14
        vertices.push(x + sx * r, baseY - 12 + elevation, z + sz * r)
        uvs.push(i / segments * 36, v * 7 + elevation * 0.025)
        const band = 0.84 + 0.12 * Math.sin(elevation * 0.39 + massif * 4) + rubble * 0.32 - ledge * 0.13
        color.setRGB(band, band * 0.93, band * 0.85)
        colors.push(color.r, color.g, color.b)
        if (row < rows && i < segments) {
          const a = row * (segments + 1) + i, b = a + segments + 1
          indices.push(a, b, a + 1, a + 1, b, b + 1)
        }
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geometry.setIndex(indices); geometry.computeVertexNormals()
    const material = new THREE.MeshStandardMaterial({
      color: [0x865745, 0x895d50, 0x9b7062][layer], roughness: 1, vertexColors: true, side: THREE.DoubleSide,
      normalMap: rockMaterial.normalMap, normalScale: new THREE.Vector2(0.75, 0.75),
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.receiveShadow = true
    root.add(mesh); geometries.push(geometry); materials.push(material)
  }
  // Dense near-ground scatter is instanced; large outcrops frame the walking corridor.
  const basalt = new THREE.Color(0xabb2bd), ochre = new THREE.Color(0xffcec0)
  for (const { name, detail, seed, count, cluster, spread, minSize, sizeRange } of [
    { name: 'Outcrops', detail: 3, seed: 5, count: 16, spread: 105, minSize: 0.7, sizeRange: 2.4 },
    { name: 'Stones', detail: 1, seed: 6, count: 480, cluster: 4, spread: 8, minSize: 0.07, sizeRange: 0.24 },
    { name: 'Gravel', detail: 0, seed: 7, count: 2800, cluster: 14, spread: 3, minSize: 0.014, sizeRange: 0.067 },
  ]) {
    const outcrop = !cluster
    const geometry = createRockGeometry(detail, seed)
    geometries.push(geometry)
    const mesh = new THREE.InstancedMesh(geometry, rockMaterial, count)
    mesh.name = name
    const dummy = new THREE.Object3D()
    const tint = new THREE.Color()
    let patchX = 0, patchZ = 0
    for (let i = 0; i < count; i++) {
      if (!outcrop && i % cluster === 0) {
        // Dense scree near camp, sparser pockets along the way to the survey sites.
        const nearCamp = i < count * 0.58
        patchX = (random() - 0.5) * (nearCamp ? 52 : 112)
        patchZ = nearCamp ? -17 + (random() - 0.68) * 58 : -45 - random() * 90
      }
      const angle = random() * Math.PI * 2
      const radius = outcrop ? 3 + random() ** 0.6 * spread : random() * spread
      let dx = patchX + Math.sin(angle) * radius, dz = patchZ + Math.cos(angle) * radius
      if (outcrop && Math.abs(dx) < 10 && dz < 0) dx += dx < 0 ? -15 : 15
      const scale = minSize + (outcrop ? random() : random() ** 2) * sizeRange
      dummy.position.set(x + dx, getHeight(x + dx, z + dz) + scale * 0.16, z + dz)
      dummy.rotation.set(random() * (outcrop ? 1 : 0.45), random() * 6.28, random() * 0.6)
      dummy.scale.set(scale * (1 + random() * (outcrop ? 1 : 0.4)), scale, scale * (0.8 + random()))
      dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix)
      if (collision && outcrop) {
        if (!geometry.boundingBox) geometry.computeBoundingBox()
        const bounds = geometry.boundingBox.clone().applyMatrix4(dummy.matrix)
        removeColliders.push(collision.addBox(bounds.min, bounds.max))
      }
      tint.lerpColors(basalt, ochre, random())
      mesh.setColorAt(i, tint)
    }
    mesh.castShadow = true
    mesh.receiveShadow = true
    root.add(mesh)
  }
  const dustMap = makeSurfaceTexture('dust')
  const dustMaterial = new THREE.SpriteMaterial({ map: dustMap, color: 0xcf9470, transparent: true, opacity: 0.18, depthWrite: false })
  const dust = []
  for (let i = 0; i < 14; i++) {
    const sprite = new THREE.Sprite(dustMaterial)
    const dx = (random() - 0.5) * 260, dz = -35 - random() * 200
    sprite.position.set(x + dx, getHeight(x + dx, z + dz) + 3, z + dz)
    sprite.scale.set(55 + random() * 70, 5 + random() * 9, 1)
    root.add(sprite)
    dust.push({ sprite, startX: sprite.position.x, phase: random() * 6.28 })
  }
  return {
    shiftOrigin(dx, dz) { root.position.x -= dx; root.position.z -= dz },
    update(time) { for (const item of dust) item.sprite.position.x = item.startX + Math.sin(time * 0.035 + item.phase) * 18 },
    dispose() {
      removeColliders.forEach(remove => remove())
      root.traverse(object => { if (object.isInstancedMesh) object.dispose() })
      geometries.forEach(geometry => geometry.dispose())
      materials.forEach(material => material.dispose())
      dustMap.dispose(); dustMaterial.dispose(); root.removeFromParent()
    }
  }
}
