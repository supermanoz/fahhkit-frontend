import {
  DEBUG_FLAGS,
  resetDebugFlags,
  setDebugFlag,
  useDebugFlags,
} from '../utils/mapDebugFlags'
import { logEvent } from '../utils/crashLog'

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
