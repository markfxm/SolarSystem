import * as THREE from 'three'

// Seeded detail keeps the same site stable across frame updates and revisits.
export function seededRandom(seed = 71) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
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
  const random = seededRandom(31)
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
