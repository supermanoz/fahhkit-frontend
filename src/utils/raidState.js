import { getDisplayName } from './playerName'

// Pure rules of the boss raid - no React, no network - so every screen (chip,
// raid screen, fight view, popups) reads the SAME answer and they can never
// disagree. The server stays the only authority on the real numbers; the
// damage estimate below is only ever shown as an estimate and is replaced by
// the server's number on the result.

// "Sat 3 Jan, 18:00": a backend time on the Nepal clock, the same on any phone.
export function formatNepalTime(value) {
  const ms = serverMs(value)
  if (!Number.isFinite(ms)) return ''
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kathmandu',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(ms)
}

// A raid is live until it is defeated or its end time passes.
// The backend's times are Nepal time written WITHOUT an offset (its
// ServerTime.ZONE); read as-is they would shift by the phone's time zone.
const HAS_ZONE = /(Z|[+-]\d\d:?\d\d)$/
export function serverMs(value) {
  const local = typeof value === 'string' && /T\d\d:\d\d/.test(value)
  return new Date(
    local && !HAS_ZONE.test(value) ? `${value}+05:45` : value
  ).getTime()
}

export function isRaidLive(raid, now = Date.now()) {
  if (!raid || raid.defeated) return false
  const ends = serverMs(raid.endsAt)
  return Number.isFinite(ends) && ends > now
}

// Milliseconds left (0 when over or unknown).
export function raidMsLeft(raid, now = Date.now()) {
  const ends = serverMs(raid?.endsAt)
  return Number.isFinite(ends) ? Math.max(0, ends - now) : 0
}

// ---- one attack per calendar day, NEPAL time (Asia/Kathmandu) ---------------
// The server counts the Nepal date of the run's start, wherever the phone is.
// Nepal is UTC+5:45 with no summer time.
const NEPAL_OFFSET_MS = 345 * 60 * 1000
const DAY_MS = 24 * 3600 * 1000
// `iHaveFought` still means "ever fought"; today's state is separate.
export const nepalDayKey = (ms = Date.now()) =>
  new Date(ms + NEPAL_OFFSET_MS).toISOString().slice(0, 10)
// Was a run that started at `startedAt` (ISO / Date / ms) started on `now`'s
// Nepal date? Yesterday's never counts.
export function startedToday(startedAt, now = Date.now()) {
  if (startedAt == null) return false
  const t = serverMs(startedAt)
  return Number.isFinite(t) && nepalDayKey(t) === nepalDayKey(now)
}
// Ms from `now` to the next Nepal midnight (> 0).
export function msUntilNepalMidnight(now = Date.now()) {
  return DAY_MS - ((now + NEPAL_OFFSET_MS) % DAY_MS)
}
// Is there another attack to come after today's? The next one opens at the next
// Nepal midnight (nextAttackAt); a raid that is defeated, or that ends at or
// before that moment, has none - "come back tomorrow" would be a lie.
export function nextAttackAt(now = Date.now()) {
  return now + msUntilNepalMidnight(now)
}
export function hasAttackTomorrow(raid, now = Date.now()) {
  if (!raid || raid.defeated) return false
  const ends = serverMs(raid.endsAt)
  return Number.isFinite(ends) && ends > nextAttackAt(now)
}
// The server's `attackedToday` (when it sends one) says the player attacked
// today. It was true on the day it was read: after Nepal midnight it is stale
// until the next read (the store stamps `attackedDay`).
export function isAttackedToday(raid, now = Date.now()) {
  if (!raid || raid.attackedToday !== true) return false
  return raid.attackedDay == null || raid.attackedDay === nepalDayKey(now)
}

export const RAID_ACTION = Object.freeze({
  JOIN: 'join',
  PAY: 'pay',
  FIGHT: 'fight',
  ATTACKED: 'attacked',
  UPCOMING: 'upcoming',
  DEFEATED: 'defeated',
})

