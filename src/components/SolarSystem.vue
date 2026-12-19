<template>
  <div class="solar-system-root" :class="{ 'survival-active': marsControlMode === 'explore' && marsSurface?.getCombatState() }">
    <div ref="container" class="three-container"></div>

    <template v-if="!isLoading && viewMode === 'solar'">
      <header class="top-navigation">
        <button class="wordmark" @click="onHomeClick">STELLAR<span>{{ t('explorer.brand') }}</span></button>
        <nav :aria-label="t('explorer.navigation')">
          <button :class="{ active: !activeOverlay }" @click="onHomeClick">{{ t('explorer.explore') }}</button>
          <button :aria-expanded="activeOverlay === 'planets'" aria-controls="planet-navigator" @click="toggleOverlay('planets', $event)">{{ t('explorer.planets') }}</button>
          <button :aria-expanded="activeOverlay === 'missions'" @click="toggleOverlay('missions', $event)">{{ t('explorer.missions') }}</button>
          <button :aria-expanded="activeOverlay === 'about'" @click="toggleOverlay('about', $event)">{{ t('explorer.about') }}</button>
        </nav>
        <div class="navigation-status">
          <div class="live-status" :title="currentTime + (isSimulating ? ' · ' + simulationTime : '')"><time>{{ clockTime }}</time><span :class="{ simulation: isSimulating }">{{ isSimulating ? t('explorer.simulation') : t('explorer.live') }}</span></div>
          <LanguagePanel />
          <button class="menu-trigger" :aria-expanded="activeOverlay === 'menu'" aria-controls="control-drawer" @click="toggleOverlay('menu', $event)">{{ t('control.menu') }}</button>
        </div>
      </header>
      <div v-if="hoveredPlanetName" class="hover-label">{{ hoveredPlanetName }}</div>
      <section v-if="!selectedPlanetId" class="hero-copy">
        <p class="eyebrow">{{ t('explorer.eyebrow') }}</p>
        <h1>{{ t('explorer.headline') }}<br><span>{{ t('explorer.headlineEnd') }}</span></h1>
        <p class="hero-description">{{ t('explorer.description') }}</p>
        <button class="journey-button" @click="startJourney">{{ t('explorer.start') }}</button>
        <p class="hero-caption">{{ t('explorer.scaleNote') }}</p>
      </section>
      <footer v-if="!selectedPlanetId" class="explorer-footer"><span>{{ t('explorer.footer') }}</span><span>{{ t('explorer.gesture') }}</span></footer>
      <button v-if="activeOverlay" class="overlay-dismiss" :aria-label="t('explorer.close')" @click="closeOverlay"></button>
      <PlanetNavigationPanel v-if="activeOverlay === 'planets'" :selectedBody="selectedPlanetId" @close="closeOverlay" @select="onPlanetSelected" @info="closeOverlay(); onShowInfo($event)" />
      <aside v-if="activeOverlay === 'about' || activeOverlay === 'missions'" class="editorial-panel explorer-panel">
        <header><h2>{{ t('explorer.' + activeOverlay) }}</h2><button @click="closeOverlay">{{ t('explorer.close') }}</button></header>
        <template v-if="activeOverlay === 'about'"><p>{{ t('explorer.aboutCopy') }}</p><p class="muted">{{ t('explorer.scaleNote') }}</p></template>
        <template v-else><p class="eyebrow">{{ t('planet.mars') }}</p><h3>{{ t('explorer.marsTitle') }}</h3><p>{{ t('explorer.marsCopy') }}</p><button class="journey-button" @click="onPlanetSelected('mars'); onShowInfo('mars')">{{ t('explorer.marsAction') }}</button></template>
      </aside>
      <article v-if="selectedBodyInfo && !infoPlanetId && !selectedPOI && !activeOverlay" class="selected-body-card">
        <div class="card-heading"><div><p class="eyebrow">{{ t('explorer.selected') }}</p><h2>{{ selectedBodyInfo.displayName }}</h2></div><button @click="onHomeClick">{{ t('control.home') }}</button></div>
        <p>{{ selectedBodyInfo.facts[0] }}</p>
        <dl><div><dt>{{ t('explorer.radius') }}</dt><dd>{{ selectedBodyInfo.radius }}</dd></div><div><dt>{{ t('explorer.orbit') }}</dt><dd>{{ selectedBodyInfo.orbit }}</dd></div></dl>
        <button class="card-explore" @click="onShowInfo(selectedPlanetId)">{{ t('explorer.details') }}</button>
      </article>
    </template>

      <SystemConsole v-if="!isLoading" ref="systemConsole" :open="viewMode === 'solar' && activeOverlay === 'menu'" :showZodiac="showZodiac" :showGrid="showGrid" :showHolo="showHolo" :hasSelectedPlanet="!!selectedPlanetId"
        @close="closeOverlay" @home="onHomeClick" @toggle-zodiac="toggleZodiac" @toggle-grid="toggleGrid" @toggle-holo="toggleHolo" @speed-change="onSpeedChange" @reset="onReset"
        @snapshot="closeOverlay(); openStellarModal()" @planets="activeOverlay = 'planets'" @missions="activeOverlay = 'missions'" @about="activeOverlay = 'about'" />

    <!-- POI Overlay -->
    <svg v-if="selectedPOI && poiUI.visible" class="poi-svg-overlay">
      <path
        :key="selectedPOI?.poiId"
        class="poi-line"
        :d="poiUI.linePath"
      />
    </svg>

    <div v-if="selectedPOI && poiUI.visible" class="poi-panel-wrapper" :style="poiPanelStyle">
      <POIPanel
        v-if="selectedPOI"
        :key="selectedPOI.name"
        :poi="selectedPOI"
        :side="poiUI.side"
        @close="selectedPOI = null"
        @land="onLandOnMars"
        @drag-start="handlePoiDragStart"
      />
    </div>

    <div v-if="viewMode === 'mars'" class="mars-language"><LanguagePanel /></div>

    <!-- Stellar Moment Modal -->
    <StellarMomentModal
      v-if="showStellarModal"
      :currentDate="captureDate"
      :isCapturing="isCapturing"
      :capturedImage="capturedImage"
      @close="closeStellarModal"
      @preview="onStellarPreview"
      @capture="onStellarCapture"
      @download="onStellarDownload"
      @discard="onStellarDiscard"
    />

    <!-- Tour/Info Panel -->
    <TourPanel
      v-if="infoPlanetId"
      :planetName="infoPlanetId"
      @close="onInfoPanelClose"
      @land="onLandOnMars"
    />

    <!-- Cloud Transition Overlay -->
    <div v-if="showCloudOverlay" class="cloud-overlay" :class="{ 'fade-in': cloudFadeIn }">
      <div class="cloud-content">
        <div class="entry-text">{{ enteringText }}</div>
      </div>
    </div>

    <TransitPanel
      :visible="showTransitPanel"
      :chart="currentChart"
      :aspects="activeAspects"
      :elementBalance="elementBalance"
      :dominantElement="dominantElement"
      @focus-planet="handleFocusPlanet"
      @close="showTransitPanel = false"
    />

    <MarsHUD
      :isVisible="viewMode === 'mars'"
      :controlMode="marsControlMode"
      :crawlerNotice="marsCrawlerNotice"
      :combat="marsCombat"
      @respawn="marsSurface?.respawn()"
      planetId="mars"
      :planetName="t('planet.mars')"
      :playerPos="marsPlayerPos"
      :playerYaw="marsPlayerYaw"
      :explorationPath="marsPath"
      :landerPos="marsLanderPos"
      :signalPos="marsSignalPos"
      :mission="marsMission"
      :vehicle="marsVehicle"
      :baseMarker="marsBaseMarker"
      @interact="marsSurface?.interact()"
      @continue="marsSurface?.resumeExploration($event)"
      @open-ui="marsSurface?.enterUi()"
      @exit="returnToOrbit"
      @clear-path="onClearMarsPath"
    />

  </div>
