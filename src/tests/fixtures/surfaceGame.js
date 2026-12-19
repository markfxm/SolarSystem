import * as THREE from 'three'
import { createSurfaceGame } from '../../game/createSurfaceGame.js'

// Exercise the real surface, geometry, streaming, mission and collision code.
// Only browser audio, texture IO and GPU environment-map generation are stubbed.
export function createTestSurface(t, world, spawnX, spawnZ, element = new EventTarget()) {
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
  surface = createSurfaceGame(renderer, world, { spawnX, spawnZ })
  return surface
}
