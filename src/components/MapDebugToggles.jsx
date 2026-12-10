import {
  DEBUG_FLAGS,
  resetDebugFlags,
  setDebugFlag,
  useDebugFlags,
} from '../utils/mapDebugFlags'
import { logEvent } from '../utils/crashLog'
import {
  setMapStatsEnabled,
  useMapStats,
  useMapStatsEnabled,
} from '../utils/mapStats'

// Temporary: counters refreshed on every zoomend (also written to the log).
function MapCounters() {
  const on = useMapStatsEnabled()
  const s = useMapStats()
  return (
    <div style={{ marginTop: 10 }}>
      <label style={{ display: 'flex', gap: 10, fontSize: 14 }}>
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => setMapStatsEnabled(e.target.checked)}
        />
        Map counters (read on every zoomend)
      </label>
      {on && (
        <pre className="set-confirm-text" style={{ fontSize: 11 }}>
          {s
            ? [
                `zoom ${s.zoom}`,
                `parcels fetched ${s.parcels} -> merged ${s.merged} -> drawn ${s.shown}`,
                `polygon layers ${s.paths}`,
                `DOM nodes ${s.domNodes} (overlay ${s.svgNodes})`,
                `API in flight ${s.apiInFlight} (total ${s.apiTotal})`,
                `tile requests in flight ${s.tilesInFlight} (total ${s.tilesTotal}, shared ${s.tilesDeduped})`,
                `base tiles ${s.baseTiles} (loading ${s.baseLoading}, cache ${s.baseCached})`,
                `label tiles ${s.labelTiles} (cache ${s.labelCached})`,
                `JS heap ${s.heapMB ?? '?'} MB`,
              ].join('\n')
            : 'Zoom the map once.'}
        </pre>
      )}
    </div>
  )
}

// Hidden bisect panel (Settings -> version text x7 -> Diagnostics). One switch
// per suspect; all on = normal game. Switches survive a WebView restart, so a
// crash with "Globe" off is visible as exactly that in the log.
export default function MapDebugToggles() {
  const flags = useDebugFlags()
  const offCount = DEBUG_FLAGS.filter(([k]) => flags[k] === false).length
  return (
    <div data-testid="map-debug-toggles" style={{ textAlign: 'left' }}>
      <p className="set-confirm-text">
        Crash bisect: switch ONE thing off, run, zoom in/out.{' '}
        {offCount > 0 ? `${offCount} off.` : 'All on (normal).'}
      </p>
      {DEBUG_FLAGS.map(([key, label]) => (
        <label
          key={key}
          style={{ display: 'flex', gap: 10, padding: '6px 0', fontSize: 14 }}
        >
          <input
            type="checkbox"
            checked={flags[key] !== false}
            onChange={(e) => {
              setDebugFlag(key, e.target.checked)
              logEvent('debug', `${key} ${e.target.checked ? 'on' : 'OFF'}`)
            }}
          />
          {label}
        </label>
      ))}
      <MapCounters />
      <button
        type="button"
        onClick={() => {
          resetDebugFlags()
          logEvent('debug', 'all switches on')
        }}
      >
        All on
      </button>
    </div>
  )
}