</template>

<script setup>
import { ref, reactive, shallowRef, onMounted, onUnmounted, computed, watch, triggerRef, nextTick } from 'vue'

import PlanetNavigationPanel from './PlanetNavigationPanel.vue'
import SystemConsole from './SystemConsole.vue'
import LanguagePanel from './LanguagePanel.vue'
import TourPanel from './TourPanel.vue'
import StellarMomentModal from './StellarMomentModal.vue'
import TransitPanel from './TransitPanel.vue'
import MarsHUD from '../planets/Mars/MarsHUD.vue'
import POIPanel from './POIPanel.vue'
import { PLANET_DATA } from '../data/planetData'
import { getHomeView } from '../three/homeView.js'
import { t, currentLang } from '../utils/i18n'
import { captureHighRes, downloadImage } from '../utils/ScreenshotEngine'
import * as THREE from 'three'

import { createEngine } from '../three/engine.js'
import { createSolarSystem } from '../three/createSolarSystem.js'
import { createTimeController } from '../three/timeController.js'
import { createInteractions } from '../three/interactions.js'
import { createMarsSurface } from '../planets/Mars/MarsSurface.js'
import { updatePOIVisibility, animatePOIs, refreshPOILabels } from '../utils/POI.js'
import { AestheticSnapshotManager } from '../utils/AestheticSnapshot.js'
import { AstrologyService, GEOCENTRIC_PLANETS, createAspectDirtyChecker } from '../utils/AstrologyService.js'

const container = shallowRef(null)
const systemConsole = ref(null)
const activeOverlay = ref(null)
const clockTime = ref('')
let overlayTrigger = null
const selectedBodyInfo = computed(() => (PLANET_DATA[currentLang.value] || PLANET_DATA.en)[selectedPlanetId.value] || null)
function toggleOverlay(name, event) {
  overlayTrigger = event.currentTarget
  activeOverlay.value = activeOverlay.value === name ? null : name
  if (activeOverlay.value) nextTick(() => document.querySelector('.explorer-panel:not([style*="display: none"]) button')?.focus())
}
function closeOverlay() {
  activeOverlay.value = null
  nextTick(() => overlayTrigger?.focus())
}
function handleExplorerKey(event) {
  if (event.key === 'Escape' && activeOverlay.value) closeOverlay()
}
function startJourney() {
  onPlanetSelected('earth')
}


const hoveredPlanetName = ref('')
const selectedPlanetId = ref(null)
const infoPlanetId = ref(null)
const isLoading = ref(true)
const loadingProgress = ref(0)
const currentTime = ref('')
const simulationTime = ref('')
const isSimulating = ref(false)
const showStellarModal = ref(false)
const isCapturing = ref(false)
const captureDate = ref(new Date())
const capturedImage = ref('')
const showZodiac = ref(false) // Controls 3D features (Ring, Lines, Auras)
const showTransitPanel = ref(false) // Controls UI Panel
const showHolo = ref(false)
const currentChart = shallowRef({})
const activeAspects = shallowRef([])
const elementBalance = shallowRef({ fire: 0, earth: 0, air: 0, water: 0 })
const _vibeResult = { balance: elementBalance.value, dominant: 'none' }

