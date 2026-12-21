// TEMPORARY (do not commit): what the last /v1/raid/latest call did, shown at
// the bottom of the "Coming soon" dialog when raidDebugOn(). Remove this file,
// its two call sites (api/raid.js, state/raidStore.js) and the dialog line.
import { useSyncExternalStore } from 'react'
import { getActiveApiBaseUrl } from '../../api/client'

export function raidDebugOn() {
  if (import.meta.env.MODE !== 'production') return true
  try {
    return new URLSearchParams(window.location.search).get('raidDebug') === '1'
  } catch {
    return false
  }
}

let last = null
const subs = new Set()
export function noteRaidCall(patch) {
  if (!raidDebugOn()) return
  last = { ...last, ...patch }
  subs.forEach((s) => s())
}
const subscribe = (s) => (subs.add(s), () => subs.delete(s))
export const useRaidDebug = () => useSyncExternalStore(subscribe, () => last)

export function describeRaidCall(d) {
  if (!d?.at) return 'no /v1/raid/latest call yet'
  const t = new Date(d.at).toLocaleTimeString()
  const http = d.error
    ? `ERROR ${d.status || 0} ${d.error}`
    : `OK ${d.status}, body ${d.bodyNull ? 'NULL' : 'present'}`
  const gate =
    d.gated == null
      ? ''
      : d.gated
        ? ' | gate: raid dropped (entered=' + String(d.entered) + ')'
        : ' | gate: passed'
  return `${getActiveApiBaseUrl()} | ${http} | ${t}${gate}`
}
