// THE one place a territory area becomes text, and the ONLY place areas are
// converted. The backend sends every area in square meters (totalAreaSqMeters,
// areaSqMeters, areaDeltaSqMeters, enclosedAreaSqMeters, shieldMaxAreaSqMeters,
// ...); the UI shows them all in km² (= m² / 1,000,000). Nothing else in the
// app converts or sums areas.
//
//   0 / null / junk  -> "0 km²"
//   < 0.01 km²       -> 4 decimals   (2,776 m²   -> "0.0028 km²")
//   0.01 - < 1 km²   -> 3 decimals   (465,000 m² -> "0.465 km²")
//   >= 1 km²         -> 2 decimals + thousands separators ("1,250.00 km²")
// Rounded (not truncated). A non-zero area never shows as "0.00 km²"; one so
// small it rounds to zero at 4 decimals reads "<0.0001 km²".
// `signed: true` (area deltas: captured / lost) prefixes "+" / "−".

const nf = (digits) => ({
  minimumFractionDigits: digits,
  maximumFractionDigits: digits,
})

function kmText(km) {
  const fmt = (d) => km.toLocaleString('en-US', nf(d))
  // Pick the bucket from the value AFTER rounding, so 0.99996 km² reads
  // "1.00 km²" rather than "1.000".
  if (km >= 0.9995) return fmt(2)
  if (km >= 0.00995) return fmt(3)
  const four = fmt(4)
  return Number(four) === 0 ? '<0.0001' : four
}

export function formatArea(valueSqMeters, { signed = false } = {}) {
  const raw =
    typeof valueSqMeters === 'string' ? Number(valueSqMeters) : valueSqMeters
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw === 0) {
    return '0 km²'
  }
  const text = `${kmText(Math.abs(raw) / 1_000_000)} km²`
  if (!signed) return raw < 0 ? '0 km²' : text
  return `${raw < 0 ? '−' : '+'}${text}`
}

// Compact coverage text for shield tiers: whole m² below 1 km², km² from 1 km²
// up ("Up to 500 m²", "Up to 1 km²", "5 km²"). Same source number (m²) as
// formatArea; only the unit choice differs.
export function formatAreaCompact(valueSqMeters) {
  const raw = Number(valueSqMeters)
  if (!Number.isFinite(raw) || raw <= 0) return '0 m²'
  if (raw < 1_000_000) return `${Math.round(raw).toLocaleString('en-US')} m²`
  const km = raw / 1_000_000
  const text = Number.isInteger(km)
    ? km.toLocaleString('en-US')
    : km.toLocaleString('en-US', { maximumFractionDigits: 2 })
  return `${text} km²`
}