// What the big button on the raid screen is. `entryFee` (number, 0 / absent =
// free) is not on the raid itself: the screen takes it from the event.
//   over (defeated or ended)  -> DEFEATED (shows my damage + rank if I fought)
//   attacked today            -> ATTACKED (one attack per day: back tomorrow)
//   not registered            -> PAY if the raid has an entry fee, else JOIN
//   entered, not started      -> UPCOMING
//   registered, not fought    -> FIGHT
export function raidAction(
  raid,
  {
    entryFee = 0,
    now = Date.now(),
    attackedToday = isAttackedToday(raid, now),
  } = {}
) {
  if (!raid) return null
  if (!isRaidLive(raid, now)) return RAID_ACTION.DEFEATED
  if (attackedToday) return RAID_ACTION.ATTACKED
  const starts = raid.startsAt ? serverMs(raid.startsAt) : NaN
  // Before the start, `entered` is as good as registered: nothing to do but wait.
  if (starts > now && (raid.iAmRegistered || raid.entered === true)) {
    return RAID_ACTION.UPCOMING
  }
  if (!raid.iAmRegistered) {
    return entryFee > 0 ? RAID_ACTION.PAY : RAID_ACTION.JOIN
  }
  return RAID_ACTION.FIGHT
}

// Share of the boss's HP still standing, 0..1 (1 = untouched).
export function hpRemainingFraction(currentScore, targetScore) {
  const target = Number(targetScore)
  if (!(target > 0)) return 1
  const dealt = Math.max(0, Number(currentScore) || 0)
  return Math.min(1, Math.max(0, 1 - dealt / target))
}

// Below this share of HP left the boss cracks and turns red.
// Whole percent for the screen. A boss with any HP left never reads "0%".
export function hpPercentLeft(fraction) {
  return fraction > 0 ? Math.max(1, Math.round(fraction * 100)) : 0
}

export const CRITICAL_HP_FRACTION = 0.25
// The view only changes when this flips, never per tick.
export function hpPhase(remainingFraction) {
  return remainingFraction < CRITICAL_HP_FRACTION ? 'critical' : 'normal'
}

// The server pushes HP only about every 5 minutes. Until my own run is in the
// server's number, the fight view adds my estimated hit on top of it.
export function optimisticScore({
  serverScore,
  targetScore,
  myEstimate = 0,
  myRunCounted = false,
}) {
  const base = Math.max(0, Number(serverScore) || 0)
  const total = base + (myRunCounted ? 0 : Math.max(0, myEstimate || 0))
  const target = Number(targetScore)
  return target > 0 ? Math.min(total, target) : total
}

// A live push ({currentScore,targetScore,defeated,defeatedAt}) onto the raid I
// hold. HP only ever goes down and a defeat is never undone, so a late or
// out-of-order push cannot bring the boss back.
export function mergeLiveRaid(raid, live) {
  if (!raid || !live) return raid
  const currentScore = Math.max(
    Number(raid.currentScore) || 0,
    Number(live.currentScore) || 0
  )
  const targetScore =
    Number(live.targetScore) > 0 ? live.targetScore : raid.targetScore
  const defeated = Boolean(raid.defeated || live.defeated)
  if (
    currentScore === raid.currentScore &&
    targetScore === raid.targetScore &&
    defeated === raid.defeated
  ) {
    return raid
  }
  return {
    ...raid,
    currentScore,
    targetScore,
    defeated,
    defeatedAt: live.defeatedAt ?? raid.defeatedAt,
  }
}

