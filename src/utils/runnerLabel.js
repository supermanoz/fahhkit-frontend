// Runner label helpers. Backend: runnerLabel (headline string|null) and
// runnerLabels [{distance, achievement, label, level}] on both profile shapes.

const DISTANCE_ORDER = ['5K', '10K', 'HALF', 'MARATHON', 'ULTRA']
export const DISTANCE_NAMES = {
  '5K': '5K',
  '10K': '10K',
  HALF: 'Half',
  MARATHON: 'Marathon',
  ULTRA: 'Ultra',
}

// Backend sends FIVE_K / TEN_K / HALF_MARATHON / MARATHON / ULTRA; friendlier
// spellings (5K, HALF) map to the same keys.
const ALIAS = {
  FIVEK: '5K',
  TENK: '10K',
  HALFMARATHON: 'HALF',
}
const distKey = (d) => {
  const k = String(d ?? '')
    .toUpperCase()
    .replace(/[\s_-]/g, '')
  return ALIAS[k] ?? k
}
const text = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null)

export function readRunnerLabel(p) {
  return text(p?.runnerLabel)
}

// Valid entries only, in 5K -> Ultra order.
export function readRunnerLabels(p) {
  const list = Array.isArray(p?.runnerLabels) ? p.runnerLabels : []
  return list
    .filter((x) => x && text(x.label))
    .map((x) => ({
      distance: distKey(x.distance),
      achievement: x.achievement ?? null,
      label: text(x.label),
      level: Number.isFinite(Number(x.level)) ? Number(x.level) : 0,
    }))
    .sort((a, b) => {
      const ia = DISTANCE_ORDER.indexOf(a.distance)
      const ib = DISTANCE_ORDER.indexOf(b.distance)
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib)
    })
}

// "FIVE_K_SUB_35" -> "Sub-35", "HALF_SUB_1_45" -> "Sub-1:45". Derived from the
// backend's achievement; null when it has no time (e.g. ULTRA).
export function achievementText(achievement) {
  const m = /SUB_(\d+)(?:_(\d+))?$/i.exec(String(achievement ?? ''))
  if (!m) return null
  return m[2] ? `Sub-${m[1]}:${m[2]}` : `Sub-${m[1]}`
}

// Tint tier for a label: grey/green 1-3, blue 4-6, purple/gold 7-9, flame Ultra.
export function labelTone(label, level) {
  if (/ultra/i.test(label || '')) return 'ultra'
  const n = Number(level) || 0
  if (n >= 7) return 'gold'
  if (n >= 4) return 'blue'
  return 'green'
}

// The headline's level: the matching entry, else the highest.
export function headlineLevel(headline, labels) {
  const hit = labels.find((l) => l.label === headline)
  if (hit) return hit.level
  return labels.reduce((m, l) => Math.max(m, l.level), 0)
}

// Bottom and top of the ladder, as far as the client knows. The backend owns
// the per-distance time brackets in between and sends only the earned label.
export const BRACKET_RANGE = '5K under 40 min (Beginner) up to Ultra Runner'

// Mirrors the backend's RunnerBracket (pace-based, per distance). Display only.
export const BRACKETS = {
  '5K': 'Sub-40 Beginner · Sub-35 Novice · Sub-30 Recreational · Sub-25 Club Runner · Sub-20 Competitor · Sub-17 Sub-Elite',
  '10K': 'Sub-60 Recreational · Sub-50 Club Runner · Sub-40 Competitor',
  HALF: 'Sub-2:00 Recreational · Sub-1:45 Club Runner · Sub-1:30 Strong Amateur',
  MARATHON:
    'Sub-5:00 Finisher · Sub-4:00 Big Amateur · Sub-3:30 Strong Amateur · Sub-3:00 Elite Amateur · Sub-2:30 Sub-Elite',
  ULTRA: 'A single run past a marathon',
}
