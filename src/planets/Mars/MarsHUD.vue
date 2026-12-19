<script setup>
import { ref, onUnmounted, computed, watch } from 'vue';
import LanguagePanel from '../../components/LanguagePanel.vue'
import { createMinimapTrailCache, strokeMinimapTrail } from './MarsMinimapTrail.js'

const props = defineProps({
  isVisible: Boolean,
  vehicle: { type: Object, default: () => ({ mode: 'ON_FOOT', speed: 0, canEnter: false }) },
  controlMode: { type: String, default: 'ui' },
  crawlerNotice: { type: String, default: '' },
  combat: { type: Object, default: () => ({}) },
  baseMarker: { type: Object, default: () => ({ visible: false }) },
  mission: { type: Object, default: () => ({ stage: 'approach', progress: 0 }) },
  signalPos: { type: Object, default: () => ({ x: 80, z: -180 }) },
  planetId: String,
  planetName: String,
  playerPos: {
    type: Object,
    default: () => ({ x: 0, y: 0, z: 0 })
  },
  playerYaw: {
    type: Number,
    default: 0
  },
  explorationPath: {
    type: Array,
    default: () => []
  },
  landerPos: {
    type: Object,
    default: () => ({ x: 0, z: -10 })
  }
})

import { t } from '../../utils/i18n'

const emit = defineEmits(['exit', 'clear-path', 'continue', 'open-ui', 'respawn'])