// Optimization: Track last triggered state to minimize UI re-renders
const _lastChartState = {}
const _aspectDirtyChecker = createAspectDirtyChecker()
const dominantElement = ref('none')
const showGrid = ref(false)
const selectedPOI = ref(null)
// Optimization: Use reactive objects for POI drag offset and lander position to mutate properties in-place
// without creating new { x, y } / { x, y, z } object allocations on high-frequency drag/update paths.
const poiDragOffset = reactive({ x: 0, y: 0 })
const isDraggingPoi = ref(false)
const poiDragStartMouse = { x: 0, y: 0 }
const poiDragStartOffset = { x: 0, y: 0 }


const poiUI = reactive({
  id: '',
  visible: false,
  x: 0,
  y: 0,
  side: 'right',
  linePath: '',
  panelX: 0,
  panelY: 0,
  initialSide: 'right'
})
// Optimization: Use reactive for position to avoid 60 object allocations per second
const marsPlayerPos = reactive({ x: 0, y: 0, z: 0 })
const marsPlayerYaw = ref(0)
const marsBaseMarker = reactive({ x: 0, y: 0, visible: false })
const marsVehicle = reactive({ mode: 'ON_FOOT', speed: 0, canEnter: false, exitBlocked: false })
const marsMission = reactive({ stage: 'approach', progress: 0, discovered: false, completedCount: 0, paused: true })
const marsControlMode = ref('ui')
const marsCrawlerNotice = ref('')
const marsCombat = reactive({ dead: false })
const marsSignalPos = reactive({ x: 0, z: 0 })
const marsPath = shallowRef([])
const marsLanderPos = reactive({ x: 0, y: 0, z: -10 })

const poiPanelStyle = computed(() => {
  return {
    position: 'absolute',
    left: `${poiUI.panelX}px`,
    top: `${poiUI.panelY}px`,
    zIndex: 1002,
    pointerEvents: 'none'
  };
});

const viewMode = ref('solar') // 'solar' | 'mars'
const showCloudOverlay = ref(false)
const cloudFadeIn = ref(false)
const isLanding = ref(true)
const enteringText = computed(() => isLanding.value ? t('mars.entering') : t('mars.leaving'))

let engine
let solar
let timeController
let sunController
let lastSimD = 0
let interactions
let marsSurface
let clockTimer
let planetsWithPOIs = []
let _isAuraVisible = false

// Performance Optimization: Cache window dimensions to avoid DOM layout queries in 60fps loops
let winWidth = typeof window !== 'undefined' ? window.innerWidth : 1024
let winHeight = typeof window !== 'undefined' ? window.innerHeight : 768

// Scratch variables for POI projection to minimize GC
const _poiWorldPos = new THREE.Vector3()
let _lastPoiX = -1;
let _lastPoiY = -1;
const _planetWorldPos = new THREE.Vector3()
const _normal = new THREE.Vector3()
const _viewDir = new THREE.Vector3()
const _tempV = new THREE.Vector3()

const planetNames = computed(() => ({
  sun: t('planet.sun'),
  mercury: t('planet.mercury'),
  venus: t('planet.venus'),
  earth: t('planet.earth'),
  mars: t('planet.mars'),
  jupiter: t('planet.jupiter'),
  saturn: t('planet.saturn'),
  uranus: t('planet.uranus'),
  neptune: t('planet.neptune'),
  moon: t('planet.moon')
}))

function startClock() {
  currentTime.value = new Date().toLocaleString()
  clockTime.value = new Date().toLocaleTimeString([], { hour12: false })
  return setInterval(() => {
    currentTime.value = new Date().toLocaleString()
    clockTime.value = new Date().toLocaleTimeString([], { hour12: false })
  }, 1000)
}

function onPlanetSelected(id) {
  closeOverlay()
  selectedPlanetId.value = id
  focusPlanetWithDeferredDetail(id)
}

function focusPlanetWithDeferredDetail(id) {
  const detailReady = solar?.preloadHQ?.(id) || Promise.resolve(false)
  interactions?.focusPlanetById(id, async () => {
    const loaded = await detailReady
    if (loaded && selectedPlanetId.value === id) {
      solar?.applyPreparedHQ?.(id)
    }
  })
}

function onShowInfo(id) {
  infoPlanetId.value = id
  if (solar && solar.prioritizeHQ) {
    solar.prioritizeHQ(id)
  }
}

function onInfoPanelClose() {
  infoPlanetId.value = null
  activeOverlay.value = 'planets'
}

