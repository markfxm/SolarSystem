import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { marsWorld } from '../game/worlds/mars/index.js'
import { createBasaltCrawler } from '../game/worlds/mars/BasaltCrawler.js'
import { createPlayerCollision } from '../game/core/PlayerCollision.js'

function encounter(t) {
  const scene = new THREE.Scene()
  const stone = new THREE.MeshStandardMaterial()
  const damage = []
  const collision = createPlayerCollision()
  const crawler = createBasaltCrawler(scene, 0, 0, stone, () => 0, collision, amount => damage.push(amount), marsWorld.gravity)
  const player = new THREE.Vector3(0, 1.7, 7)
  const root = scene.getObjectByName('Basalt Crawler')
  function until(state, onFoot = true) {
    for (let frame = 0; frame < 360 && crawler.state !== state; frame++) {
      crawler.update(1 / 60, player, onFoot)
    }
    assert.equal(crawler.state, state)
  }
  t.after(() => {
    let released = false
    stone.addEventListener('dispose', () => { released = true })
    crawler.dispose()
    assert.equal(released, false)
    assert.equal(scene.children.length, 0)
    stone.dispose()
  })
  return { crawler, root, player, until, damage, collision }
}

test('a crawler wakes, closes the gap, telegraphs a strike and knocks back once', t => {
  const { crawler, root, player, until, damage } = encounter(t)
  crawler.update(0.1, player, false)
  assert.equal(crawler.state, 'dormant')
  until('sensing')
  until('waking')
  until('chasing')
  until('warning')
  assert.ok(root.position.z > 3.9)
  assert.equal(crawler.notice, 'crawler_dodge')
  crawler.update(0.25, player, true)
  assert.equal(player.z, 7)
  until('pouncing')
  until('clawing')
  assert.deepEqual(damage, [])
  assert.equal(player.z, 7)
  until('recovering')
  assert.deepEqual(damage, [15])
  assert.ok(player.z > 8 && player.z < 9)
  assert.equal(crawler.notice, 'crawler_hit')
  until('returning', false)
  until('dormant', false)
  assert.ok(root.position.length() < 0.05)
})

test('a sidestep after the warning dodges the locked pounce and leaving resets the encounter', t => {
  const { crawler, player, until, damage } = encounter(t)
  until('warning')
  player.x += 3
  until('recovering')
  assert.equal(crawler.notice, '')
  assert.deepEqual(damage, [])
  assert.equal(player.z, 7)
  player.z = 21
  until('returning')
  until('dormant')
})

test('stepping out of reach after the leap still dodges the claw', t => {
  const { player, until, damage } = encounter(t)
  until('clawing')
  player.z += 1
  until('recovering')
  assert.deepEqual(damage, [])
  assert.equal(player.z, 8)
})

test('a lethal hit removes the dormant collider and leaves inert fragments for one second after landing', t => {
  const { crawler, root, damage, player, collision } = encounter(t)
  assert.equal(collision.isClear(root.position), false)
  crawler.takeDamage(120)
  assert.equal(crawler.state, 'dead')
  assert.equal(root.parent, null)
  assert.equal(collision.isClear(root.position), true)
  const burst = crawler.debrisGroup
  assert.equal(burst.children[0].count, 20)
  crawler.takeDamage(20)
  assert.equal(crawler.debrisGroup, burst)
  crawler.update(1, player, true)
  assert.ok(burst.parent)
  crawler.shiftOrigin(5, 4)
  assert.equal(burst.position.x, -5)
  crawler.update(1, player, true)
  assert.equal(burst.parent, null)
  assert.deepEqual(damage, [])
})
