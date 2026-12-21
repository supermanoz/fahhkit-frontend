// Temporary diagnostics: how many API calls and map-tile requests are in
// flight / have been made. Read by utils/mapStats.js on every zoomend.
export const netStats = {
  api: { inFlight: 0, total: 0 },
  tiles: { inFlight: 0, total: 0, deduped: 0, cacheHits: 0 },
}

export function trackStart(kind) {
  netStats[kind].inFlight += 1
  netStats[kind].total += 1
}

export function trackEnd(kind) {
  netStats[kind].inFlight = Math.max(0, netStats[kind].inFlight - 1)
}
