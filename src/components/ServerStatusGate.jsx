import { createPortal } from 'react-dom'
import { useServerStatus } from '../hooks/useServerStatus'
import GameLoadingBackdrop from './GameLoadingBackdrop'
import runConquestLogo from '../assets/ui/brand/run_conquest_logo-ui.webp'
import './ServerStatusGate.css'

// Mounted once (main.jsx), above every route. Shows nothing while the server
// answers.
//  - server down, no run in progress: the full-screen maintenance screen. It
//    has no buttons: it retries by itself (utils/serverStatus.js) and lifts
//    the moment the server answers.
//  - server down, run in progress: never covered - only a small notice.
export default function ServerStatusGate() {
  const { down, runActive, message } = useServerStatus()
  if (!down || typeof document === 'undefined') return null

  if (runActive) {
    return createPortal(
      <div className="server-run-notice" role="status" aria-live="polite">
        Server unavailable - your run is saved on this device and will upload
        when it&apos;s back.
      </div>,
      document.body
    )
  }

  return createPortal(
    <div className="server-down" role="alert" aria-live="assertive">
      <GameLoadingBackdrop ignoreSeason />
      <div className="server-down-dim" />
      <div className="server-down-content">
        <img
          src={runConquestLogo}
          alt="Run Conquest"
          className="server-down-logo"
        />
        <h1 className="server-down-title">Under maintenance</h1>
        <p className="server-down-text">
          {message ||
            "We're making Run Conquest better. Please check back soon."}
        </p>
      </div>
    </div>,
    document.body
  )
}
