import { Suspense, lazy } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import GamePage from './pages/GamePage'
import GameLegalPage from './pages/GameLegalPage'

// `npm run build:app` (the Capacitor/Android/iOS build) sets this. The native
// app is the game only: "/" and every website route redirect to /game, and
// the website pages (WebShell) are never imported - the dynamic import below
// sits in a branch Vite folds away at build time, so that chunk isn't even
// emitted into the native bundle. The website build keeps all its routes.
const APP_SHELL = import.meta.env.VITE_APP_SHELL === 'true'
const WebShell = APP_SHELL ? null : lazy(() => import('./WebShell'))
// Dev-only visual review of the shared button (never in a production build).
const DevButtonsPage = import.meta.env.DEV
  ? lazy(() => import('./pages/DevButtonsPage'))
  : null

export default function App() {
  const { pathname } = useLocation()

  if (DevButtonsPage && pathname === '/dev/buttons') {
    return (
      <Suspense fallback={null}>
        <DevButtonsPage />
      </Suspense>
    )
  }

  return (
    <>
      {APP_SHELL ? (
        // /game (incl. its in-game sign in / sign up / forgot password) is
        // the only screen. /payment-status, /login, /shop, ... all land
        // here too: payment return is handled by GamePage's own
        // resume-refresh of the balance (see its appStateChange listener).
        <Routes>
          <Route path="/game" element={<GamePage />} />
          <Route path="/terms" element={<GameLegalPage doc="terms" />} />
          <Route path="/privacy" element={<GameLegalPage doc="privacy" />} />
          <Route path="/game/terms" element={<GameLegalPage doc="terms" />} />
          <Route
            path="/game/privacy"
            element={<GameLegalPage doc="privacy" />}
          />
          <Route path="*" element={<Navigate to="/game" replace />} />
        </Routes>
      ) : (
        <Suspense fallback={null}>
          <WebShell />
        </Suspense>
      )}
    </>
  )
}
