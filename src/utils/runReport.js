// Pure helpers behind the Run Report Card (components/RunReportCard.jsx):
// tones, the mode chip, the trail strip rules and the "needed vs got" meter.

import { runExtraStats } from './runMetrics'
import { isIndoorRun } from './indoorRuns'
import { postRunModeOf, POST_RUN_MODE } from './postRun'
import { runModeName } from '../components/RunModeIcon'

// Flat colour + one dark shade (inset band / offset shadow) + a light tint
// (outcome panel). No gradients anywhere.
export const TONES = Object.freeze({
  warning: { main: '#f39a2b', dark: '#c97a14', tint: '#fdebd0' },
  success: { main: '#5fb760', dark: '#3f9142', tint: '#dff2dc' },
  info: { main: '#4a90e2', dark: '#2f6fbd', tint: '#dbeafb' },
  war: { main: '#8a5cd6', dark: '#6a3fb3', tint: '#e8dcf8' },
  danger: { main: '#e0564b', dark: '#b73a31', tint: '#fbdcd8' },
  wait: { main: '#8a8fa3', dark: '#686d82', tint: '#e6e8ee' },
})

// The run-result models use the older tone names; anything unknown -> info.
export const toneKey = (tone) => (tone in TONES ? tone : 'info')

const MODE_BY_POST_RUN = {
  [POST_RUN_MODE.CONQUER]: 'Territory Capture',
  [POST_RUN_MODE.TRAINING]: 'Training',
  [POST_RUN_MODE.PVP]: 'PvP',
  [POST_RUN_MODE.CLUB_WAR]: 'Club War',
}

// "Territory Capture" / "Training" / "PvP" / "Club War" / "Boss Fight",
// with " · Indoor" for a treadmill run (that used to be a stat tile).
export function modeChipLabel(run) {
  const base =
    runModeName(run?.mode) || MODE_BY_POST_RUN[postRunModeOf(run)] || null
  if (base && isIndoorRun(run)) return `${base} · Indoor`
  return base
}

const TRAIL_LABEL = { steps: 'Steps', gain: 'Gain', loss: 'Loss' }

// Cells of the trail strip: only what the run measured (steps > 0, elevation
// incl. 0 m). An empty array means "hide the strip".
export function trailStats(run) {
  return runExtraStats(run)
    .filter((r) => r.key in TRAIL_LABEL)
    .map((r) => ({ ...r, label: TRAIL_LABEL[r.key] }))
}

// Meter fill 0..1 for "your loop X of needed Y". null = numbers unusable (the
// caller shows the plain sentence instead). Never below MIN_FILL so a tiny
// loop still shows a sliver; never above 1.
export const MIN_FILL = 0.06
export function meterFill(got, needed) {
  const g = typeof got === 'number' ? got : NaN
  const n = typeof needed === 'number' ? needed : NaN
  if (!Number.isFinite(g) || !Number.isFinite(n) || n <= 0 || g < 0) return null
  return Math.min(1, Math.max(MIN_FILL, g / n))
}
