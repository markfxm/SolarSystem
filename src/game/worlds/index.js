import { marsWorld } from './mars/index.js'

// Only worlds with a playable surface offer a landing action.
export const gameWorlds = [marsWorld]

export function getGameWorld(planetId) {
  return gameWorlds.find(world => world.id === planetId)
}
