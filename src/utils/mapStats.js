// Temporary zoom diagnostics (Diagnostics -> "Map counters"). On every zoomend
// the counters below are read, shown in the panel and written to the
// persistent log, so "what explodes when zooming out" is on record with the
// zoom it happened at. Off unless switched on: a counter pass walks the DOM.
import { useSyncExternalStore } from 'react'
import L from 'leaflet'
import { logEvent } from './crashLog'
import { netStats } from './netStats'

const KEY = 'fahhkit_map_stats'
const listeners = new Set()
let last = null
let enabled = null
const gls = new Map() // name -> MapLibre map

export function isMapStatsEnabled() {
  if (enabled === null) {
    try {
      enabled = localStorage.getItem(KEY) === '1'
    } catch {
      enabled = false
    }
  }
  return enabled
}

export function setMapStatsEnabled(on) {
  enabled = Boolean(on)
  try {
    localStorage.setItem(KEY, on ? '1' : '0')
  } catch {
    // session only
  }
  listeners.forEach((fn) => fn())
}

export function getGlMap(name) {
  return gls.get(name)
}

export function registerGlMap(name, glMap) {
  if (glMap) gls.set(name, glMap)
  else gls.delete(name)
}

// MapLibre keeps no public counters: this reads its internals defensively, and
// a missing field is just reported as null.
function sourceCacheCounts(glMap) {
  try {
    const caches = Object.values(glMap.style?.sourceCaches || {})
    let tiles = 0
    let loading = 0
    let cached = 0
    for (const c of caches) {
      const t = Object.values(c._tiles || {})
      tiles += t.length
      loading += t.filter((x) => x.state === 'loading').length
      cached += c._cache?.order?.length ?? 0
    }
    return { tiles, loading, cached }
  } catch {
    return { tiles: null, loading: null, cached: null }
  }
}

export function collectMapStats(map, { parcels, merged, shown }) {
  let paths = 0
  map.eachLayer((l) => {
    if (l instanceof L.Path) paths += 1
  })
  const base = sourceCacheCounts(gls.get('base'))
  const labels = sourceCacheCounts(gls.get('labels'))
  const mem = globalThis.performance?.memory?.usedJSHeapSize
  return {
    zoom: Math.round(map.getZoom() * 10) / 10,
    parcels,
    merged,
    shown,
    paths,
    domNodes: document.getElementsByTagName('*').length,
    svgNodes: document.querySelectorAll('.leaflet-overlay-pane *').length,
    apiInFlight: netStats.api.inFlight,
    apiTotal: netStats.api.total,
    tilesInFlight: netStats.tiles.inFlight,
    tilesTotal: netStats.tiles.total,
    tilesDeduped: netStats.tiles.deduped,
    baseTiles: base.tiles,
    baseLoading: base.loading,
    baseCached: base.cached,
    labelTiles: labels.tiles,
    labelCached: labels.cached,
    heapMB: mem ? Math.round(mem / 1048576) : null,
  }
}

export function recordMapStats(stats) {
  last = stats
  logEvent(
    'stats',
    `z${stats.zoom} parcels=${stats.parcels} merged=${stats.merged} shown=${stats.shown} paths=${stats.paths} dom=${stats.domNodes} svg=${stats.svgNodes} api=${stats.apiInFlight}/${stats.apiTotal} tiles=${stats.tilesInFlight}/${stats.tilesTotal} dedup=${stats.tilesDeduped} base=${stats.baseTiles}(${stats.baseCached} cached) labels=${stats.labelTiles} heap=${stats.heapMB ?? '?'}MB`
  )
  listeners.forEach((fn) => fn())
}

export function useMapStats() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => last,
    () => null
  )
}

export function useMapStatsEnabled() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    isMapStatsEnabled,
    () => false
  )
}
