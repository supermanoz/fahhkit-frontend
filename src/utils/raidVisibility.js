// When the boss raid may be on screen at all. Pure rules.
//   'open'   published and not over (GET /v1/raid/current), upcoming included
//   'grace'  over for less than 24 h: results, leaderboard, rewards claim only
//   null     nothing of the raid is shown (an unclaimed reward keeps its own
//            claim button - state/raidStore.js `claim`)
import { isRaidLive, serverMs } from './raidState'

export const RAID_GRACE_MS = 24 * 60 * 60 * 1000

export function raidPhase(raid, now = Date.now()) {
  if (!raid) return null
  if (isRaidLive(raid, now)) return 'open'
  // The server's own timestamps. A defeat whose time is not known yet shows
  // nothing rather than guessing from the phone clock.
  const closed = serverMs(raid.defeated ? raid.defeatedAt : raid.endsAt)
  return Number.isFinite(closed) && now - closed < RAID_GRACE_MS
    ? 'grace'
    : null
}

// Runs count against the boss only once it has started. A backend without
// `startsAt` has no upcoming raids to tell apart.
export function isRaidStarted(raid, now = Date.now()) {
  const starts = raid?.startsAt ? serverMs(raid.startsAt) : NaN
  return !Number.isFinite(starts) || starts <= now
}

// The raid a new run may be logged against, or null.
export function fightableRaid(raid, now = Date.now()) {
  return raidPhase(raid, now) === 'open' && isRaidStarted(raid, now)
    ? raid
    : null
}