// "2d 5h" / "5h 12m" / "12m" / "under 1m" (0 = "ended"). Display only.
export function formatTimeLeft(ms) {
  const total = Math.floor((Number(ms) || 0) / 60000)
  if (total <= 0) return Number(ms) > 0 ? 'under 1m' : 'ended'
  const d = Math.floor(total / 1440)
  const h = Math.floor((total % 1440) / 60)
  const m = total % 60
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${m}m`
  return `${m}m`
}

// HP still standing as a whole number (never 0 while the boss is alive).
export function remainingHp(raid) {
  const target = Number(raid?.targetScore) || 0
  if (raid?.defeated) return 0
  const left = target - (Number(raid?.currentScore) || 0)
  return Math.max(0, Math.ceil(left))
}

// The fighters list, whatever wrapper the server puts it in -> rows for the
// screen: [{ key, rank, name, photo, damage, isMe }]. Names follow the app's
// one naming rule (nickname, else first name).
export function normalizeTopFighters(resp, myUserId = null) {
  const list = Array.isArray(resp)
    ? resp
    : resp?.content || resp?.entries || resp?.items || []
  if (!Array.isArray(list)) return []
  return list.map((row, i) => {
    const userId = row?.userId ?? row?.athleteId ?? row?.id ?? null
    const damage = Number(row?.damage ?? row?.score ?? row?.totalScore)
    return {
      key: userId ?? `row-${i}`,
      rank: Number(row?.rank) > 0 ? Number(row.rank) : i + 1,
      name: getDisplayName(row, 'Runner'),
      photo:
        row?.profilePictureUrl ||
        row?.profilePhotoUrl ||
        row?.photoUrl ||
        row?.avatarUrl ||
        null,
      damage: Number.isFinite(damage) ? damage : 0,
      isMe: myUserId != null && userId != null && userId === myUserId,
    }
  })
}

// ---- damage ------------------------------------------------------------------
// The backend's boss-fight rules, for the live estimate while running:
//   pace   20 * max(0, (12 - min/km) / 8): 0 at 12:00 or slower, 20 at 4:00,
//          and it keeps growing for anything faster
//   effort 2 per km, no cap
// The server also adds elevation points (up to 24.5) once the run is uploaded;
// there is no altitude to estimate them from here, so the final number can
// only be higher than this.
export const PACE_BAND_FAST = 4
export const PACE_BAND_SLOW = 12
const PACE_POINTS = 20
const EFFORT_POINTS_PER_KM = 2

export function paceScore(avgPaceMinPerKm) {
  const p = Number(avgPaceMinPerKm)
  if (!Number.isFinite(p) || p <= 0) return 0
  return Math.max(0, (PACE_BAND_SLOW - p) / (PACE_BAND_SLOW - PACE_BAND_FAST))
}

export function estimateDamage({
  distanceMeters,
  movingSeconds,
  heroPaceMult = 1,
  heroBaseEffortMult = 1,
}) {
  const km = Math.max(0, Number(distanceMeters) || 0) / 1000
  const secs = Math.max(0, Number(movingSeconds) || 0)
  if (km <= 0) return { total: 0, pace: 0, effort: 0, paceScore: 0 }
  const score = paceScore(secs / 60 / km)
  const pace = PACE_POINTS * score * heroPaceMult
  const effort = EFFORT_POINTS_PER_KM * km * heroBaseEffortMult
  return { total: pace + effort, pace, effort, paceScore: score }
}

// One decimal, always (+20.0, 2.4): damage per run is small, so no rounding
// to whole numbers and no inflated look. Unknown -> a dash.
export function formatDamage(value) {
  if (value == null || value === '') return '—'
  const n = Number(value)
  return Number.isFinite(n) ? n.toFixed(1) : '—'
}

// ---- the fight's result ----------------------------------------------------

// The damage the SERVER gave a raid run: pace part + base-effort part of its
// run score. Falls back to the plain total (a raid run's score is only those
// two parts) and to null while the score has not arrived.
export function raidDamageOf(breakdown) {
  if (!breakdown) return null
  const pace = Number(breakdown.paceComponent)
  const effort = Number(breakdown.baseEffortComponent)
  const hasPace = breakdown.paceComponent != null && Number.isFinite(pace)
  const hasEffort =
    breakdown.baseEffortComponent != null && Number.isFinite(effort)
  if (hasPace || hasEffort) {
    // Elevation points count against the boss too.
    const climb = Number(breakdown.elevationComponent) || 0
    return (hasPace ? pace : 0) + (hasEffort ? effort : 0) + climb
  }
  const total = Number(breakdown.totalScore)
  return breakdown.totalScore != null && Number.isFinite(total) ? total : null
}

// "0.5% of the boss" from a 0..1 share of the boss's HP (the server's
// shareOfTarget). Under 0.1% reads "<0.1%"; unknown -> null.
export function formatShareOfBoss(share) {
  const n = Number(share)
  if (share == null || !Number.isFinite(n) || n < 0) return null
  if (n === 0) return '0%'
  const pct = n * 100
  if (pct < 0.1) return '<0.1%'
  return `${pct >= 10 ? Math.round(pct) : pct.toFixed(1)}%`
}

// One pair of surrounding straight or curly quotes off a tagline, so the
// display quotes the screen adds never double up. Inner quotes are kept.
const QUOTE_PAIRS = [
  ['"', '"'],
  ["'", "'"],
  ['\u201C', '\u201D'],
  ['\u2018', '\u2019'],
  ['\u201E', '\u201C'],
  ['\u00AB', '\u00BB'],
]
export function cleanTagline(text) {
  const t = String(text ?? '').trim()
  if (t.length < 2) return t
  for (const [open, close] of QUOTE_PAIRS) {
    if (t.startsWith(open) && t.endsWith(close)) return t.slice(1, -1).trim()
  }
  return t
}
