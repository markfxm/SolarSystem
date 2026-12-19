import * as THREE from 'three'
import { createRockGeometry } from '../graphics/SurfaceAssets.js'

// Positions are relative to the impact, so the entire burst can follow a rebased origin.
export function createDebris(scene, point, rockMaterial, ground, gravity, shatter = false) {
  const count = shatter ? 20 : 7
  const group = new THREE.Group()
  group.name = shatter ? 'Basalt fragments' : 'Impact chips'
  group.position.copy(point)
  scene.add(group)
  const rocks = new THREE.InstancedMesh(createRockGeometry(1, 8), rockMaterial, count)
  rocks.castShadow = rocks.receiveShadow = true
  rocks.frustumCulled = false
  group.add(rocks)
  // Fade the dust toward the edges of the cloud, even when viewed from above.
  const dust = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { opacity: { value: 0.4 } },
    vertexShader: `
      varying float density;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        density = max(0.0, dot(normalize(normalMatrix * normal), normalize(-p.xyz)));
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying float density;
      uniform float opacity;
      void main() {
        gl_FragColor = vec4(0.62, 0.22, 0.09, opacity * density * density);
        #include <colorspace_fragment>
      }`,
  }))
  group.add(dust)
  const pieces = []
  for (let i = 0; i < count; i++) {
    const angle = i * 2.4
    const size = shatter ? 0.07 + Math.random() * 0.18 : 0.014 + Math.random() * 0.031
    const body = new THREE.Object3D()
    const speed = 0.5 + Math.random() * 1.5
    const velocity = new THREE.Vector3(Math.sin(angle) * speed, Math.random() * 0.6, Math.cos(angle) * speed)
    if (shatter) body.position.set(velocity.x * 0.34, Math.random() * 0.32, velocity.z * 0.34)
    body.rotation.set(angle, angle * 2, angle * 3)
    body.scale.set(size * 1.25, size, size)
    body.updateMatrix()
    rocks.setMatrixAt(i, body.matrix)
    pieces.push({ body, velocity, size, landed: false })
  }
  let age = 0, remaining = count, lastLanding = 0
  return {
    group,
    update(delta) {
      const start = age
      age += delta
      if (!shatter && age >= 0.45) return true
      dust.scale.setScalar((shatter ? 1 : 0.23) * (0.3 + age * 2))
      dust.scale.y *= 0.45
      dust.material.uniforms.opacity.value = Math.max(0, 0.4 - age * 0.75)
      dust.visible = age < 0.54
      if (!remaining) return age - lastLanding >= 1
      for (const [i, piece] of pieces.entries()) {
        if (piece.landed) continue
        const { body, velocity, size } = piece
        const p = body.position
        // A long frame may include both flight and time on the ground.
        for (let t = start; t < age; t += 1 / 60) {
          const dt = Math.min(age - t, 1 / 60)
          p.addScaledVector(velocity, dt)
          p.y -= 0.5 * gravity * dt * dt
          velocity.y -= gravity * dt
          body.rotation.x += dt * (4 + i * 0.2)
          body.rotation.z += dt * 5
          const floor = ground(group.position.x + p.x, group.position.z + p.z) - group.position.y + size * 0.45
          if (p.y <= floor && velocity.y < 0) {
            p.y = floor
            piece.landed = true
            remaining--
            lastLanding = Math.max(lastLanding, t + dt)
            break
          }
        }
        body.updateMatrix()
        rocks.setMatrixAt(i, body.matrix)
      }
      rocks.instanceMatrix.needsUpdate = true
      return !remaining && age - lastLanding >= 1
    },
    dispose() {
      rocks.dispose()
      rocks.geometry.dispose()
      dust.geometry.dispose()
      dust.material.dispose()
      group.removeFromParent()
    },
  }
}