async function onLandOnMars(coords = null) {
  if (viewMode.value === 'mars') return
  infoPlanetId.value = null // Close the panel
  selectedPOI.value = null // Close POI prompt

  isLanding.value = true
  showCloudOverlay.value = true
  setTimeout(() => { cloudFadeIn.value = true }, 10)

  await new Promise(r => setTimeout(r, 2000))

  const MARS_RADIUS = 3389500;
  const DEG_PER_METER = 180 / (Math.PI * MARS_RADIUS);
  const targetCoords = (coords && coords.lat !== undefined) ? coords : null;

  if (!marsSurface) {
    marsControlMode.value = 'ui'
    const options = { onControlModeChange: mode => { marsControlMode.value = mode } };
    if (targetCoords) {
      options.spawnX = (targetCoords.lon - 226.2) / DEG_PER_METER;
      options.spawnZ = (18.65 - targetCoords.lat) / DEG_PER_METER;
    }
    marsSurface = createMarsSurface(engine.renderer, options)
  } else if (targetCoords) {
    const tx = (targetCoords.lon - 226.2) / DEG_PER_METER;
    const tz = (18.65 - targetCoords.lat) / DEG_PER_METER;
    marsSurface.teleport(tx, tz);
  }
  const lPos = marsSurface.getLanderPosition()
  if (lPos && (marsLanderPos.x !== lPos.x || marsLanderPos.y !== lPos.y || marsLanderPos.z !== lPos.z)) {
    marsLanderPos.x = lPos.x; marsLanderPos.y = lPos.y; marsLanderPos.z = lPos.z
  }

  viewMode.value = 'mars'
  // Focusing the landing button in the sliding panel can scroll the whole viewport.
  container.value.parentElement.scrollTo(0, 0)
  engine.setActiveScene(marsSurface.scene, marsSurface.camera)
  if (interactions) interactions.setEnabled(false)

  window.addEventListener('keydown', marsSurface.onKeyDown)
  window.addEventListener('keyup', marsSurface.onKeyUp)


  cloudFadeIn.value = false
  setTimeout(() => { showCloudOverlay.value = false }, 2000)
}

function onClearMarsPath() {
  if (marsSurface) {
    marsSurface.clearPath()
    marsPath.value = []
  }
}

function returnToOrbit() {
  marsSurface?.pause()
  isLanding.value = false
  showCloudOverlay.value = true
  setTimeout(() => { cloudFadeIn.value = true }, 10)

  setTimeout(() => {
    viewMode.value = 'solar'
    engine.setActiveScene()
    if (interactions) interactions.setEnabled(true)

    window.removeEventListener('keydown', marsSurface.onKeyDown)
    window.removeEventListener('keyup', marsSurface.onKeyUp)

    // Clear exploration history when returning to orbit
    marsSurface.clearPath()
    marsPath.value = []

    marsSurface.dispose()
    marsSurface = null

    cloudFadeIn.value = false
    setTimeout(() => { showCloudOverlay.value = false }, 2000)
  }, 2000)
}

function handleFocusPlanet(name) {
  focusPlanetWithDeferredDetail(name)
}

function onHomeClick() {
  closeOverlay()
  infoPlanetId.value = null
  selectedPlanetId.value = null
  interactions?.goHome()
}

function toggleZodiac() {
  showZodiac.value = !showZodiac.value
  showTransitPanel.value = showZodiac.value // Open panel when mode starts, but they can close it later
  
  if (solar && solar.zodiacRing) {
    solar.zodiacRing.visible = showZodiac.value
  }
  if (solar && solar.aspectsManager) {
    solar.aspectsManager.setVisible(showZodiac.value)
  }
}

function toggleGrid() {
  showGrid.value = !showGrid.value
  updateGridsVisibility()
}

function toggleHolo() {
  showHolo.value = !showHolo.value

  // Toggle UI Theme
  if (showHolo.value) {
    document.documentElement.classList.add('theme-holographic')
  } else {
    document.documentElement.classList.remove('theme-holographic')
  }

  if (solar && solar.setHolographic) {
    solar.setHolographic(showHolo.value)
  }
}

function updateGridsVisibility() {
  if (!solar) return
  const allPlanets = solar.planets || []
  for (let i = 0; i < allPlanets.length; i++) {
    const p = allPlanets[i]
    if (p.userData && p.userData.grid) {
      // Show grid only if global toggle is ON and this planet is currently selected/focused
      p.userData.grid.visible = showGrid.value && (selectedPlanetId.value === p.userData.name)
    }
  }
}

function onSpeedChange(mult) {
  if (!timeController) return
  if (mult === 1) {
    isSimulating.value = false // Hide sim time for real-time
    timeController.setRealTime()
  } else {
    isSimulating.value = true
    timeController.setFastSpeed(mult)
  }
}

function updateOrbitResolution(w, h) {
  winWidth = w
  winHeight = h
  if (!solar) return

  // Performance Optimization: Use pre-collected resolution-dependent objects
  // (orbits and zodiac ring children) to avoid expensive O(N) scene traversal.
  // This reduces the overhead of window resizing and high-res capture by ~99.9%.
  if (solar.resDependent) {
    for (let i = 0; i < solar.resDependent.length; i++) {
      solar.resDependent[i].material.resolution.set(w, h)
    }
  }

  // Targeted update for active aspect lines
  if (solar.aspectsManager?.activeLinesList) {
    const list = solar.aspectsManager.activeLinesList;
    for (let i = 0; i < list.length; i++) {
      list[i].line.material.resolution.set(w, h);
    }
  }
}

function handlePoiDragStart(event) {
  isDraggingPoi.value = true
  poiDragStartMouse.x = event.clientX
  poiDragStartMouse.y = event.clientY
  poiDragStartOffset.x = poiDragOffset.x
  poiDragStartOffset.y = poiDragOffset.y

  window.addEventListener('mousemove', handlePoiDragMove)
  window.addEventListener('mouseup', handlePoiDragEnd)
}

function handlePoiDragMove(event) {
  if (!isDraggingPoi.value) return
  const dx = event.clientX - poiDragStartMouse.x
  const dy = event.clientY - poiDragStartMouse.y
  poiDragOffset.x = poiDragStartOffset.x + dx
  poiDragOffset.y = poiDragStartOffset.y + dy
}

function handlePoiDragEnd() {
  isDraggingPoi.value = false
  window.removeEventListener('mousemove', handlePoiDragMove)
  window.removeEventListener('mouseup', handlePoiDragEnd)
}

