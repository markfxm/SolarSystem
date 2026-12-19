import { createMarsTerrain } from './Terrain.js'
import { createMarsExpedition } from './Expedition.js'
import { createMarsMissionDefinitions, BASE_RANGE } from './missions.js'
import { createBasaltCrawler } from './BasaltCrawler.js'

export const marsWorld = {
  id: 'mars',
  radius: 3389500,
  skyColor: '#8a4b38',
  latitude: 18.65,
  longitude: 226.2,
  gravity: 3.71,
  temperature: '−52°C',
  chunkSize: 400,
  spawnOffset: { x: 10, z: 0 },
  supplyRange: BASE_RANGE,
  images: { exploration: '/mars/exploration.jpg', survival: '/mars/survival.jpg' },
  createTerrain: createMarsTerrain,
  createExpedition: createMarsExpedition,
  createMissions: createMarsMissionDefinitions,
  createEnemy({ scene, x, z, rockMaterial, ground, collision, onDamage }) {
    return createBasaltCrawler(scene, x + 4, z - 50, rockMaterial, ground, collision, onDamage, this.gravity)
  },
}
