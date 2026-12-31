import { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useServerStatus } from '../hooks/useServerStatus'
import {
  getMaintenanceWindow,
  maintenancePhase,
  subscribeMaintenance,
} from '../utils/maintenanceWindow'
import { formatTimeLeft } from '../utils/raidState'
import GameLoadingBackdrop from './GameLoadingBackdrop'
import runConquestLogo from '../assets/ui/brand/run_conquest_logo-ui.webp'
import './ServerStatusGate.css'

const formatWhen = (ms) =>
  new Date(ms).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })

// The announced window and where we are in it, re-read every second while
// there is one.
function useMaintenance() {
  const win = useSyncExternalStore(subscribeMaintenance, getMaintenanceWindow)
  const [, tick] = useState(0)
  useEffect(() => {
    if (!win) return undefined
    const t = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [win])
  return { win, phase: maintenancePhase(win) }
}

// Mounted once (main.jsx), above every route.
//  - server down, or an announced window running: the full-screen maintenance
//    screen. It has no buttons: it lifts by itself.
//  - the same while a run is in progress: never covered - only a small notice.
//  - a window announced but not started: a small click-through countdown.
export default function ServerStatusGate() {
  const { down, runActive, message } = useServerStatus()
  const { win, phase } = useMaintenance()
  const active = phase === 'ACTIVE'
  if (typeof document === 'undefined') return null

  if (!down && !active) {
    if (phase !== 'UPCOMING') return null
    const left = win.startsAt - (Date.now() + win.offset)
    return createPortal(
      <div className="server-run-notice" role="status">
        Maintenance in {formatTimeLeft(left)} ({formatWhen(win.startsAt)})
      </div>,
      document.body
    )
  }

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
          {(active && win.message) ||
            message ||
            "We're making Run Conquest better. Please check back soon."}
        </p>
        {active && (
          <p className="server-down-text">
            Expected back {formatWhen(win.endsAt)}
          </p>
        )}
      </div>
    </div>,
    document.body
  )
}