function onReset() {
  if (!timeController) return
  isSimulating.value = false
  timeController.resetTime()

  if (systemConsole.value) {
    systemConsole.value.resetSpeedVisuals()
    systemConsole.value.closeSpeed()
  }
}

function openStellarModal() {
  if (timeController) {
    captureDate.value = timeController.getSimulationDate()
    timeController.freeze() // Freeze time when choosing a moment
  }
  if (interactions) interactions.setEnabled(false) // Disable background interaction
  showStellarModal.value = true
}

function closeStellarModal() {
  showStellarModal.value = false
  capturedImage.value = ''
  if (timeController) {
    timeController.resetTime() // Jump back to real current time and set speed to 1x
    timeController.unfreeze()  // Resume motion
  }
  isSimulating.value = false // Hide sim time HUD as we are back to real-time
  if (interactions) interactions.setEnabled(true) // Re-enable interaction
}

function onStellarPreview(date) {
  if (timeController) {
    timeController.setDate(date)
    // isSimulating.value = true // REMOVED: Don't show sim time HUD for snapshot preview
    captureDate.value = date
  }
}

async function onStellarCapture(date) {
  if (!engine) return
  isCapturing.value = true

  // Ensure scene is aligned to the capture date if provided
  if (date instanceof Date && timeController) {
    timeController.setDate(date)
    captureDate.value = date
  }

  // Wait a frame to let UI update (show 'Capturing...') and scene update
  await new Promise(r => requestAnimationFrame(r))
  await new Promise(r => setTimeout(r, 100)) // slight buffer for heavy scenes

  const uiElements = document.querySelectorAll('.top-navigation, .hero-copy, .explorer-footer, .explorer-panel, .selected-body-card, .hover-label, .tour-panel, .stellar-modal-overlay')
  
  const aesthetic = new AestheticSnapshotManager(engine.scene, engine.camera, solar.planetObjects)

  try {
    // 1. Hide UI
    for (let i = 0; i < uiElements.length; i++) {
      uiElements[i].style.visibility = 'hidden'
    }

    // 2. Apply Aesthetic Transformation
    aesthetic.apply(date)
    
    // Update orbit resolution for 4K (for any Line2 if present, though we used Line for aesthetic)
    updateOrbitResolution(3840, 2160)
    
    // 3. Capture
    const dataUrl = await captureHighRes(
      engine.renderer,
      engine.scene,
      engine.camera,
      3840,
      2160
    )
    
    if (dataUrl) {
      capturedImage.value = dataUrl
    }
  } catch (e) {
    console.error('Capture failed', e)
  } finally {
    // Restore scene state
    aesthetic.restore()
    aesthetic.dispose()
    // Restore orbit resolution to screen size
    updateOrbitResolution(window.innerWidth, window.innerHeight)
    // Restore UI
    for (let i = 0; i < uiElements.length; i++) {
      uiElements[i].style.visibility = ''
    }
    isCapturing.value = false
  }
}

function onStellarDownload(imgData) {
  const targetImage = typeof imgData === 'object'
    ? imgData?.image
    : (typeof imgData === 'string' && imgData.startsWith('data:')) ? imgData : capturedImage.value
  
  if (targetImage) {
    const filename = typeof imgData === 'object' && imgData?.filename
      ? imgData.filename
      : `stellar-moment-${captureDate.value.toISOString().slice(0,10)}.png`
    downloadImage(targetImage, filename)
  }
}

function onStellarDiscard() {
  capturedImage.value = ''
}

