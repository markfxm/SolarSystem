import test from 'node:test'
import assert from 'node:assert/strict'
import { createControls } from '../game/core/Controls.js'
import { createMission } from '../game/core/Mission.js'
import { createMarsMissionDefinitions } from '../game/worlds/mars/missions.js'

function setup() {
  const doc = new EventTarget(), win = new EventTarget(), modes = []
  doc.hidden = false
  doc.hasFocus = () => true
  const element = { requestPointerLock() { doc.pointerLockElement = element; change() } }
  const change = () => doc.dispatchEvent(new Event('pointerlockchange'))
  doc.exitPointerLock = () => { doc.pointerLockElement = null; change() }
  const controls = createControls(element, mode => modes.push(mode), doc, win)
  return { doc, win, controls, modes, element, change }
}

test('exploration starts immediately, with UI and pause independently resumable', () => {
  const { controls, modes } = setup()
  assert.equal(controls.mode, 'ui')
  controls.requestExplore()
  controls.enterUi()
  controls.requestExplore()
  controls.pause()
  controls.enterUi()
  controls.requestExplore()
  assert.deepEqual(modes, ['explore', 'ui', 'explore', 'paused', 'explore'])
  controls.dispose()
})

test('only survival locks the cursor and a browser unlock pauses play', () => {
  const { controls, element, doc, win, modes } = setup()
  controls.requestExplore(true)
  assert.equal(doc.pointerLockElement, element)
  controls.enterUi()
  assert.equal(doc.pointerLockElement, null)
  assert.equal(controls.mode, 'ui')
  controls.requestExplore(true)
  doc.exitPointerLock()
  assert.equal(controls.mode, 'paused')
  controls.requestExplore(true)
  win.dispatchEvent(new Event('blur'))
  assert.equal(doc.pointerLockElement, null)
  controls.requestExplore()
  assert.equal(doc.pointerLockElement, null)
  assert.deepEqual(modes, ['explore', 'ui', 'explore', 'paused', 'explore', 'paused', 'explore'])
  controls.dispose()
})

test('unlocking immediately after a successful request still pauses before the first lock event', async () => {
  const { controls, doc, element, change } = setup()
  element.requestPointerLock = async () => { doc.pointerLockElement = element }
  controls.requestExplore(true)
  await Promise.resolve()
  doc.pointerLockElement = null
  change()
  assert.equal(controls.mode, 'paused')
  controls.dispose()
})

test('a late pointer lock cannot capture a pause menu or outlive the surface', async () => {
  const { controls, element, doc, change } = setup()
  let resolve
  element.requestPointerLock = () => new Promise(done => { resolve = done })
  controls.requestExplore(true)
  controls.pause()
  doc.pointerLockElement = element
  change()
  assert.equal(doc.pointerLockElement, null)
  resolve()
  controls.requestExplore(true)
  controls.dispose()
  doc.pointerLockElement = element
  resolve()
  await Promise.resolve()
  assert.equal(doc.pointerLockElement, null)
  assert.equal(controls.mode, 'paused')
})

test('denied pointer lock keeps survival playable and retries on resume', async () => {
  const { controls, doc, element } = setup()
  const request = element.requestPointerLock
  element.requestPointerLock = () => Promise.reject(new Error('denied'))
  controls.requestExplore(true)
  await Promise.resolve()
  assert.equal(controls.mode, 'explore')
  controls.pause()
  element.requestPointerLock = request
  controls.requestExplore(true)
  assert.equal(doc.pointerLockElement, element)
  controls.dispose()
  assert.equal(doc.pointerLockElement, null)
})

test('focus loss and a hidden tab pause exploration until an explicit resume', () => {
  const { controls, doc, win } = setup()
  controls.requestExplore()
  win.dispatchEvent(new Event('blur'))
  doc.hasFocus = () => false
  controls.requestExplore()
  assert.equal(controls.mode, 'paused')
  doc.hasFocus = () => true
  controls.requestExplore()
  assert.equal(controls.mode, 'explore')
  doc.hidden = true
  doc.dispatchEvent(new Event('visibilitychange'))
  controls.requestExplore()
  assert.equal(controls.mode, 'paused')
  doc.hidden = false
  doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(controls.mode, 'paused')
  controls.requestExplore()
  controls.dispose()
  controls.requestExplore()
  assert.equal(controls.mode, 'paused')
})

test('scan advances in UI, freezes in paused and resumes preserved progress', () => {
  const f = setup()
  const position = { x: 0, z: 0 }
  const mission = createMission(createMarsMissionDefinitions([
    { id: 'signal01', position }, { id: 'signal02', position: { x: 100, z: 100 } },
  ], { x: 50, z: 50 }))
  const tick = delta => mission.update(delta, position, f.controls.mode !== 'paused')
  f.controls.requestExplore(); tick(0); mission.interact(position); tick(1)
  f.controls.enterUi(); tick(1)
  assert.equal(mission.state.progress, 2 / 3)
  assert.equal(mission.state.paused, false)
  f.controls.pause(); tick(10)
  assert.equal(mission.state.progress, 2 / 3)
  assert.equal(mission.state.paused, true)
  f.controls.requestExplore(); tick(1)
  assert.equal(mission.state.stage, 'return')
  f.controls.dispose()
})
