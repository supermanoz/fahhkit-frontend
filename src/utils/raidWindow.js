// A raid event's window as the event lists and detail page see it.
import { serverMs } from './raidState'

export function isRaidOver(event, now = Date.now()) {
  if (event?.type !== 'RAID' || !event.raidEndsAt) return false
  const ends = serverMs(event.raidEndsAt)
  return Number.isFinite(ends) && ends <= now
}