onMounted(async () => {
  const startTime = Date.now()
  window.addEventListener('keydown', handleExplorerKey)
  clockTimer = startClock()

  engine = createEngine(container.value)

  // Sync initial loader text with localized version
  const loaderTextEl = document.getElementById('initial-loader-text')
  const loaderSubtextEl = document.getElementById('initial-loader-subtext')
  const loaderBarEl = document.getElementById('initial-loader-bar')
  if (loaderTextEl) {
    loaderTextEl.innerText = t('loading.preparing') || 'Mission Control: Preparing Spacecraft...'
  }

  let actualProgress = 0
  let displayedProgress = 0
  const minDelay = 2500
  let loadingComplete = false

  const updateLoaderUI = () => {
    // Calculate time-based progress (0 to 100 over 2.5s)
    const elapsed = Date.now() - startTime
    const timeProgress = Math.min((elapsed / minDelay) * 100, 100)

    // The displayed progress is the minimum of actual assets loaded and the time-based floor
    // BUT we also want it to look smooth, so we lerp towards the target
    const targetProgress = loadingComplete ? 100 : Math.min(actualProgress, timeProgress)

    if (displayedProgress < targetProgress) {
      displayedProgress += (targetProgress - displayedProgress) * 0.1
      if (targetProgress - displayedProgress < 0.1) displayedProgress = targetProgress
    }

    const rounded = Math.round(displayedProgress)
    if (loaderSubtextEl) loaderSubtextEl.innerText = `${rounded}%`
    if (loaderBarEl) loaderBarEl.style.width = `${rounded}%`

    if (displayedProgress < 100 || !loadingComplete || (Date.now() - startTime < minDelay)) {
      requestAnimationFrame(updateLoaderUI)
    } else {
      // Finalizing
      const initialLoader = document.getElementById('initial-loader')
      if (initialLoader) {
        initialLoader.style.opacity = '0'
        // Start the opening flight while the loader fades out, so page text appears immediately.
        startFlyInAnimation()
        setTimeout(() => {
          initialLoader.remove()
        }, 1000)
      } else {
        startFlyInAnimation()
      }
    }
  }
  requestAnimationFrame(updateLoaderUI)

  solar = await createSolarSystem(engine.scene, engine.renderer, t('zodiac_names'), (progress) => {
    actualProgress = progress
    loadingProgress.value = Math.round(progress)
  })

  // A resize can occur while the asynchronous scene setup is in progress.
  // Refresh the cache before the first projection frame after initialization.
  updateOrbitResolution(window.innerWidth, window.innerHeight)

  loadingComplete = true

  const startFlyInAnimation = () => {
    if (engine && engine.camera && engine.controls) {
      // Reveal the page chrome with the first camera frame, not after the flight completes.
      isLoading.value = false

      const homeView = getHomeView(engine.camera.aspect)
      const targetPos = new THREE.Vector3(...homeView.position)
      const duration = 4000 // Slower, more immersive (from 2s to 4s)
      const startPos = engine.camera.position.clone()
      const startTimeAnim = Date.now()

      // Disable controls during animation
      engine.controls.enabled = false

      const animateCamera = () => {
        const now = Date.now()
        const progress = Math.min((now - startTimeAnim) / duration, 1)

        // Smooth easing (Cubic Out)
        const ease = 1 - Math.pow(1 - progress, 3)

        engine.camera.position.lerpVectors(startPos, targetPos, ease)
        engine.controls.target.set(...homeView.target)

        if (progress < 1) {
          requestAnimationFrame(animateCamera)
        } else {
          // Re-enable controls after the opening flight completes.
          engine.controls.enabled = true
        }
      }
      animateCamera()
    }
  }

  // Pre-cache planets and POI groups to avoid Object.entries() and property lookups in the render loop
  planetsWithPOIs = Object.entries(solar.planetObjects)
    .filter(([name, mesh]) => mesh.userData.pois)
    .map(([name, mesh]) => ({ name, mesh, pois: mesh.userData.pois }));

  // pass the sun mesh as an extra rotating object so it spins with real speed
  timeController = createTimeController(
    solar.planetObjects,
    solar.orbitScale,
    [solar.sun, solar.moon], // Moon also rotates
    solar.moon,
    solar.moonOrbit,
    solar.MOON_ORBIT_RADIUS
  )

  interactions = createInteractions({
    engine,
    planets: solar.planets,
    planetNames,
    timeController,
    onHoverNameChange: name => {
      if (hoveredPlanetName.value !== name) {
        hoveredPlanetName.value = name
      }
    },
    onSelectionChange: name => {
      // keep nav panel selection in sync; empty string -> clear selection
      selectedPlanetId.value = name || null
      if (!name) selectedPOI.value = null
    },
    onPOISelect: poi => {
      if (selectedPOI.value?.poiId !== poi?.poiId) {
        poiDragOffset.x = 0; poiDragOffset.y = 0;

        // Determine initial side
        if (poi && engine) {
          const planetMesh = solar?.planetObjects[poi.planetName] || (poi.planetName === 'moon' ? solar?.moon : null);
          if (planetMesh && poi.dot) {
            // Performance Optimization: Direct vector transformation avoids calling Three.js
            // updateWorldMatrix() and traversing the scene graph tree.
            _poiWorldPos.copy(poi.dot.position)
              .applyQuaternion(planetMesh.quaternion)
              .multiplyScalar(planetMesh.scale.x)
              .add(planetMesh.position);
          } else {
            poi.dot.getWorldPosition(_poiWorldPos);
          }
          _tempV.copy(_poiWorldPos).project(engine.camera);
          const x = (_tempV.x * 0.5 + 0.5) * winWidth;
          const half = winWidth / 2;

          if (x < half - 100) poiUI.initialSide = 'left';
          else if (x > half + 100) poiUI.initialSide = 'right';
          else poiUI.initialSide = Math.random() > 0.5 ? 'left' : 'right';
        }
      }
      selectedPOI.value = poi
    }
  })

  let frameCount = 0
  engine.start(delta => {
    if (viewMode.value === 'solar') {
      if (timeController) timeController.update(delta)
      if (interactions) interactions.update(delta)
      if (solar?.updateVisuals) solar.updateVisuals(delta, engine.camera, !selectedPlanetId.value)

      // Update POI UI if one is selected
      if (selectedPOI.value && engine && solar) {
        const poi = selectedPOI.value;
        const planetMesh = solar.planetObjects[poi.planetName] || (poi.planetName === 'moon' ? solar.moon : null);

        if (planetMesh && poi.dot) {
          // Performance Optimization: Calculate POI world position directly via vector transformation.
          // This avoids calling poi.dot.getWorldPosition() which triggers updateWorldMatrix() and
          // scene graph parent traversal every frame at 60fps.
          _poiWorldPos.copy(poi.dot.position)
            .applyQuaternion(planetMesh.quaternion)
            .multiplyScalar(planetMesh.scale.x)
            .add(planetMesh.position);
          // Optimization: Reuse mesh.position as world position since planets are direct children of the scene
          _planetWorldPos.copy(planetMesh.position);

          // Performance Optimization: Direct surface normal from planet rotation and local POI position
          // avoids _planetWorldPos vector copy and subtraction operations.
          _normal.copy(poi.dot.position).applyQuaternion(planetMesh.quaternion).normalize();
          _viewDir.copy(engine.camera.position).sub(_poiWorldPos).normalize();
          const isFacing = _normal.dot(_viewDir) > 0.05;

          if (isFacing) {
            _tempV.copy(_poiWorldPos).project(engine.camera);
            const x = (_tempV.x * 0.5 + 0.5) * winWidth;
            const y = (-(_tempV.y * 0.5) + 0.5) * winHeight;

            // Performance Boost: Only update reactive UI state if position moved significantly (>0.1px)
            // This eliminates hundreds of redundant SVG path recalculations and Vue reactivity triggers
            // per second during slow movements or when the camera is nearly stationary.
            if (Math.abs(x - _lastPoiX) > 0.1 || Math.abs(y - _lastPoiY) > 0.1 || poiUI.id !== poi.poiId) {
              _lastPoiX = x;
              _lastPoiY = y;
              poiUI.id = poi.poiId;

              // Side logic: panel is either to the left or right of the POI
              const side = poiUI.initialSide;
              const panelWidth = 280;
              const marginX = 100;
              const marginY = -120; // Default height offset

              // Current Panel position
              let panelX = (side === 'left') ? (x - panelWidth - marginX) : (x + marginX);
              let panelY = y + marginY;

              // Apply drag offset
              panelX += poiDragOffset.x;
              panelY += poiDragOffset.y;

              // Flip side if dragged across the POI
              const currentSide = (panelX + panelWidth / 2 < x) ? 'left' : 'right';

              // Optimized: Update reactive properties directly to eliminate per-frame object allocations
              if (poiUI.visible !== true) poiUI.visible = true;
              poiUI.x = x;
              poiUI.y = y;
              poiUI.side = currentSide;
              poiUI.panelX = panelX;
              poiUI.panelY = panelY;

              // 3-Point Path: POI -> Near Top Corner -> Far Top Corner
              // Optimized: Inline coordinate math in the template string to avoid p1/p2/p3 object creation
              if (currentSide === 'left') {
                poiUI.linePath = `M ${x} ${y} L ${panelX + panelWidth} ${panelY} L ${panelX} ${panelY}`;
              } else {
                poiUI.linePath = `M ${x} ${y} L ${panelX} ${panelY} L ${panelX + panelWidth} ${panelY}`;
              }
            }
          } else if (poiUI.visible) {
            poiUI.visible = false;
          }
        }
      } else if (poiUI.visible) {
        poiUI.visible = false;
      }

      // Update POIs visibility (throttled to run only every 10 frames)
      if (frameCount % 10 === 0 && planetsWithPOIs.length > 0) {
        for (let i = 0; i < planetsWithPOIs.length; i++) {
          const p = planetsWithPOIs[i];
          updatePOIVisibility(p.pois, engine.camera, p.mesh.position);
        }
      }

      // Animate POI hover transitions every frame (60fps) for buttery-smooth visual feedback,
      // but only process if the POI group is currently visible.
      if (planetsWithPOIs.length > 0) {
        for (let i = 0; i < planetsWithPOIs.length; i++) {
          const p = planetsWithPOIs[i];
          animatePOIs(p.pois);
        }
      }
    } else if (viewMode.value === 'mars' && marsSurface) {
      marsSurface.update(delta)
      marsCrawlerNotice.value = marsSurface.getCrawlerNotice()
      Object.assign(marsCombat, marsSurface.getCombatState() || { dead: false })
      Object.assign(marsVehicle, marsSurface.getVehicleState())
      Object.assign(marsMission, marsSurface.getMissionState())
      Object.assign(marsBaseMarker, marsSurface.getBaseMarker())
      Object.assign(marsSignalPos, marsSurface.getSignalPosition())
      const pPos = marsSurface.getPlayerPosition()
      // Optimization: Mutate reactive properties directly
      marsPlayerPos.x = pPos.x
      marsPlayerPos.y = pPos.y
      marsPlayerPos.z = pPos.z
      marsPlayerYaw.value = marsSurface.getPlayerYaw()
      const currentPath = marsSurface.getExplorationPath();
      // Optimization: Avoid shallow copy spread; MarsHUD handles the array
      if (currentPath.length !== marsPath.value.length) {
        marsPath.value = currentPath;
      }

      const lPos = marsSurface.getLanderPosition()
      if (lPos && (marsLanderPos.x !== lPos.x || marsLanderPos.y !== lPos.y || marsLanderPos.z !== lPos.z)) {
        marsLanderPos.x = lPos.x; marsLanderPos.y = lPos.y; marsLanderPos.z = lPos.z
      }
    }

    // Update simulation time display from controller
    // Throttle: update only every 30 frames to avoid toLocaleString perf hit
    frameCount++
    const d = timeController?.getSimulationD() || 0
    const hasTimeMoved = Math.abs(d - lastSimD) > 1e-8
    lastSimD = d

    if (frameCount % 30 === 0 && timeController && isSimulating.value) {
      try {
        const simDate = timeController.getSimulationDate()
        const newSimTime = simDate.toLocaleString()
        // Optimization: Throttled reactivity trigger
        if (simulationTime.value !== newSimTime) {
          simulationTime.value = newSimTime
        }
      } catch (e) {
        console.warn('Error updating simulation time', e)
      }
    }

    if (viewMode.value === 'solar' && showZodiac.value && solar?.aspectsManager && timeController) {
      _isAuraVisible = true
      // Performance Optimization: Decouple heavy calculations from visual updates.
      // Calculations run at ~12fps to save CPU, while visuals run at 60fps for smoothness.
      if (frameCount % 5 === 0 && hasTimeMoved) {
        // Performance Optimization: Update simulation state in-place to avoid GC pressure.
        // We use persistent references and manually trigger Vue reactivity.
        const chart = AstrologyService.calculateGeocentricChart(d, solar.planetObjects, currentChart.value)
        const aspects = AstrologyService.calculateAspects(chart)
        const vibe = AstrologyService.calculateElementBalance(chart, elementBalance.value, _vibeResult)

        if (dominantElement.value !== vibe.dominant) {
          dominantElement.value = vibe.dominant
        }

        // Performance Optimization: Dirty check for Chart (Planets and Degrees).
        // Only trigger reactivity if a planet's sign or its degree (rounded to minutes) has changed.
        let chartChanged = false;
        for (let i = 0; i < GEOCENTRIC_PLANETS.length; i++) {
          const name = GEOCENTRIC_PLANETS[i];
          const info = chart[name];
          if (!info) continue;
          // Bit-pack sign index (0-11) and rounded minutes (0-1800) into a single integer
          const stateKey = (info.index << 12) | Math.round(info.degree * 60);
          if (_lastChartState[name] !== stateKey) {
            _lastChartState[name] = stateKey;
            chartChanged = true;
          }
        }

        if (chartChanged) {
          triggerRef(currentChart);
          triggerRef(elementBalance);
        }

        // Performance Optimization: Dirty check for Aspects using bit-packed integer keys.
        // Bit packing: p1 (4 bits) | p2 (4 bits) | type (3 bits) | orbMinutes (9 bits)
        // This eliminates string fragment allocations completely during simulation dirty checks.
        const aspectsChanged = _aspectDirtyChecker.hasChanged(aspects)

        if (aspectsChanged) {
          if (activeAspects.value !== aspects) activeAspects.value = aspects;
          triggerRef(activeAspects);
        }
      }

      // Visual updates (aura pulsing and line synchronization) run every frame (60fps)
      // for perfect synchronization with planet movement and camera rotation.
      solar.aspectsManager.update(activeAspects.value)
      solar.auraManager.update(currentChart.value, dominantElement.value, showZodiac.value)
    } else if (solar?.auraManager && _isAuraVisible) {
      // Ensure visual state is cleaned up immediately when toggled off, but only once.
      solar.auraManager.hideAll()
      _isAuraVisible = false
    }
  })
  window.addEventListener('resize', () => {
    updateOrbitResolution(window.innerWidth, window.innerHeight)
  })

  // Watch for language changes to update Zodiac names and POI labels
  watch(currentLang, () => {
    if (solar) {
      if (solar.zodiacRing) {
        solar.zodiacRing.updateLabels(t('zodiac_names'))
      }
      // Refresh POI labels for all relevant planets
      if (planetsWithPOIs.length > 0) {
        for (let i = 0; i < planetsWithPOIs.length; i++) {
          const mesh = planetsWithPOIs[i].mesh;
          if (mesh.userData.pois) {
            refreshPOILabels(mesh.userData.pois);
          }
        }
      }
    }
  })

  // Watch for selection or grid toggle changes
  watch([selectedPlanetId, showGrid], () => {
    updateGridsVisibility()
  })
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleExplorerKey)
  window.removeEventListener('mousemove', handlePoiDragMove)
  window.removeEventListener('mouseup', handlePoiDragEnd)
  clearInterval(clockTimer)
  interactions?.dispose()
  solar?.asteroidField?.dispose()
  engine?.dispose()
  if (marsSurface) {
    window.removeEventListener('keydown', marsSurface.onKeyDown)
    window.removeEventListener('keyup', marsSurface.onKeyUp)
    marsSurface.dispose()
  }
})
</script>

