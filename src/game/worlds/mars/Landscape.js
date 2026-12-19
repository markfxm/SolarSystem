import * as THREE from 'three'
import { ImprovedNoise } from 'three/examples/jsm/math/ImprovedNoise.js'
import { createRockGeometry, makeSurfaceTexture, seededRandom } from '../../graphics/SurfaceAssets.js'

export function createMarsLandscape(scene, getHeight, x, z, rockMaterial, collision, origin = { x: 0, z: 0 }) {
  const originX = origin.x, originZ = origin.z, globalHeight = getHeight
  x -= originX; z -= originZ
  getHeight = (lx, lz) => globalHeight(lx + originX, lz + originZ)
  const root = new THREE.Group()
  const removeColliders = []
  root.name = 'Mars geological layers'
  scene.add(root)
  const random = seededRandom(826)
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
