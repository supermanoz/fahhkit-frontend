import './utils/polyfills.js'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import { ThemeProvider } from './context/ThemeContext.jsx'
import { initNativeShell, hideNativeSplash } from './utils/nativeShell.js'
import { removeLegacyReminders } from './utils/legacyReminderCleanup.js'
import { hydrateAuthStorage } from './utils/authStorage.js'
import { start as startConnectivity } from './utils/connectivity.js'
import { start as startServerStatus } from './utils/serverStatus.js'
import { startMaintenanceWatch } from './utils/maintenanceWindow.js'
import ServerStatusGate from './components/ServerStatusGate.jsx'
import { migrateStoredRuns } from './utils/finishedRun.js'
import { getToken } from './api/client.js'
import { startSessionKeeper } from './utils/sessionKeeper.js'
import './utils/appActivity.js'
import { installBorderStyles } from './avatarBorders/animation.js'
import { installPageZoomGuard } from './utils/pageZoomGuard.js'
import { installImageFallback } from './utils/imageFallback.js'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { installGlobalErrorHandlers } from './utils/globalErrors.js'
import { logEvent, mergeNativeLog } from './utils/crashLog.js'
import { resetStaleStorage } from './utils/storageVersion.js'
import { installMemoryPressure } from './utils/memoryPressure.js'
import { initSeason } from './theme/season.js'
import { installDevicePerf } from './utils/devicePerf.js'
import {
  describePreviousSession,
  previousSessionEndedUncleanly,
} from './utils/sessionSnapshot.js'
import {
  installMapBreadcrumbFlush,
  reportPreviousMapBreadcrumb,
} from './utils/mapBreadcrumb.js'

// Network meter (src/dev/netMeter.js): bytes/requests per group, per hour.
// Off for players. On in dev, with VITE_NET_METER=true, or once the hidden
// switch was used (tap the version in Settings 7 times): that stays on across
// restarts.
function netMeterWanted() {
  try {
    return localStorage.getItem('fahhkit_net_meter') === '1'
  } catch {
    return false
  }
}
if (
  import.meta.env.DEV ||
  import.meta.env.VITE_NET_METER === 'true' ||
  netMeterWanted()
) {
  import('./dev/netMeter.js').then((m) => m.installNetMeter())
}
installGlobalErrorHandlers()
resetStaleStorage()
// Read before anything of this session overwrites it.
const previousSession = describePreviousSession() || 'no snapshot'
installDevicePerf()
initSeason()
installMemoryPressure()
logEvent('boot', 'app start')
reportPreviousMapBreadcrumb()
installMapBreadcrumbFlush()
installBorderStyles()
initNativeShell()
installPageZoomGuard()
installImageFallback()
removeLegacyReminders()
// Ask the OS not to evict the run database when storage runs low.
navigator.storage?.persist?.().catch(() => {})

// Load the stored session BEFORE the first render, so no route guard / auth
// gate ever decides "signed out" just because the session hasn't loaded yet.
hydrateAuthStorage()
  // Lines native code wrote while JS was dead. A killed WebView means the
  // device is short on memory: come back up with the heavy layers off.
  .then((source) => {
    logEvent(
      'boot',
      `token present: ${getToken() ? 'yes' : 'no'} (session from ${source})`
    )
    return mergeNativeLog()
  })
  .then((native) => {
    // Never leaves a "low memory" flag behind: a kill says nothing about the
    // device, and a flag set here used to freeze every hero on the next load.
    // (Only a live memory warning, in memory, ever degrades anything.)
    const nativeSaysKilled = native.some((l) =>
      /render-process-gone|content-process-terminated/.test(l)
    )
    if (nativeSaysKilled || previousSessionEndedUncleanly()) {
      logEvent(
        'crash',
        `reloaded after kill (${nativeSaysKilled ? 'native report' : 'no clean exit'}); ${previousSession}`
      )
    }
  })
  .catch(() => {})
  // Never holds up the first render for long.
  .then(() =>
    Promise.race([
      migrateStoredRuns().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ])
  )
  .finally(() => {
    startSessionKeeper()
    startConnectivity()
    startServerStatus()
    startMaintenanceWatch()
    createRoot(document.getElementById('root')).render(
      <StrictMode>
        <ErrorBoundary name="app">
          <ThemeProvider>
            <BrowserRouter>
              <App />
            </BrowserRouter>
            <ServerStatusGate />
          </ThemeProvider>
        </ErrorBoundary>
      </StrictMode>
    )
    // Hide the native splash only once React has painted its first frame.
    requestAnimationFrame(() => requestAnimationFrame(hideNativeSplash))
  })
