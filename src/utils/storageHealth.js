// "The phone can't save my run": a tiny shared flag, per writer (`source`), so
// one writer succeeding never hides another's failure. The connection banner
// shows it so the player knows before a run is at risk.
//   kind 'full'  storage full / blocked
//   kind 'db'    the run database failed; the run is kept in the backup store
const problems = new Map() // source -> kind
let problem = null
const listeners = new Set()

function publish() {
  const kinds = [...problems.values()]
  const next = kinds.includes('full') ? 'full' : (kinds[0] ?? null)
  if (next === problem) return
  problem = next
  listeners.forEach((l) => l(problem))
}

export function getStorageProblem() {
  return problem
}
export function reportStorageProblem(kind = 'full', source = 'active') {
  problems.set(source, kind)
  publish()
}
export function clearStorageProblem(source = 'active') {
  if (problems.delete(source)) publish()
}
export function subscribeStorageProblem(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
