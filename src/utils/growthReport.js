// Pure helpers for the staff Growth Report page.

export const MAX_RANGE_DAYS = 366
export const PRESETS = [
  { id: '7d', label: '7d', days: 7 },
  { id: '30d', label: '30d', days: 30 },
  { id: '90d', label: '90d', days: 90 },
]

// Rates arrive as 0..1 ratios; null/undefined = not measurable yet.
export function formatRate(rate, digits = 1) {
  if (rate == null || Number.isNaN(Number(rate))) return 'n/a yet'
  return `${(Number(rate) * 100).toFixed(digits)}%`
}

// Same, but for table cells where "n/a" would be noisy.
export function formatRateCell(rate) {
  return rate == null ? '-' : formatRate(rate)
}

export function formatNpr(value) {
  if (value == null) return '—'
  return `NPR ${Number(value).toLocaleString(undefined, {
    maximumFractionDigits: 0,
  })}`
}

export function formatCount(value) {
  return value == null ? '—' : Number(value).toLocaleString()
}

// yyyy-MM-dd for a Date, as a plain calendar date (no timezone shifts).
export function toIsoDate(d) {
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function parseIso(s) {
  return new Date(`${s}T00:00:00Z`)
}

// Today's calendar date in Kathmandu (the report's day boundary).
export function todayKathmandu(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kathmandu',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function addDays(iso, n) {
  const d = parseIso(iso)
  d.setUTCDate(d.getUTCDate() + n)
  return toIsoDate(d)
}

export function daysInclusive(from, to) {
  return Math.round((parseIso(to) - parseIso(from)) / 86400000) + 1
}

// Preset -> inclusive range ending today ("7d" = today and the 6 days before).
export function presetRange(id, today = todayKathmandu()) {
  const p = PRESETS.find((x) => x.id === id) || PRESETS[1]
  return { from: addDays(today, -(p.days - 1)), to: today }
}

// Returns an error message for a bad custom range, or null.
export function validateRange(from, to) {
  const ok = /^\d{4}-\d{2}-\d{2}$/
  if (!ok.test(from || '') || !ok.test(to || '')) return 'Pick both dates.'
  if (from > to) return 'The start date must be on or before the end date.'
  if (daysInclusive(from, to) > MAX_RANGE_DAYS)
    return `Pick at most ${MAX_RANGE_DAYS} days.`
  return null
}

export function growthErrorMessage(
  err,
  fallback = 'Could not load the report.'
) {
  switch (err?.errorCode) {
    case 'INVALID_DATE_RANGE':
      return 'That date range is not valid. The start date must be on or before the end date.'
    case 'DATE_RANGE_TOO_LARGE':
      return `That range is too long. Pick at most ${MAX_RANGE_DAYS} days.`
    default:
      return err?.message || fallback
  }
}

function csvCell(v) {
  if (v == null) return ''
  const s = String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

// columns: [{ header, value: (row) => any }]
export function toCsv(columns, rows) {
  const lines = [columns.map((c) => csvCell(c.header)).join(',')]
  for (const r of rows)
    lines.push(columns.map((c) => csvCell(c.value(r))).join(','))
  return lines.join('\n')
}

export function downloadCsv(filename, csv) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

// Heat colour for a 0..1 rate cell (null -> no colour).
export function heatStyle(rate) {
  if (rate == null) return undefined
  const a = Math.min(1, Math.max(0, rate)) * 0.75
  return { background: `rgba(46, 125, 50, ${a.toFixed(2)})` }
}