const isExpanded = ref(false)
const miniMapVisible = ref(true)
const choosingMode = ref(true)
const selectedMode = ref('exploration')
const survival = computed(() => selectedMode.value === 'survival')
const rifle = computed(() => props.combat.weapon === 'rifle')
const lifeTime = computed(() => {
  const seconds = props.combat.seconds || 0
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':')
})
watch(() => props.controlMode, mode => {
  if (mode === 'explore') {
    isExpanded.value = false
    choosingMode.value = false
  }
})
watch(() => props.isVisible, () => {
  choosingMode.value = true
  selectedMode.value = 'exploration'
  isExpanded.value = false
  miniMapVisible.value = true
  mapOffset.x = 0; mapOffset.z = 0
  waypoint = null
  mapDrag = null
})
const showCompletionNotice = ref(false)
watch(() => props.mission.completedCount, (count, _previous, onCleanup) => {
  showCompletionNotice.value = count > 0
  if (!showCompletionNotice.value) return
  const timeout = window.setTimeout(() => { showCompletionNotice.value = false }, 5000)
  onCleanup(() => window.clearTimeout(timeout))
}, { immediate: true })
const returning = computed(() => ['return', 'upload'].includes(props.mission.stage))
const target = computed(() => props.mission.activeTarget?.position || props.signalPos)
const signalLabel = computed(() => props.mission.signalLabel ? t(props.mission.signalLabel) : '')
const scanPrompt = computed(() => props.mission.scanTarget ? t(props.mission.scanTarget.prompt, { signal: signalLabel.value }) : '')
const interactionPrompt = computed(() => props.mission.activeTarget ? t(props.mission.activeTarget.prompt, { signal: signalLabel.value }) : '')
const targetLabel = computed(() => returning.value ? t('mars.base_terminal') : signalLabel.value)
const objective = computed(() => {
  if (['ready', 'upload'].includes(props.mission.stage)) return interactionPrompt.value
  const key = { approach: 'investigate_target', scanning: 'scanning_target', return: 'return_base', complete: 'mission_complete_number' }[props.mission.stage] || 'investigate_target'
  return t('mars.' + key, { signal: signalLabel.value, number: props.mission.number })
})
const targetDistance = computed(() => {
  const dx = target.value.x - props.playerPos.x
  const dz = target.value.z - props.playerPos.z
  return Math.round(Math.sqrt(dx * dx + dz * dz))
})
const handleMapKey = (event) => {
  if (!props.isVisible || choosingMode.value || props.combat.dead || event.repeat || event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return
  if (event.key.toLowerCase() === 'm') {
    if (isExpanded.value) toggleExpand()
    else miniMapVisible.value = !miniMapVisible.value
  }
  if (event.key.toLowerCase() === 'f') toggleExpand()
}
window.addEventListener('keydown', handleMapKey)

const MARS_RADIUS = 3389500; // meters
const DEG_PER_METER = 180 / (Math.PI * MARS_RADIUS);
const BASE_LAT = 18.65;
const BASE_LON = 226.2;

const currentLat = computed(() => {
  // In our engine, -Z is North
  const lat = BASE_LAT + (-props.playerPos.z * DEG_PER_METER);
  const suffix = lat >= 0 ? 'N' : 'S';
  return `${Math.abs(lat).toFixed(4)}° ${suffix}`;
})

const currentLon = computed(() => {
  // X is East
  const lon = (BASE_LON + (props.playerPos.x * DEG_PER_METER) + 360) % 360;
  return `${lon.toFixed(4)}° E`;
})

const zoomLevel = ref(0.4) // Base zoom
const canvasRef = ref(null)
const mapOffset = { x: 0, z: 0 }
let mapDrag = null
let waypoint = null
function mapPointerDown(event) {
  if (!isExpanded.value || event.button !== 0) return
  event.currentTarget.setPointerCapture(event.pointerId)
  mapDrag = { x: event.clientX, y: event.clientY, moved: false }
}
function mapPointerMove(event) {
  if (!mapDrag) return
  const rect = canvasRef.value.getBoundingClientRect()
  const dx = event.clientX - mapDrag.x, dy = event.clientY - mapDrag.y
  if (!mapDrag.moved && (dx * dx + dy * dy) < 16) return
  mapDrag.moved = true
  mapOffset.x -= dx * EXPANDED_MAP_SIZE / rect.width / zoomLevel.value
  mapOffset.z -= dy * EXPANDED_MAP_SIZE / rect.height / zoomLevel.value
  mapDrag.x = event.clientX; mapDrag.y = event.clientY
  drawMap(true)
}
function mapPointerUp(event) {
  if (!mapDrag) return
  if (!mapDrag.moved) {
    const rect = canvasRef.value.getBoundingClientRect()
    waypoint = {
      x: props.playerPos.x + mapOffset.x + ((event.clientX - rect.left) / rect.width - 0.5) * EXPANDED_MAP_SIZE / zoomLevel.value,
      z: props.playerPos.z + mapOffset.z + ((event.clientY - rect.top) / rect.height - 0.5) * EXPANDED_MAP_SIZE / zoomLevel.value,
    }
  }
  mapDrag = null
  drawMap(true)
}

// i18n Caching: Pre-translate static labels to avoid lookup overhead in the 60fps loop
const labels = computed(() => ({
  start: t('mars.start'),
  north: t('mars.north'),
  south: t('mars.south'),
  west: t('mars.west'),
  east: t('mars.east'),
  location: t('mars.location'),
  lat: t('mars.lat'),
  lon: t('mars.lon'),
  resetPath: t('mars.reset_path'),
  mapHintExpanded: t('mars.map_hint_expanded'),
  mapHintCollapsed: t(survival.value && props.controlMode === 'explore' ? 'mars.map_hint_key' : 'mars.map_hint_collapsed')
}))

const MAP_SIZE = 220
const EXPANDED_MAP_SIZE = 500

const toggleExpand = () => {
  isExpanded.value = !isExpanded.value
  if (props.controlMode === 'paused') return
  if (isExpanded.value) emit('open-ui')
  else emit('continue')
}

const handleWheel = (e) => {
  if (!isExpanded.value) return
  const delta = e.deltaY > 0 ? 0.9 : 1.1
  zoomLevel.value = Math.max(0.1, Math.min(10, zoomLevel.value * delta))
}

// Cache canvas context at component level to avoid redundant lookups in the 60fps loop
let cachedCtx = null;
const getTrail = createMinimapTrailCache()
watch(canvasRef, () => { cachedCtx = null; if (canvasRef.value) drawMap(true) }, { flush: 'post' })

// Performance Optimization: Track last state to skip redundant draws when stationary
const lastState = {
  px: 0,
  pz: 0,
  yaw: 0,
  zoom: 1,
  expanded: false,
  trail: null
}

const drawMap = (force = false) => {
  const canvas = canvasRef.value
  if (!canvas) return
  if (!cachedCtx) cachedCtx = canvas.getContext('2d', { alpha: true });
  const ctx = cachedCtx;

  const tgt = target.value
  const tgtLabel = targetLabel.value
  const lbls = labels.value

  const expanded = isExpanded.value;
  const size = expanded ? EXPANDED_MAP_SIZE : MAP_SIZE
  const zoom = zoomLevel.value
  const trail = getTrail(props.explorationPath, expanded, zoom)
  const px = (props.playerPos?.x ?? 0) + (expanded ? mapOffset.x : 0)
  const pz = (props.playerPos?.z ?? 0) + (expanded ? mapOffset.z : 0)
  const pyaw = props.playerYaw
  const lx = props.landerPos?.x ?? 0
  const lz = props.landerPos?.z ?? 0

  // Compare movement to the last painted frame so small changes accumulate.
  if (!force &&
      lastState.targetX === tgt.x &&
      lastState.targetZ === tgt.z &&
      lastState.targetLabel === tgtLabel &&
      lastState.labels === lbls &&
      Math.abs(lastState.px - px) < 0.05 &&
      Math.abs(lastState.pz - pz) < 0.05 &&
      Math.abs(lastState.yaw - pyaw) < 0.005 &&
      lastState.zoom === zoom &&
      lastState.expanded === expanded &&
      lastState.trail === trail) {
    return
  }

  // Update last state
  lastState.targetX = tgt.x
  lastState.targetZ = tgt.z
  lastState.targetLabel = tgtLabel
  lastState.labels = lbls
  lastState.px = px
  lastState.pz = pz
  lastState.yaw = pyaw
  lastState.zoom = zoom
  lastState.expanded = expanded
  lastState.trail = trail

  // Ensure canvas dimensions match the internal size (Fixes rectangle bug on first load)
  if (canvas.width !== size || canvas.height !== size) {
    canvas.width = size
    canvas.height = size
    // Reset context on resize (using consistent alpha option)
    cachedCtx = canvas.getContext('2d', { alpha: true });
  }

  ctx.clearRect(0, 0, size, size)

  // Background
  ctx.fillStyle = 'rgba(0, 20, 40, 0.6)'
  ctx.fillRect(0, 0, size, size)

  // Grid
  ctx.strokeStyle = 'rgba(0, 163, 255, 0.2)'
  ctx.lineWidth = 1
  const gridSize = 50 * zoom
  const offsetX = ((-px * zoom) % gridSize + gridSize) % gridSize
  const offsetZ = ((-pz * zoom) % gridSize + gridSize) % gridSize

  ctx.beginPath()
  for (let x = offsetX; x < size; x += gridSize) {
    ctx.moveTo(x, 0)
    ctx.lineTo(x, size)
  }
  for (let y = offsetZ; y < size; y += gridSize) {
    ctx.moveTo(0, y)
    ctx.lineTo(size, y)
  }
  ctx.stroke()

  const centerX = size / 2
  const centerY = size / 2

  strokeMinimapTrail(ctx, trail, centerX, centerY, px, pz)

  // Draw Start (Lander) - inline worldToMap logic
  const startPosMX = centerX + (lx - px) * zoom
  const startPosMY = centerY + (lz - pz) * zoom
  ctx.fillStyle = '#ff0000'
  ctx.beginPath()
  ctx.arc(startPosMX, startPosMY, 4, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.font = '10px Arial'
  ctx.textAlign = 'left'
  ctx.fillText(lbls.start, startPosMX + 6, startPosMY + 4)

  const signalX = Math.max(18, Math.min(size - 18, centerX + (tgt.x - px) * zoom))
  const signalY = Math.max(25, Math.min(size - 25, centerY + (tgt.z - pz) * zoom))
  ctx.strokeStyle = '#91dcff'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(signalX, signalY, 6, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillText(tgtLabel, Math.min(size - 65, signalX + 10), signalY - 10)

  // Draw Player Marker (Always at center because we are centering on player)
  ctx.save()
  ctx.translate(centerX + (props.playerPos.x - px) * zoom, centerY + (props.playerPos.z - pz) * zoom)
  ctx.rotate(-props.playerYaw) // North is up, so we rotate the marker by yaw

  ctx.fillStyle = '#00A3FF'
  ctx.beginPath()
  ctx.moveTo(0, -8)
  ctx.lineTo(-6, 6)
  ctx.lineTo(6, 6)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
  if (waypoint) {
    ctx.strokeStyle = '#ffdf80'
    ctx.beginPath()
    ctx.arc(centerX + (waypoint.x - px) * zoom, centerY + (waypoint.z - pz) * zoom, 5, 0, Math.PI * 2)
    ctx.stroke()
  }

  // Labels
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)'
  ctx.font = '10px monospace'
  ctx.textAlign = 'center'

  // N S W E
  ctx.fillText(lbls.north, centerX, 15)
  ctx.fillText(lbls.south, centerX, size - 10)
  ctx.fillText(lbls.west, 10, centerY + 4)
  ctx.fillText(lbls.east, size - 15, centerY + 4)

  if (expanded) {
    const dx = props.playerPos.x - lx
    const dz = props.playerPos.z - lz
    const dist = Math.sqrt(dx * dx + dz * dz).toFixed(1)
    ctx.textAlign = 'left'
    // Dynamic translation: still involves lookup but only when expanded and once per frame
    ctx.fillText(t('mars.dist_start', { dist }), 10, size - 25)
  }
}

let animationFrame
const loop = () => {
  drawMap()
  animationFrame = requestAnimationFrame(loop)
}

const startLoop = () => {
  if (!animationFrame) {
    loop()
  }
}

const stopLoop = () => {
  if (animationFrame) {
    cancelAnimationFrame(animationFrame)
    animationFrame = null
  }
}

// Optimization: Start/Stop rendering loop based on visibility to save CPU/GPU when idle
watch(() => props.isVisible, (visible) => {
  if (visible) startLoop()
  else stopLoop()
}, { immediate: true })

onUnmounted(() => {
  stopLoop()
  window.removeEventListener('keydown', handleMapKey)
})
</script>

<template>
  <Transition name="fade">
    <div v-if="isVisible" class="planet-surface-hud">
      <div v-if="choosingMode" class="control-overlay">
        <section class="control-panel" role="dialog" aria-modal="true" aria-labelledby="mars-mode-heading">
          <h2 id="mars-mode-heading">{{ t('mars.choose_mode') }}</h2>
          <div class="mode-options">
            <label v-for="mode in ['exploration', 'survival']" :key="mode" class="mode-option" :class="mode">
              <img :src="'/mars/' + mode + '.jpg'" alt="">
              <span class="mode-name">
                <input type="radio" name="mars-mode" :value="mode" v-model="selectedMode">
                {{ t('mars.' + mode) }}
              </span>
              <span class="mode-description">{{ t('mars.' + mode + '_desc') }}</span>
            </label>
          </div>
          <details>
            <summary>{{ t('mars.control_help') }}</summary>
            <p>{{ t('mars.control_details', { mouse: t(survival ? 'mars.mouse_locked' : 'mars.mouse_free') }) }}</p>
            <p v-if="survival">{{ t('mars.survival_help') }}</p>
          </details>
          <details><summary>{{ t('mars.settings') }}</summary><LanguagePanel /></details>
          <div class="action-row">
            <button class="continue-button" @click="emit('continue', selectedMode)">{{ t(selectedMode === 'survival' ? 'mars.start_survival' : 'mars.start_exploring') }}</button>
            <button @click="emit('exit')">{{ t('mars.return_orbit') }}</button>
          </div>
        </section>
      </div>
      <div v-else-if="survival && combat.dead" class="control-overlay lost-overlay">
        <section class="control-panel lost-panel" role="dialog" aria-modal="true" aria-labelledby="lost-title">
          <h2 id="lost-title">{{ t('mars.lost') }}</h2>
          <p>{{ t('mars.offline') }}</p>
          <dl>
            <div><dt>{{ t('mars.life_time') }}</dt><dd>{{ lifeTime }}</dd></div>
            <div><dt>{{ t('mars.travelled') }}</dt><dd>{{ combat.metres }} m</dd></div>
            <div><dt>{{ t('mars.kills') }}</dt><dd>{{ combat.kills }}</dd></div>
          </dl>
          <div class="action-row">
            <button class="continue-button" @click="emit('respawn')">{{ t('mars.respawn') }}</button>
            <button @click="emit('exit')">{{ t('mars.return_orbit') }}</button>
          </div>
        </section>
      </div>
      <template v-else>
      <div v-if="survival" class="damage-vignette" :style="{ opacity: combat.damageFlash }"></div>
      <!-- Location Drawer Overlay (Positioned below Zodiac button) -->
      <div class="location-drawer-container">
        <div class="location-panel" :class="{ 'survival-panel': survival }">
          <div v-if="!survival" class="label">{{ labels.location }}</div>
          <div class="value">{{ planetName }} · {{ t('mars.' + selectedMode) }}</div>
          <div v-if="survival" class="vitals" :class="{ critical: combat.health < 25 }">
            <div class="hp"><span>{{ t('mars.health') }}</span><progress :value="combat.health" max="100" /><b>{{ combat.health }}</b></div>
            <div class="armor"><span>{{ t('mars.armor') }}</span><progress :value="combat.armor" max="50" /><b>{{ combat.armor }}</b></div>
            <div><span>O₂</span><progress value="98" max="100" /><b>98%</b></div>
            <strong v-if="combat.health < 25">{{ t('mars.critical') }}</strong>
            <strong v-else-if="!combat.armor">{{ t('mars.armor_lost') }}</strong>
          </div>
          <div v-else class="coords">
            {{ labels.lat }}: {{ currentLat }} | {{ labels.lon }}: {{ currentLon }}
          </div>

          <section class="mission-section">
            <div class="label">{{ t('mars.mission_number', { number: mission.number }) }}</div>
            <h2>{{ objective }}</h2>
            <p v-if="!survival">{{ t('mars.mission_desc') }}</p>
            <div v-if="!survival" class="mission-status" role="status" aria-live="polite">
              <div :class="{ active: mission.stage === 'approach' }" :aria-current="mission.stage === 'approach' ? 'step' : undefined">{{ mission.stage === 'approach' ? '○' : '✓' }} {{ t('mars.reach_target', { signal: signalLabel }) }}</div>
              <div :class="{ active: ['ready', 'scanning'].includes(mission.stage) }" :aria-current="['ready', 'scanning'].includes(mission.stage) ? 'step' : undefined">{{ mission.discovered ? '✓' : '○' }} {{ scanPrompt }}</div>
              <div :class="{ active: mission.stage === 'return' }" :aria-current="mission.stage === 'return' ? 'step' : undefined">{{ ['upload', 'complete'].includes(mission.stage) ? '✓' : '○' }} {{ t('mars.return_base') }}</div>
              <div :class="{ active: mission.stage === 'upload' }" :aria-current="mission.stage === 'upload' ? 'step' : undefined">{{ mission.stage === 'complete' ? '✓' : '○' }} {{ t('mars.upload_data') }}</div>
              <p v-if="mission.discovered">{{ t(mission.discoveryKey) }}</p>
            </div>
          </section>
          <section v-if="!survival" class="suit-section">
            <div class="label">{{ t('mars.suit_status') }}</div>
            <div class="telemetry"><span>O₂</span><span>98%<meter min="0" max="100" value="98" /></span></div>
            <div class="telemetry"><span>{{ t('mars.pressure') }}</span><span>0.98 atm<meter min="0" max="1" value="0.98" /></span></div>
            <div class="telemetry"><span>{{ t('mars.radiation') }}</span><span>0.12 mSv/h<meter min="0" max="1" value="0.12" /></span></div>
            <div class="telemetry"><span>{{ t('mars.temperature') }}</span><span>−52°C</span></div>
          </section>
          <div class="target-distance">{{ returning ? t('mars.distance_base') : targetLabel }} <strong>{{ targetDistance }} m</strong></div>
          <div v-if="planetId === 'mars'" class="history-actions">
            <button class="clear-btn" @click="$emit('clear-path')">{{ labels.resetPath }}</button>
          </div>
        </div>
      </div>

      <!-- Minimap -->
      <div
        v-if="planetId === 'mars' && (miniMapVisible || isExpanded)"
        class="minimap-wrapper"
        :class="{ expanded: isExpanded }"
      >
        <div
          class="minimap-container"
          role="button"
          tabindex="0"
          :aria-label="isExpanded ? labels.mapHintExpanded : labels.mapHintCollapsed"
          :aria-expanded="isExpanded"
          @keydown.enter.self="toggleExpand"
          @keydown.space.prevent.self="toggleExpand"
          @click="!isExpanded && toggleExpand()"
          @wheel.prevent="handleWheel"
          @pointerdown="mapPointerDown"
          @pointermove="mapPointerMove"
          @pointerup="mapPointerUp"
          @pointercancel="mapDrag = null"
          @lostpointercapture="mapDrag = null"
        >
          <canvas ref="canvasRef"></canvas>
        </div>
        <div class="map-hint">{{ isExpanded ? labels.mapHintExpanded : labels.mapHintCollapsed }}</div>
        <button v-if="isExpanded" class="map-action" @click="toggleExpand">{{ t(controlMode === 'paused' ? 'mars.close_map_paused' : 'mars.close_map') }}</button>
        <button v-if="isExpanded" class="map-action" @click="emit('clear-path')">{{ labels.resetPath }}</button>
      </div>

      <div v-if="baseMarker.visible && returning" class="base-world-marker" :style="{ left: baseMarker.x + '%', top: baseMarker.y + '%' }">
        ◉ {{ t('mars.base_terminal') }}<small>{{ targetDistance }} m</small>
      </div>
      <div v-if="controlMode === 'explore'" class="crosshair" :class="{ 'rifle-sight': survival && rifle, 'shot-hit': survival && combat.hitMarker > 0 }" aria-hidden="true">·</div>
      <template v-if="survival && vehicle.mode === 'ON_FOOT' && controlMode === 'explore'">
        <section v-if="combat.scan" class="bio-readout">
          <strong>{{ t('mars.crawler') }}</strong>
          <span>{{ t('mars.threat') }}</span>
          <div>{{ t('mars.health') }} <b>{{ combat.scanHealth }} / 120</b></div>
          <div>{{ t('mars.behavior') }} <b>{{ t('mars.stages.' + combat.scan) }}</b></div>
          <div>{{ t('mars.range') }} <b>{{ combat.scanDistance }} m</b></div>
        </section>
        <section class="equipment">
          <div v-if="rifle" class="ammo" :class="{ depleted: !combat.ammo }">
            <strong>{{ combat.ammo }}</strong> / {{ combat.reserve }}
            <span>AURORA PR-7</span>
          </div>
          <progress v-if="combat.reload" :value="1.8 - combat.reload" max="1.8" :aria-label="t('mars.reload')" />
          <div class="tool-keys">
            <span :class="{ equipped: !rifle }"><kbd>1</kbd> {{ t('mars.scanner') }}</span>
            <span :class="{ equipped: rifle }"><kbd>2</kbd> PR-7</span>
          </div>
          <div class="tool-hint">{{ t(combat.reload ? 'mars.reload' : rifle ? 'mars.gun_hint' : 'mars.scanner_hint') }}</div>
        </section>
      </template>
      <div v-if="crawlerNotice && controlMode === 'explore'" class="crawler-alert" role="alert">
        {{ t('mars.' + crawlerNotice) }}
      </div>
      <div class="expedition-actions">
        <div v-if="vehicle.mode === 'IN_VEHICLE'" class="scan-feedback" role="status">
          NOMAD · {{ Math.round(Math.abs(vehicle.speed) * 3.6) }} km/h · E · {{ t('mars.vehicle_exit') }}
          <span v-if="vehicle.exitBlocked"> — {{ t('mars.vehicle_blocked') }}</span>
        </div>
        <div v-else-if="vehicle.canEnter && controlMode === 'explore'" class="scan-button">E · {{ t('mars.vehicle_enter') }}</div>
        <div v-else-if="mission.stage === 'scanning'" class="scan-feedback">
          {{ objective }} {{ Math.round(mission.progress * 100) }}% {{ mission.paused ? t('mars.paused') : '' }}
          <progress :value="mission.progress" max="1" :aria-label="objective"></progress>
        </div>
        <div v-else-if="['ready', 'upload'].includes(mission.stage) && controlMode === 'explore'" class="scan-button" :class="{ 'upload-button': mission.stage === 'upload' }">E · {{ interactionPrompt }}</div>
        <template v-else-if="survival && controlMode === 'explore'">
          <div v-if="combat.notice" class="scan-feedback" role="status">{{ t('mars.' + combat.notice) }}</div>
          <div v-else-if="combat.canSupply" class="scan-button">E · {{ t('mars.resupply') }}</div>
          <div v-else-if="rifle && !combat.ammo && !combat.reload" class="scan-button">{{ t(combat.reserve ? 'mars.reload_hint' : 'mars.empty_cells') }}</div>
        </template>
        <div v-if="showCompletionNotice" class="scan-feedback" role="status">{{ t('mars.data_uploaded') }}</div>
        <div v-if="!isExpanded && controlMode === 'explore'" class="control-hint" :class="{ 'survival-hint': survival }">{{ t('mars.controls') }}</div>
      </div>
      <section v-if="controlMode === 'paused'" class="pause-bar" :aria-label="t('mars.pause_title')">
        <span role="status">{{ t('mars.pause_title') }}</span>
        <div class="action-row">
          <button class="continue-button" @click="emit('continue')">{{ t('mars.continue') }}</button>
          <button @click="choosingMode = true">{{ t('mars.switch_mode') }}</button>
          <button @click="emit('exit')">{{ t('mars.return_orbit') }}</button>
        </div>
      </section>
      </template>
      <!-- Scanline / Sci-fi Overlay Effect -->
      <div class="scanlines"></div>
      <div class="vignette"></div>
    </div>
  </Transition>
</template>

<style scoped>
.planet-surface-hud {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 100;
  color: rgba(255, 255, 255, 0.9);
  font-family: 'Inter', 'Outfit', sans-serif;
  overflow: hidden;
}

/* Container to handle hover state for the partial-hidden panel */
.location-drawer-container {
  position: absolute;
  top: 48px; /* Directly below Zodiac toggle */
  left: 24px; /* Align to screen edge */
  pointer-events: auto; /* Allow hovering */
  display: flex;
  align-items: center;
  transition: transform 0.4s cubic-bezier(0.19, 1, 0.22, 1);
}

.location-panel {
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(12px);
  padding: 10px 18px;
  border-left: 4px solid #00A3FF; /* Thicker border */
  border-radius: 0 6px 6px 0;
  box-shadow: 10px 0 30px rgba(0, 0, 0, 0.3);
  
  /* Permanently visible */
  transform: translateX(0);
  transition: transform 0.8s cubic-bezier(0.19, 1, 0.22, 1);
}

.location-panel .label {
  font-size: 9px;
  letter-spacing: 1.5px;
  opacity: 0.6;
}

.location-panel .value {
  font-size: 16px;
  font-weight: 700;
  margin: 4px 0;
  text-transform: uppercase;
  color: #fff;
  white-space: nowrap;
}

.location-panel .coords {
  font-size: 11px;
  font-family: 'Courier New', Courier, monospace;
  opacity: 0.5;
  white-space: nowrap;
  margin-bottom: 8px;
}

.history-actions {
  margin-top: 10px;
  pointer-events: auto;
}

.clear-btn {
  background: rgba(255, 50, 50, 0.2);
  border: 1px solid rgba(255, 50, 50, 0.4);
  color: #ffaaaa;
  font-size: 10px;
  padding: 4px 8px;
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.2s;
}

.clear-btn:hover {
  background: rgba(255, 50, 50, 0.4);
}

.minimap-wrapper {
  position: absolute;
  top: 60px;
  right: 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  pointer-events: none;
  transition: all 0.4s cubic-bezier(0.19, 1, 0.22, 1);
}

.minimap-wrapper.expanded {
  top: 50%;
  right: 50%;
  transform: translate(50%, -50%);
}

.minimap-container {
  border: 2px solid rgba(0, 163, 255, 0.5);
  background: rgba(0, 0, 0, 0.8);
  border-radius: 8px;
  overflow: hidden;
  pointer-events: auto;
  cursor: pointer;
  transition: border-color 0.4s;
  box-shadow: 0 0 20px rgba(0, 0, 0, 0.5);
}

.expanded .minimap-container {
  border-color: #00A3FF;
}

.map-hint {
  font-size: 10px;
  opacity: 0.5;
  color: #fff;
  text-shadow: 0 0 4px rgba(0,0,0,0.5);
  white-space: nowrap;
}

/* Sci-fi Overlay Effects */
.scanlines {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: linear-gradient(
    rgba(18, 16, 16, 0) 50%,
    rgba(0, 0, 0, 0.1) 50%
  );
  background-size: 100% 4px;
  z-index: -1;
  opacity: 0.05;
  pointer-events: none;
}

.vignette {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: radial-gradient(circle, transparent 40%, rgba(0, 0, 0, 0.3) 100%);
  pointer-events: none;
  z-index: -1;
}

/* Animations */
/* Vue Transitions */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.5s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>

<style scoped>
.location-panel { width: 276px; padding: 22px; border-left: 3px solid #f08045; border-radius: 12px; background: rgba(19, 24, 28, .78); box-sizing: border-box; }
.location-panel .label { color: #a8c5d5; opacity: 1; font-size: 10px; letter-spacing: 1.6px; }
.location-panel .value { font-size: 19px; margin: 9px 0; }
.location-panel .coords { font-size: 10px; opacity: .8; white-space: normal; line-height: 1.7; }
.mission-section, .suit-section { border-top: 1px solid #ffffff30; margin-top: 21px; padding-top: 20px; }
h2 { font-size: 16px; font-weight: 500; margin: 12px 0 8px; color: #e4f5ff; }
.mission-section p { font-size: 12px; line-height: 1.65; color: #b7c4cc; margin: 0; }
.telemetry { display: flex; justify-content: space-between; font-size: 12px; margin-top: 16px; gap: 16px; }
.telemetry > span:last-child { width: 90px; }
meter { display: block; width: 100%; height: 7px; margin-top: 5px; }
meter::-webkit-meter-bar { background: #405566; border: 0; }
meter::-webkit-meter-optimum-value { background: #8dd9ff; }
.target-distance { display: flex; justify-content: space-between; border-top: 1px solid #ffffff30; margin-top: 20px; padding-top: 18px; font-size: 12px; }
.clear-btn { border: 0; color: #9aaebc; background: transparent; padding: 0; font-size: 10px; }
.crosshair { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); border: 1px solid #d4efffa0; border-radius: 50%; width: 34px; height: 34px; text-align: center; line-height: 30px; color: white; }
.expedition-actions { position: absolute; bottom: 32px; left: 50%; transform: translateX(-50%); text-align: center; }
.control-hint { color: #d0d9dd; font-size: 10px; letter-spacing: 1px; margin-bottom: 14px; text-shadow: 0 2px 5px #000; }
.action-row { display: flex; gap: 12px; }
.action-row button { pointer-events: auto; border: 1px solid #8196a9; border-radius: 30px; background: #172332dc; color: #edf7ff; padding: 14px 24px; font: inherit; font-size: 14px; white-space: nowrap; cursor: pointer; }
.action-row .continue-button { border-color: #8bd8ff; box-shadow: inset 0 0 18px #277ead30, 0 0 20px #0005; }
.action-row button:hover { background: #284d65; }
button:focus-visible, [role=button]:focus-visible { outline: 2px solid #a9e4ff; outline-offset: 4px; }
.minimap-container { border-width: 1px; border-radius: 14px; }
.minimap-container canvas { display: block; max-width: min(500px, 85vw); max-height: 70vh; }
@media (max-width: 700px) {
  .location-drawer-container { top: 18px; left: 12px; }
  .location-panel { width: 205px; padding: 14px; }
  .location-panel .value { font-size: 15px; }
  .mission-section, .suit-section { margin-top: 12px; padding-top: 12px; }
  .telemetry { margin-top: 10px; font-size: 11px; }
  .minimap-wrapper:not(.expanded) { top: 65px; right: 12px; }
  .minimap-wrapper:not(.expanded) canvas { width: 115px; height: 115px; }
  .map-hint { max-width: 120px; white-space: normal; text-align: center; }
  .expedition-actions { bottom: 20px; width: 95%; }
  .action-row { justify-content: center; gap: 8px; }
  .action-row button { padding: 12px 14px; font-size: 12px; }
}
@media (max-height: 600px) { .suit-section { display: none; } .location-panel { padding: 14px; } }
</style>

<style scoped>
.location-panel { max-height: calc(100vh - 120px); overflow-y: auto; }
.mission-status .active { color: #d7f5ff; background: #1b465c; border-left: 2px solid #68ccff; padding-left: 5px; }
.base-world-marker { position: absolute; transform: translate(-50%, -100%); padding: 6px 10px; border: 1px solid #68ccff; border-radius: 12px; background: #091a29d9; color: #d7f5ff; text-align: center; pointer-events: none; }
.base-world-marker small { display: block; margin-top: 3px; }
.mission-status { font-size: 12px; line-height: 1.7; color: #b8d9e5; }
.mission-status p { font-size: 12px; margin: 8px 0 0; }
.scan-feedback, .scan-button { color: #b9eeff; background: #091a29e8; border: 1px solid #68ccff; border-radius: 8px; padding: 10px 18px; margin-bottom: 10px; }
.scan-feedback progress { display: block; width: 100%; height: 5px; margin-top: 8px; accent-color: #68ccff; }
.control-overlay { position: absolute; inset: 0; display: grid; place-items: center; background: #10151c80; backdrop-filter: blur(5px); pointer-events: auto; }
.control-panel { width: min(744px, 94vw); max-height: 92vh; overflow-y: auto; box-sizing: border-box; padding: clamp(18px, 3vw, 32px); border: 1px solid #acbccc55; border-radius: 16px; background: #101920f7; box-shadow: 0 22px 80px #0006; }
.control-panel h2 { margin: 0 0 22px; font-size: clamp(20px, 3vw, 27px); letter-spacing: -.02em; font-weight: 600; }
.mode-options { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 22px; }
.mode-option { --accent: #97dafe; display: flex; flex-direction: column; cursor: pointer; border: 1px solid #48555f; background: #192630; border-radius: 10px; overflow: hidden; }
.mode-option.survival { --accent: #ffa46e; }
.mode-option:hover, .mode-option:has(:checked) { border-color: var(--accent); }
.mode-option:has(:checked) { box-shadow: 0 0 0 1px var(--accent); }
.mode-option:focus-within { outline: 2px solid white; outline-offset: 4px; }
.mode-option img { width: 100%; aspect-ratio: 2.05; object-fit: cover; }
.mode-name { display: flex; gap: 10px; align-items: center; font-size: 18px; font-weight: 600; padding: 16px 16px 7px; }
.mode-name input { margin: 0; accent-color: var(--accent); width: 17px; height: 17px; cursor: pointer; }
.mode-description { text-wrap: pretty; padding: 0 16px 17px; font-size: 13px; color: #c1cfd8; line-height: 1.55; }
.crawler-alert { position: absolute; top: 16%; left: 50%; transform: translateX(-50%); padding: 10px 16px; background: #28170deb; border: 1px solid #f79352; color: #ffcb98; border-radius: 8px; text-align: center; }
.survival-panel { background: #101921e8; border-color: #ff995c; font-variant-numeric: tabular-nums; }
.survival-panel .value { margin: 0 0 18px; font-size: 16px; }
.survival-panel .mission-section, .survival-panel .target-distance { margin-top: 14px; padding-top: 12px; }
.vitals > div { display: grid; grid-template-columns: 52px 1fr 38px; align-items: center; font-size: 12px; padding: 5px 0; }
.vitals b { text-align: right; }
.vitals progress, .equipment progress { appearance: none; width: 100%; height: 6px; border: none; border-radius: 2px; overflow: hidden; background: #364452; color: #cfdae3; }
progress::-webkit-progress-bar { background: #364452; }
progress::-webkit-progress-value { background: currentColor; }
progress::-moz-progress-bar { background: currentColor; }
.vitals .hp progress { color: #8de3b1; }
.vitals .armor progress, .equipment progress { color: #67d5ff; }
.vitals strong { display: block; color: #ffac7b; margin-top: 4px; font-size: 13px; }
.vitals.critical .hp, .vitals.critical .hp progress, .vitals.critical strong { color: #ff7062; animation: distress .85s ease-in-out infinite alternate; }
@keyframes distress { to { opacity: .56; } }
.damage-vignette { position: absolute; inset: 0; background: radial-gradient(ellipse, transparent 38%, #d7180bc9 100%); }
.rifle-sight::before {
  content: ''; position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  width: 4px; height: 4px; border-radius: 50%; background: #a6faff; box-shadow: 0 0 3px #091e25;
}
.shot-hit { color: #ffab5d; border-color: currentColor; }
.shot-hit::after { content: '×'; position: absolute; inset: 0; font-size: 28px; line-height: 32px; text-shadow: 0 1px 3px #321; }
.equipment, .bio-readout {
  position: absolute; background: #0d1a23e8; border: 1px solid #a2c7dd55; border-radius: 10px;
  padding: 14px 18px; font-size: 13px; color: #c0d6e4; font-variant-numeric: tabular-nums; pointer-events: auto;
}
.equipment { bottom: 24px; right: 24px; min-width: 200px; }
.ammo { display: flex; align-items: baseline; gap: 6px; font: 16px monospace; padding-bottom: 10px; }
.ammo strong { font-size: 32px; color: white; }
.ammo span { margin-left: auto; font-size: 12px; letter-spacing: 1px; }
.ammo.depleted strong { color: #ff9d69; }
.tool-keys { display: flex; gap: 20px; color: #afbbc1; }
.tool-keys .equipped { color: #8ae5ff; }
.tool-keys kbd { padding: 1px 5px; border: 1px solid currentColor; border-radius: 4px; }
.tool-hint { margin-top: 10px; font-size: 11px; }
.equipment progress { display: block; margin-bottom: 12px; }
.bio-readout { top: 52%; left: calc(50% + 44px); width: 192px; border-left: 3px solid #73d4ff; }
.bio-readout strong { display: block; font-size: 16px; color: #d7f6ff; margin-bottom: 4px; }
.bio-readout span { color: #ffb484; }
.bio-readout div { display: flex; justify-content: space-between; margin-top: 9px; }
.crawler-alert, .scan-feedback, .scan-button, .control-hint, .base-world-marker { pointer-events: auto; }
.survival-hint { max-width: 36vw; line-height: 1.6; }
@media (max-width: 700px) {
  .expedition-actions:has(.survival-hint) { bottom: 104px; }
  .survival-panel { width: min(205px, 54vw); }
  .survival-panel .value { white-space: normal; }
  .vitals > div { grid-template-columns: 44px 1fr 34px; }
}
.lost-overlay { background: #210b09a8; }
.lost-panel { width: min(460px, 94vw); border-top: 3px solid #fc7859; }
.lost-panel h2 { color: #ffac90; margin: 0; text-transform: uppercase; }
.lost-panel dl { border-block: 1px solid #ffffff30; padding-block: 12px; }
.lost-panel dl div { display: flex; justify-content: space-between; padding: 6px 0; font-size: 14px; }
.lost-panel dd { font-family: monospace; color: #92e2ff; }
@media (max-width: 920px) {
  .survival-hint { display: none; }
  .equipment { right: 10px; bottom: 10px; padding: 10px; min-width: 0; }
  .tool-hint { display: none; }
  .bio-readout { left: 50%; top: 55%; transform: translateX(-50%); width: 166px; padding: 10px; }
}
@media (max-width: 580px) {
  .mode-options { grid-template-columns: 1fr; gap: 12px; }
  .mode-option img { height: 94px; }
  .mode-name { font-size: 16px; padding-top: 10px; }
  .mode-description { font-size: 12px; padding-bottom: 12px; }
  .pause-bar .action-row { flex-wrap: wrap; }
  .crawler-alert { top: auto; bottom: 22%; width: 75%; }
}
.control-panel p { font-size: 13px; line-height: 1.8; white-space: pre-line; }
.control-panel details { margin: 16px 0; }
.control-panel summary { cursor: pointer; }
.control-panel .action-row { flex-wrap: wrap; margin-top: 20px; }
.map-action { pointer-events: auto; margin-top: 8px; padding: 8px 14px; color: #edf7ff; background: #172332; border: 1px solid #8196a9; border-radius: 8px; cursor: pointer; }
.expanded .minimap-container { touch-action: none; cursor: crosshair; }
.pause-bar { position: absolute; top: 16px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 12px; padding: 8px 12px; border: 1px solid #8196a9; border-radius: 12px; background: #172332ed; pointer-events: auto; }
.pause-bar > span { font-size: 12px; white-space: nowrap; color: #d7f5ff; }
.pause-bar .action-row { gap: 8px; }
.pause-bar .action-row button { padding: 8px 12px; font-size: 12px; }
@media (max-width: 700px) { .pause-bar { top: auto; bottom: 12px; max-width: calc(100vw - 24px); flex-wrap: wrap; justify-content: center; } }
</style>
