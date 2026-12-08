// Runner label helpers. Backend: runnerLabel (headline string|null) and
// runnerLabels [{distance, achievement, label, level}] on both profile shapes.

const DISTANCE_ORDER = ['5K', '10K', 'HALF', 'MARATHON', 'ULTRA']
// Backend sends display names ("5K", "10K", "Half Marathon", "Marathon",
// "Ultra"); older enum spellings (FIVE_K, HALF_MARATHON) map to the same keys.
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
