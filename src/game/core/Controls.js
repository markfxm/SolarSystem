// Survival captures relative mouse input. Exploration keeps a free cursor.
export function createControls(element, onChange, doc = document, win = window) {
  let mode = 'ui'
  let capture = false
  let locked = false
  let disposed = false
  function setMode(next) {
    if (disposed || mode === next) return
    mode = next
    onChange(next)
  }
  function release() {
    capture = locked = false
    if (doc.pointerLockElement === element) doc.exitPointerLock()
  }
  function pause() {
    release()
    setMode('paused')
  }
  function enterUi() {
    if (mode === 'paused') return
    release()
    setMode('ui')
  }
  function lockChanged() {
    if (doc.pointerLockElement === element) {
      if (capture) locked = true
      else release()
    } else if (locked) {
      // Escape may be consumed by the browser before keydown reaches the game.
      pause()
    }
  }
  function requestExplore(survival = false) {
    if (disposed || doc.hidden || !doc.hasFocus()) return
    setMode('explore')
    if (!survival) return release()
    if (capture) return
    capture = true
    // When capture is unavailable, CSS still hides the cursor and edge turning stays active.
    try {
      // Capture can succeed before the browser dispatches pointerlockchange.
      element.requestPointerLock?.()?.then(lockChanged).catch(() => {})
    } catch { /* Some browsers reject the request synchronously. */ }
  }
  function visibilityChanged() { if (doc.hidden) pause() }
  doc.addEventListener('pointerlockchange', lockChanged)
  doc.addEventListener('visibilitychange', visibilityChanged)
  win.addEventListener('blur', pause)
  return {
    get mode() { return mode },
    requestExplore, enterUi, pause,
    dispose() {
      pause()
      disposed = true
      doc.removeEventListener('pointerlockchange', lockChanged)
      doc.removeEventListener('visibilitychange', visibilityChanged)
      win.removeEventListener('blur', pause)
    },
  }
}