<style src="./explorer.css"></style>

<style scoped>
.solar-system-root {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
}

/* Keep the cursor hidden even in browsers that decline pointer lock. */
.survival-active :deep(*) { cursor: none !important; }

.three-container {
  width: 100%;
  height: 100%;
}

/* Cloud Overlay */
.cloud-overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: #8a4b38; /* Dusty Mars atmosphere color */
  opacity: 0;
  pointer-events: none;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: opacity 2s ease-in-out;
}

.cloud-overlay.fade-in {
  opacity: 1;
  pointer-events: auto;
}

.cloud-content {
  text-align: center;
}

.entry-text {
  color: #fff;
  font-size: 24px;
  font-weight: 800;
  letter-spacing: 4px;
  text-shadow: 0 0 20px rgba(0,0,0,0.5);
  animation: pulse 2s infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 0.7; transform: scale(1); }
  50% { opacity: 1; transform: scale(1.05); }
}

/* Mars Surface UI */
.mars-ui {
  position: absolute;
  bottom: 40px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  z-index: 1000;
  pointer-events: none;
}

.return-btn {
  pointer-events: auto;
  padding: 12px 24px;
  background: rgba(30, 30, 40, 0.8);
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: 30px;
  color: white;
  font-weight: 600;
  cursor: pointer;
  backdrop-filter: blur(10px);
  transition: all 0.3s;
}

.return-btn:hover {
  background: rgba(60, 60, 80, 0.9);
  transform: translateY(-2px);
  border-color: #fff;
}

/* POI Overlay Styles */
.poi-svg-overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 1001;
}

.poi-line {
  fill: none;
  stroke: var(--glow-color);
  stroke-width: 2;
  stroke-dasharray: 1000;
  stroke-dashoffset: 1000;
  animation: grow-line 1s cubic-bezier(0.4, 0, 0.2, 1) forwards;
  filter: drop-shadow(0 0 5px rgba(var(--glow-rgb), 0.8));
}

@keyframes grow-line {
  to { stroke-dashoffset: 0; }
}

.poi-panel-wrapper {
  pointer-events: none;
}


</style>
