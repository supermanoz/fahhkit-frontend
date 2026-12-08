import { getTerritoryRules } from '../game/territoryRules'
import { MIN_VALID_RUN_DISTANCE_METERS } from './run'

// "What-if" loops for the capture-pace card: a perfect circle of a chosen
// length D, so the server can answer without the player having drawn anything.
//   perimeter = distance = D, area = D^2 / (4*pi), closure gap = 0.

export const CHIP_KMS = [3, 5, 10]
export const DEFAULT_KM = 5
const MAX_KM = 10 // the largest chip: nothing the card offers goes beyond it
const STORAGE_KEY = 'capturePace.km.v1'

export function circleAreaSqMeters(distanceMeters) {
  return (distanceMeters * distanceMeters) / (4 * Math.PI)
}

// Smallest circle the app's own loop rules accept: long enough to be a run
// and enclosing at least the minimum area.
export function minLoopMeters(rules = getTerritoryRules()) {
  return Math.max(
    MIN_VALID_RUN_DISTANCE_METERS,
    Math.sqrt(4 * Math.PI * rules.minEnclosedAreaSqMeters)
  )
}

export function clampLoopKm(km, rules = getTerritoryRules()) {
  const n = Number(km)
  const v = Number.isFinite(n) ? n : DEFAULT_KM
  return Math.min(MAX_KM, Math.max(minLoopMeters(rules) / 1000, v))
}

export function circleLoop(km, rules = getTerritoryRules()) {
  const d = clampLoopKm(km, rules) * 1000
  return {
    distanceMeters: d,
    perimeterMeters: d,
    areaSqMeters: circleAreaSqMeters(d),
    closureGapMeters: 0,
  }
}

export function loadKm() {
  try {
    const v = Number(localStorage.getItem(STORAGE_KEY))
    return CHIP_KMS.includes(v) ? v : DEFAULT_KM
  } catch {
    return DEFAULT_KM
  }
}

export function saveKm(km) {
  try {
    localStorage.setItem(STORAGE_KEY, String(km))
  } catch {
    /* private mode: the choice just isn't remembered */
  }
}

export function isCompleteLoop(loop) {
  return (
    !!loop &&
    [
      'distanceMeters',
      'areaSqMeters',
      'perimeterMeters',
      'closureGapMeters',
    ].every((k) => Number.isFinite(loop[k]))
  )
}
