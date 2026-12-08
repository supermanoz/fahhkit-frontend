// Lifetime distance (backend `totalKm`, already in km, 2 decimals, 0 if no
// runs). 0 / null / junk -> "0 km", never blank. Above 100 km: 1 decimal with
// thousands separators ("128.4 km", "1,200.9 km"); below: up to 2 decimals,
// trailing zeros dropped ("5.5 km").
export function formatKm(value) {
  const n = typeof value === 'string' ? Number(value) : value
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return '0 km'
  const text =
    n > 100
      ? n.toLocaleString('en-US', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })
      : n.toLocaleString('en-US', { maximumFractionDigits: 2 })
  return `${text} km`
}
