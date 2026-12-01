// Server streakCount -> whole days >= 1, else 0 (null / undefined / 0 /
// negative / junk all mean "no streak": nothing is shown).
export function streakOf(count) {
  const n = typeof count === 'string' ? Number(count) : count
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 0
}
