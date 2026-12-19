import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { makeSurfaceTexture } from '../graphics/SurfaceAssets.js'

// PR-7 is a camera-space prop. The center ray, never the cosmetic barrel, determines a hit.
export function createPulseRifle(camera) {
  const rifle = new THREE.Group()
  rifle.name = 'AURORA PR-7'
  camera.add(rifle)
  const metal = makeSurfaceTexture('metal')
  const ivory = new THREE.MeshStandardMaterial({ color: 0xfff3d8, map: metal, roughness: 0.68, metalness: 0.21 })
  const steel = new THREE.MeshStandardMaterial({ color: 0x687079, roughness: 0.46, metalness: 0.64 })
  const graphite = new THREE.MeshStandardMaterial({ color: 0x212b32, roughness: 0.65, metalness: 0.35 })
  const grip = new THREE.MeshStandardMaterial({ color: 0x151b20, roughness: 0.91 })
  const orange = new THREE.MeshStandardMaterial({ color: 0xf06a25, roughness: 0.6 })
  const light = new THREE.MeshBasicMaterial({ color: 0x75eaff, toneMapped: false })
  const geometries = new Map()
  function part(parent, geo, material, x, y, z) {
    const mesh = new THREE.Mesh(geo, material)
    mesh.position.set(x, y, z)
    parent.add(mesh)
    return mesh
  }
  function panel(parent, material, x, y, z, w, h, d, bevel = 0.006) {
    const key = [w, h, d, bevel].join()
    if (!geometries.has(key)) geometries.set(key, new RoundedBoxGeometry(w, h, d, 1, bevel))
    return part(parent, geometries.get(key), material, x, y, z)
  }
  function tube(material, radius, length, x, y, z) {
    const key = 'tube' + radius + '/' + length
    if (!geometries.has(key)) geometries.set(key, new THREE.CylinderGeometry(radius, radius, length, 16))
    const barrel = part(rifle, geometries.get(key), material, x, y, z)
    barrel.rotation.x = Math.PI / 2
    return barrel
  }

  // Split ceramic receiver, vented shroud and twin exposed power conduits.
  panel(rifle, graphite, 0, 0, -0.055, 0.144, 0.14, 0.55, 0.022)
  panel(rifle, ivory, 0, 0.008, 0.096, 0.16, 0.14, 0.235, 0.024)
  panel(rifle, steel, 0, -0.005, 0.21, 0.146, 0.123, 0.035, 0.016)
  panel(rifle, graphite, 0, -0.01, 0.236, 0.131, 0.11, 0.045, 0.013)
  panel(rifle, orange, 0, 0.013, -0.026, 0.153, 0.118, 0.022)
  panel(rifle, ivory, 0, 0.016, -0.175, 0.15, 0.113, 0.222, 0.02)
  panel(rifle, graphite, 0, 0.075, -0.099, 0.072, 0.015, 0.36)
  for (let i = 0; i < 9; i++) panel(rifle, steel, 0, 0.086, -0.26 + i * 0.026, 0.086, 0.01, 0.014)
  for (const side of [-1, 1]) {
    panel(rifle, graphite, side * 0.074, 0.012, -0.14, 0.011, 0.047, 0.266)
    tube(light, 0.007, 0.217, side * 0.08, 0.012, -0.14)
    for (let i = 0; i < 5; i++) {
      panel(rifle, steel, side * 0.08, 0.012, -0.255 + i * 0.045, 0.014, 0.053, 0.011).rotation.x = -0.31
    }
    panel(rifle, graphite, side * 0.071, 0.043, 0.081, 0.021, 0.02, 0.135)
    panel(rifle, light, side * 0.082, 0.043, 0.086, 0.003, 0.005, 0.094)
  }
  tube(steel, 0.05, 0.145, 0, 0.013, -0.365)
  tube(grip, 0.057, 0.082, 0, 0.013, -0.437)
  for (let i = 0; i < 3; i++) tube(light, 0.052, 0.009, 0, 0.013, -0.339 - i * 0.023)
  tube(orange, 0.058, 0.012, 0, 0.013, -0.46)
  // Open reflex sight, with the aperture centered on the reticle when aiming.
  panel(rifle, graphite, 0, 0.093, 0.01, 0.118, 0.034, 0.102)
  for (const side of [-1, 1]) {
    panel(rifle, graphite, side * 0.052, 0.143, 0.01, 0.013, 0.093, 0.054)
    panel(rifle, light, side * 0.051, 0.115, 0.038, 0.006, 0.013, 0.003)
  }
  panel(rifle, graphite, 0, 0.188, 0.01, 0.115, 0.013, 0.054)
  panel(rifle, steel, 0, 0.195, 0.01, 0.09, 0.004, 0.052)
  // Removable cell, latch and the suited support hand.
  const cell = new THREE.Group()
  rifle.add(cell)
  panel(cell, graphite, -0.086, -0.025, 0.077, 0.047, 0.124, 0.122, 0.012)
  panel(cell, steel, -0.11, -0.022, 0.077, 0.009, 0.1, 0.101)
  panel(cell, light, -0.115, -0.014, 0.077, 0.004, 0.047, 0.066)
  panel(cell, orange, -0.087, -0.076, 0.077, 0.064, 0.026, 0.125)
  panel(rifle, grip, -0.048, -0.083, -0.174, 0.149, 0.094, 0.151, 0.037)
  for (let i = 0; i < 4; i++) {
    panel(rifle, graphite, -0.094, -0.057, -0.231 + i * 0.036, 0.055, 0.069, 0.033, 0.014).rotation.z = 0.35
  }
  panel(rifle, ivory, -0.18, -0.161, -0.125, 0.31, 0.136, 0.147, 0.04).rotation.z = 0.5
  panel(rifle, grip, -0.123, -0.129, -0.139, 0.045, 0.146, 0.15).rotation.z = 0.5

  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  const screen = new THREE.CanvasTexture(canvas)
  screen.colorSpace = THREE.SRGBColorSpace
  const display = new THREE.MeshBasicMaterial({ map: screen, toneMapped: false })
  const monitor = panel(rifle, graphite, 0, 0.101, 0.143, 0.115, 0.068, 0.024)
  monitor.rotation.x = -0.62
  part(monitor, new THREE.PlaneGeometry(0.098, 0.049), display, 0, 0, 0.0124)
  let lastAmmo = -1
  function drawAmmo(ammo) {
    if (ammo === lastAmmo) return
    lastAmmo = ammo
    ctx.fillStyle = '#06141e'
    ctx.fillRect(0, 0, 256, 128)
    ctx.fillStyle = ammo <= 4 ? '#ff8851' : '#8feaff'
    ctx.font = 'bold 90px monospace'
    ctx.fillText(String(ammo).padStart(2, '0'), 12, 87)
    ctx.font = 'bold 36px monospace'
    ctx.fillText('PR-7', 142, 80)
    ctx.font = '20px monospace'
    ctx.fillText('AURORA', 142, 38)
    for (let i = 0; i < ammo; i++) ctx.fillRect(10 + i * 12, 102, 9, 13)
    screen.needsUpdate = true
  }

  const flashMap = makeSurfaceTexture('glow')
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({
    map: flashMap, color: 0x88eeff, blending: THREE.AdditiveBlending, depthWrite: false,
  }))
  flash.position.set(0, 0.013, -0.51)
  rifle.add(flash)
  const beam = part(rifle, new THREE.CylinderGeometry(0.003, 0.006, 1, 6),
    new THREE.MeshBasicMaterial({ color: 0x9bf3ff, transparent: true, depthWrite: false }), 0, 0, 0)
  const impact = new THREE.Vector3(), end = new THREE.Vector3()
  const axis = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)
  let zoom = 0
  const normalZoom = camera.zoom
  function setZoom(value) {
    zoom = value
    const next = normalZoom * (1 + zoom * 0.48)
    if (camera.zoom !== next) {
      camera.zoom = next
      camera.updateProjectionMatrix()
    }
  }
  rifle.visible = false
  return {
    impact,
    update(dt, state, visible, recoil, draw) {
      rifle.visible = visible
      setZoom(visible ? THREE.MathUtils.damp(zoom, state.aiming ? 1 : 0, 19, dt) : 0)
      if (!visible) return
      drawAmmo(state.ammo)
      const loading = Math.sin(Math.PI * state.reload / 1.8)
      const x = (1 - zoom) * Math.min(0.257, 0.245 * camera.aspect)
      rifle.position.set(x, -0.222 + zoom * 0.074 - draw * 0.45 - loading * 0.04, -0.595 + 0.055 * recoil)
      rifle.rotation.set(0.105 * (1 - zoom) + recoil * 0.08, (1 - zoom) * 0.19, -0.047 * (1 - zoom) - loading * 0.64)
      cell.position.set(-loading * 0.14, -loading * 0.21, loading * 0.08)
      beam.visible = flash.visible = recoil > 0.42
      if (beam.visible) {
        rifle.worldToLocal(end.copy(impact))
        axis.subVectors(end, flash.position)
        beam.position.lerpVectors(end, flash.position, 0.5)
        beam.scale.y = axis.length()
        beam.quaternion.setFromUnitVectors(up, axis.normalize())
      }
      beam.material.opacity = recoil
      flash.scale.setScalar(recoil * 0.32)
    },
    dispose() {
      setZoom(0)
      const resources = new Set([metal, screen, flashMap])
      rifle.traverse(object => {
        if (object.isMesh) resources.add(object.geometry)
        if (object.material) resources.add(object.material)
      })
      resources.forEach(resource => resource.dispose())
      rifle.removeFromParent()
    },
  }
}
