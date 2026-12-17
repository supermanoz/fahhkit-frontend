// Whole-run "this looks like a vehicle" flag, computed once at stop() and sent
// as `suspectedVehicle` (audit context for the server; the live detector in
// vehicleDetection.js is separate and unchanged).
// Suspected = fast on average AND no running gait over the whole run.
// null = cannot tell (no step count, no time, no speed): never a guess.

import { MIN_CADENCE_HZ } from '../constants/antiCheat'

export const SUSPECT_AVG_SPEED_MS = 4

export function suspectedVehicle({
  avgSpeedMps,
  distance,
  duration,
  stepCount,
}) {
  const seconds = Number(duration)
  const steps = Number(stepCount)
  if (!(seconds > 0) || !(steps >= 0) || stepCount == null) return null
  const speed =
    Number.isFinite(Number(avgSpeedMps)) && avgSpeedMps != null
      ? Number(avgSpeedMps)
      : Number(distance) / seconds
  if (!Number.isFinite(speed)) return null
  return speed > SUSPECT_AVG_SPEED_MS && steps / seconds < MIN_CADENCE_HZ
}
