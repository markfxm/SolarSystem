import { reactive, shallowReactive } from 'vue'
import { createSurfaceGame } from '../createSurfaceGame.js'
import { landingPosition } from '../core/coordinates.js'

// Keep Three.js objects outside Vue's reactivity. Only copy the values used by the HUD.
export function createGameView(renderer, world, coords) {
  const hud = shallowReactive({
    world, controlMode: 'ui', enemyNotice: '', playerYaw: 0, explorationPath: [],
    playerPos: reactive({}), landerPos: reactive({}), signalPos: reactive({}),
    combat: reactive({}), vehicle: reactive({}), mission: reactive({}), baseMarker: reactive({}),
  })
  const surface = createSurfaceGame(renderer, world, {
    ...(coords ? landingPosition(world, coords) : {}),
    onControlModeChange(mode) { hud.controlMode = mode },
  })

  function syncHud() {
    hud.enemyNotice = surface.getEnemyNotice()
    hud.playerYaw = surface.getPlayerYaw()
    hud.explorationPath = surface.getExplorationPath()
    Object.assign(hud.combat, surface.getCombatState() || { dead: false })
    Object.assign(hud.vehicle, surface.getVehicleState())
    Object.assign(hud.mission, surface.getMissionState())
    Object.assign(hud.baseMarker, surface.getBaseMarker())
    Object.assign(hud.signalPos, surface.getSignalPosition())
    Object.assign(hud.landerPos, surface.getLanderPosition())
    Object.assign(hud.playerPos, surface.getPlayerPosition())
  }

  syncHud()
  window.addEventListener('keydown', surface.onKeyDown)
  window.addEventListener('keyup', surface.onKeyUp)
  return {
    surface, hud,
    update(delta) {
      surface.update(delta)
      syncHud()
    },
    dispose() {
      window.removeEventListener('keydown', surface.onKeyDown)
      window.removeEventListener('keyup', surface.onKeyUp)
      surface.dispose()
    },
  }
}
