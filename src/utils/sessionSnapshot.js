// What the app looked like a moment ago: zoom, run state and which debug
// switches were off. Written synchronously to localStorage on the events that
// matter (zoom start / target / end, run state change, switch change) - never
// per frame - so that after the OS kills the WebView the next start can log
// "died at zoom 4.6, run=tracking, off=[globe]". Nothing personal, no
// coordinates.
import { debugFlagsOff, subscribeDebugFlags } from './mapDebugFlags'

const KEY = 'fahhkit_session_snapshot'
let snap = { zoom: null, run: 'idle' }

function write() {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        ...snap,
        off: debugFlagsOff(),
        at: Date.now(),
        clean: false,
      })
    )
  } catch {
    // diagnostics only
  }
}

export function updateSessionSnapshot(patch) {
  const next = { ...snap, ...patch }
  if (next.zoom === snap.zoom && next.run === snap.run) return
  snap = next
  write()
}

// The live zoom / run state (for the error boundary's log line).
export function currentSessionState() {
  return { zoom: snap.zoom, run: snap.run }
}

// "zoom=4.6 run=tracking off=[globe] 12s before exit", or null.
export function describePreviousSession(now = Date.now()) {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (!s) return null
    const zoom = Number.isFinite(s.zoom) ? Math.round(s.zoom * 10) / 10 : '?'
    const ago = Number.isFinite(s.at) ? Math.round((now - s.at) / 1000) : '?'
    return `zoom=${zoom} run=${s.run || '?'} off=[${s.off || ''}] last update ${ago}s ago`
  } catch {
    return null
  }
}

// The page left normally (pagehide). A WebView killed by the OS never gets it.
export function previousSessionEndedUncleanly() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null')
    return Boolean(s) && s.clean === false
  } catch {
    return false
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null')
      if (s) localStorage.setItem(KEY, JSON.stringify({ ...s, clean: true }))
    } catch {
      // diagnostics only
    }
  })
}

subscribeDebugFlags(write)
