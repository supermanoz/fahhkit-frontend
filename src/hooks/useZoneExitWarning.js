import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  hasZones,
  nearestZonePoint,
  signedDistanceToZone,
} from '../utils/territoryZone'
import {
  ZONE_EVENT,
  ZONE_EXIT_FIXES,
  dismissZoneExit,
  initialZoneExit,
  stepZoneExit,
} from '../utils/zoneExitState'
import { buzzAlert, buzzLight } from '../utils/haptics'

export const BACK_NOTICE_MS = 3000
const MAX_FIXES_PER_UPDATE = 20

// "You're outside the territory zone" while running in territory mode.
//
// Reuses the run tracker's own accepted fixes (`path`, the same array that
// draws the trail) - no extra GPS watcher, so it keeps working exactly as
// long as the tracker does (screen locked / backgrounded included). It never
// touches the run: no stop, pause or discard, and nothing blocks the UI.
// The rules (3 fixes, ~150 m hysteresis, 2 minute reminders) live in
// utils/zoneExitState.js.
export function useZoneExitWarning({ active, path, zones }) {
  const [machine, setMachine] = useState(initialZoneExit)
  const [backInside, setBackInside] = useState(false)
  const machineRef = useRef(initialZoneExit)
  const seenRef = useRef(null) // how many path points were already fed
  const zonesUsable = hasZones(zones)
  const running = active && zonesUsable

  // A new run / the notice turning off: start clean.
  useEffect(() => {
    if (running) return
    seenRef.current = null
    machineRef.current = initialZoneExit
    setMachine(initialZoneExit)
    setBackInside(false)
  }, [running])

  useEffect(() => {
    if (!running || !Array.isArray(path)) return
    if (seenRef.current === null || path.length < seenRef.current) {
      // First sight (or a shorter path = a new run): only the latest few
      // fixes count, never a whole restored run's history.
      seenRef.current = Math.max(0, path.length - ZONE_EXIT_FIXES)
    }
    const fresh = path.slice(
      Math.max(seenRef.current, path.length - MAX_FIXES_PER_UPDATE)
    )
    seenRef.current = path.length
    let next = machineRef.current
    let event = null
    for (const fix of fresh) {
      const r = stepZoneExit(next, {
        signedMeters: signedDistanceToZone(fix.lat, fix.lng, zones),
        now: Number.isFinite(fix.timestamp) ? fix.timestamp : Date.now(),
      })
      next = r.state
      if (r.event) event = r.event
    }
    if (next === machineRef.current && !event) return
    machineRef.current = next
    setMachine(next)
    if (event === ZONE_EVENT.LEFT || event === ZONE_EVENT.REMIND) {
      setBackInside(false)
      buzzAlert()
    } else if (event === ZONE_EVENT.BACK) {
      setBackInside(true)
      buzzLight()
    }
  }, [running, path, zones])

  useEffect(() => {
    if (!backInside) return undefined
    const id = setTimeout(() => setBackInside(false), BACK_NOTICE_MS)
    return () => clearTimeout(id)
  }, [backInside])

  const dismiss = useCallback(() => {
    machineRef.current = dismissZoneExit(machineRef.current)
    setMachine(machineRef.current)
  }, [])

  const last = path?.length ? path[path.length - 1] : null
  const target = useMemo(
    () =>
      machine.visible && last
        ? nearestZonePoint(last.lat, last.lng, zones)
        : null,
    [machine.visible, last, zones]
  )

  return {
    visible: running && machine.visible,
    backInside: running && backInside,
    distanceMeters: target?.distanceMeters ?? null,
    bearingDeg: target?.bearingDeg ?? null,
    dismiss,
  }
}
