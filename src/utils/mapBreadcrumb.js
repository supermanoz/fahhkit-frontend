// A crash breadcrumb for the map. When the OS kills the WebView (memory/GPU)
// nothing can log at that moment, so the last thing the map did is written to
// localStorage first and read back on the next launch.
//
//   recordMapBreadcrumb('globe-handoff', { zoom })   // before risky steps
//   reportPreviousMapBreadcrumb()                    // once, at startup
//
// `clean` flips to true on pagehide, so a breadcrumb still marked unclean at
// the next launch means the page never got to leave normally. (iOS also kills
// backgrounded pages without pagehide, so treat it as a lead, not a verdict.)
const KEY = 'mapBreadcrumb'

export function heapMB() {
  const used = globalThis.performance?.memory?.usedJSHeapSize
  return Number.isFinite(used) ? Math.round(used / 1048576) : null
}

function write(value) {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(value))
  } catch {
    // storage full or blocked - a breadcrumb is never worth throwing for
  }
}

export function recordMapBreadcrumb(stage, extra = {}) {
  write({ stage, at: Date.now(), heapMB: heapMB(), clean: false, ...extra })
}

export function reportPreviousMapBreadcrumb() {
  try {
    const raw = globalThis.localStorage?.getItem(KEY)
    if (!raw) return null
    const last = JSON.parse(raw)
    if (!last.clean) {
      console.warn('[map-breadcrumb] last session ended mid-flight:', last)
    }
    return last
  } catch {
    return null
  }
}

export function installMapBreadcrumbFlush() {
  globalThis.addEventListener?.('pagehide', () => {
    try {
      const raw = globalThis.localStorage?.getItem(KEY)
      if (raw) write({ ...JSON.parse(raw), clean: true })
    } catch {
      // ignore
    }
  })
}
