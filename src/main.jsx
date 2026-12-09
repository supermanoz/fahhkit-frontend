import './utils/polyfills.js'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import 'aos/dist/aos.css'
import './index.css'
import App from './App.jsx'
import { ThemeProvider } from './context/ThemeContext.jsx'
import { initNativeShell } from './utils/nativeShell.js'
import { removeLegacyReminders } from './utils/legacyReminderCleanup.js'
import { hydrateAuthStorage } from './utils/authStorage.js'
import { start as startConnectivity } from './utils/connectivity.js'
import { recoverActiveRun } from './utils/run.js'
import { getToken } from './api/client.js'
import { startSessionKeeper } from './utils/sessionKeeper.js'
import './utils/appActivity.js'
import { installBorderStyles } from './avatarBorders/animation.js'
import { installPageZoomGuard } from './utils/pageZoomGuard.js'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { installGlobalErrorHandlers } from './utils/globalErrors.js'
import { logEvent, mergeNativeLog } from './utils/crashLog.js'
import { resetStaleStorage } from './utils/storageVersion.js'
import {
  installMemoryPressure,
  markMemoryPressure,
} from './utils/memoryPressure.js'
import { installDevicePerf } from './utils/devicePerf.js'
import { describePreviousSession } from './utils/sessionSnapshot.js'
import {
  installMapBreadcrumbFlush,
  reportPreviousMapBreadcrumb,
} from './utils/mapBreadcrumb.js'

installGlobalErrorHandlers()
resetStaleStorage()
installDevicePerf()
installMemoryPressure()
logEvent('boot', 'app start')
reportPreviousMapBreadcrumb()
installMapBreadcrumbFlush()
installBorderStyles()
initNativeShell()
installPageZoomGuard()
removeLegacyReminders()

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
    if (
      native.some((l) =>
        /render-process-gone|content-process-terminated/.test(l)
      )
    ) {
      markMemoryPressure('webview-restart')
      // The WebView was killed by the OS: say what it was doing (zoom, run
      // state, which debug switches were off) when it went.
      logEvent(
        'crash',
        `webview died; ${describePreviousSession() || 'no snapshot'}`
      )
    }
  })
  .catch(() => {})
  .then(() => recoverActiveRun())
  .finally(() => {
    startSessionKeeper()
    startConnectivity()
    createRoot(document.getElementById('root')).render(
      <StrictMode>
        <ErrorBoundary name="app">
          <ThemeProvider>
            <BrowserRouter>
              <App />
            </BrowserRouter>
          </ThemeProvider>
        </ErrorBoundary>
      </StrictMode>
    )
  })
