import {
  estimateDamage,
  formatDamage,
  hpRemainingFraction,
  optimisticScore,
} from './raidState'

// The brain of the in-run boss view. Pure: no React, no DOM, no timers - the
// view feeds it a sample once a second and a server push whenever one arrives,
// and it answers with plain numbers. Keeping it out of React is the point: the
// only thing React ever hears is a PHASE change (a handful per fight).

// ---- phases ------------------------------------------------------------------
// By the share of the boss's HP still standing:
//   full     100% down to 58%   untouched look
//   hurt     below 58%          hurt look
//   critical below 25%          cracks + red tint
export const PHASE = Object.freeze({
  FULL: 'full',
  HURT: 'hurt',
  CRITICAL: 'critical',
})
export const HURT_BELOW = 0.58
export const CRITICAL_BELOW = 0.25
// The marks on the HP bar (share of HP LOST).
export const HP_TICKS = Object.freeze([0.25, 0.5, 0.75])

export function fightPhase(remaining) {
  const f = Number(remaining)
  if (!Number.isFinite(f)) return PHASE.FULL
  if (f < CRITICAL_BELOW) return PHASE.CRITICAL
  if (f < HURT_BELOW) return PHASE.HURT
  return PHASE.FULL
}

// ---- the damage-number pool --------------------------------------------------
// A fixed few nodes reused in turn: a new hit takes the next slot, so one that
// is still floating is simply recycled. Nothing is ever created or removed
// during a fight.
export const DAMAGE_POOL_SIZE = 3
export class DamagePool {
  constructor(size = DAMAGE_POOL_SIZE) {
    this.size = size
    this.cursor = 0
    this.uses = 0
  }
  // The slot index (0..size-1) for the next hit.
  next() {
    const i = this.cursor
    this.cursor = (this.cursor + 1) % this.size
    this.uses += 1
    return i
  }
}

// ---- hits ----------------------------------------------------------------------
// +20.0 once, the first time the run's average pace is inside the 4-12 min/km
// band (and there is enough distance for that average to mean something), then
// +2.0 for every km completed (every km, no cap).
export const MIN_PACE_HIT_METERS = 100
export const LOST_WINDOW_MS = 5 * 60 * 1000

// ---- boss ticks ("-3") --------------------------------------------------------
// Cosmetic: how much HP the bar has visibly lost since the last tick. At most
// one every TICK_MIN_GAP_MS; drops in between add up.
export const TICK_MIN_GAP_MS = 4000
export const BIG_TICK_HP = 10

export function createHpTicker() {
  // The lowest HP seen (never up) and the HP at the last tick.
  let low = null
  let ticked = null
  let last = -Infinity
  return (hp, t) => {
    if (!Number.isFinite(hp)) return null
    if (low == null) {
      low = ticked = hp
      return null
    }
    low = Math.min(low, hp)
    const amount = Math.round(ticked - low)
    if (amount < 1 || t - last < TICK_MIN_GAP_MS) return null
    ticked = low
    last = t
    return { amount, big: amount >= BIG_TICK_HP }
  }
}

// ---- smoothing -----------------------------------------------------------------
// The pace shown is a moving average
// over the last ~12 s of samples, so one GPS wobble cannot swing it. A sample
// whose fix is worse than ~30 m is ignored for that. Until the run has 30 s of
// moving time or 50 m, the pace is "--" and the estimate is the distance part
// only (a handful of metres says nothing about pace).
export const PACE_WINDOW_MS = 12 * 1000
export const MAX_SAMPLE_ACCURACY_M = 30
export const WARMUP_SECONDS = 30
export const WARMUP_METERS = 50
// Less distance than this inside the window is no basis for a pace.
const MIN_WINDOW_METERS = 8

// ---- the HP bar never goes backwards ---------------------------------------
// Displayed HP = min(previous displayed HP, server HP - my estimated damage).
// The hold is released - the bar may follow the number again, and the hold
// starts over from there - only when the server's score has risen by at least
// my estimate (my hit is in it) or HP_HOLD_MAX_MS has passed.
export const HP_HOLD_MAX_MS = 6 * 60 * 1000

export function createFightEngine({
  targetScore = 0,
  serverScore = 0,
  myRunCounted = false,
  heroPaceMult = 1,
  heroBaseEffortMult = 1,
  now = Date.now(),
} = {}) {
  let target = Number(targetScore) || 0
  let server = Math.max(0, Number(serverScore) || 0)
  let counted = Boolean(myRunCounted)
  let defeated = false
  // [time, score] of every distinct server number seen, oldest first.
  let history = [[now, server]]
  let distance = 0
  let movingSeconds = 0
  // The moving time at the last sample where the distance grew.
  let creditedSeconds = 0
  let estimate = estimateDamage({ distanceMeters: 0, movingSeconds: 0 })
  // [t, distance, movingSeconds] of the good samples of the last PACE_WINDOW_MS.
  let paceWindow = []
  let smoothPace = null
  // The HP the bar shows is held (see the notes at HP_HOLD_MAX_MS): the score
  // it stands at, and what the hold started from.
  let shownScore = null
  let holdServer = server
  let holdSince = now
  let paceHitDone = false
  let kmDone = 0
  let phase = fightPhase(
    hpRemainingFraction(
      optimisticScore({ serverScore: server, targetScore: target }),
      target
    )
  )

  const viewListeners = new Set()
  const phaseListeners = new Set()

  const mults = { heroPaceMult, heroBaseEffortMult }
  const estimateAt = (meters, seconds) =>
    estimateDamage({
      distanceMeters: meters,
      movingSeconds: seconds,
      ...mults,
    })

  // The score the bar should show after the hold rules (higher = less HP).
  function hpScore(t) {
    const candidate = optimisticScore({
      serverScore: server,
      targetScore: target,
      myEstimate: estimate.total,
      myRunCounted: counted,
    })
    if (shownScore == null) {
      shownScore = candidate
      return shownScore
    }
    const released =
      (estimate.total > 0 && server - holdServer >= estimate.total) ||
      t - holdSince >= HP_HOLD_MAX_MS
    if (released) {
      shownScore = candidate
      holdServer = server
      holdSince = t
    } else {
      shownScore = Math.max(shownScore, candidate)
    }
    return shownScore
  }

  const warm = () =>
    movingSeconds >= WARMUP_SECONDS || distance >= WARMUP_METERS

  // The damage shown: the distance part only while warming up, then exactly
  // what the server will score - the pace part from the RUN's average pace.
  // (Audit: a 12 s window on distance that arrives in lumps swung the pace part
  // between 20 and 0 on stops, noise and slow walks, and ended up to 4 points
  // away from the final damage. The smoothed pace is for display only.)
  // The average is read at the moment the distance last grew: the tracker
  // credits distance in lumps every few seconds, and time that has passed since
  // the last lump would otherwise make the average sag until the next one.
  function displayEstimate() {
    const raw = estimateAt(distance, creditedSeconds || movingSeconds)
    if (!warm()) return { ...raw, total: raw.effort, pace: 0, paceScore: 0 }
    return raw
  }

  function lostInWindow(t) {
    // The server number now vs the newest number that is at least 5 minutes
    // old; before that, the oldest number we have.
    const latest = history[history.length - 1][1]
    let base = history[0][1]
    for (const [at, score] of history) {
      if (at <= t - LOST_WINDOW_MS) base = score
      else break
    }
    return Math.max(0, latest - base)
  }

  function view(t) {
    const score = hpScore(t)
    const remaining = defeated ? 0 : hpRemainingFraction(score, target)
    const lost = lostInWindow(t)
    return {
      remaining,
      phase,
      hpLeft: Math.max(0, Math.round(target - score)),
      target,
      damage: estimate.total,
      damageText: formatDamage(estimate.total),
      distance,
      movingSeconds,
      // The smoothed pace, or null (shown as "--") while warming up.
      avgPace: warm() ? smoothPace : null,
      lost,
      lostText:
        lost >= 1
          ? `Boss lost ${Math.round(lost).toLocaleString()} HP in the last 5 min`
          : '',
    }
  }

  function setPhase(next) {
    if (next === phase) return
    phase = next
    phaseListeners.forEach((l) => l())
  }

  function publish(t, events) {
    const v = view(t)
    setPhase(fightPhase(v.remaining))
    v.phase = phase
    viewListeners.forEach((l) => l(v, events))
    return v
  }

  return {
    // Once a second: { distance (m), movingSeconds }. Returns the hits it made.
    sample(
      { distance: d = 0, movingSeconds: s = 0, accuracy = null } = {},
      t = Date.now()
    ) {
      // Never backwards: the tracker may re-classify moving time or take a
      // vehicle stretch back (audit: time dropped 73 s -> 72 s on noisy GPS).
      const grew = (Number(d) || 0) > distance
      distance = Math.max(distance, Number(d) || 0)
      movingSeconds = Math.max(movingSeconds, Number(s) || 0)
      if (grew) creditedSeconds = movingSeconds
      // A poor fix is not a basis for pace or damage: time and distance still
      // show, the smoothing and the estimate wait for a good one.
      const poorFix =
        accuracy != null &&
        Number.isFinite(Number(accuracy)) &&
        Number(accuracy) > MAX_SAMPLE_ACCURACY_M
      const raw = estimateAt(distance, movingSeconds)
      if (!poorFix) {
        paceWindow.push([t, distance, movingSeconds])
        while (paceWindow.length > 1 && paceWindow[0][0] < t - PACE_WINDOW_MS) {
          paceWindow.shift()
        }
        const [, d0, s0] = paceWindow[0]
        const dd = distance - d0
        smoothPace =
          paceWindow.length > 1 && dd >= MIN_WINDOW_METERS
            ? (movingSeconds - s0) / 60 / (dd / 1000)
            : distance > 0
              ? movingSeconds / 60 / (distance / 1000)
              : null
        estimate = displayEstimate()
      }
      const events = []
      // The +X hits follow the run's own average: one when pace damage starts.
      if (
        !poorFix &&
        !paceHitDone &&
        distance >= MIN_PACE_HIT_METERS &&
        raw.paceScore > 0
      ) {
        paceHitDone = true
        events.push({ kind: 'pace', amount: raw.pace })
      }
      const km = Math.floor(distance / 1000)
      while (kmDone < km) {
        kmDone += 1
        // 2.0 per km (x hero multiplier), for every km run.
        const gain =
          estimateAt(kmDone * 1000, 1).effort -
          estimateAt((kmDone - 1) * 1000, 1).effort
        if (gain > 0) events.push({ kind: 'km', amount: gain, km: kmDone })
      }
      publish(t, events)
      return events
    },
    // {currentScore,targetScore,defeated}: the server's HP (every ~5 min).
    setServer(live, t = Date.now()) {
      if (!live) return
      const score = Math.max(0, Number(live.currentScore) || 0)
      if (Number(live.targetScore) > 0) target = Number(live.targetScore)
      if (live.defeated) defeated = true
      // Only ever down: a late or repeated push cannot bring HP back up.
      if (score > server) {
        server = score
        history.push([t, server])
        // Nothing older than the window plus one anchor is ever needed.
        while (history.length > 2 && history[1][0] <= t - LOST_WINDOW_MS) {
          history.shift()
        }
      }
      publish(t, [])
    },
    // The server's number now includes my run: stop adding my own estimate.
    setMyRunCounted(value, t = Date.now()) {
      const next = Boolean(value)
      if (next === counted) return
      counted = next
      // The server's number now holds my hit: that is the release condition
      // (its score includes my estimate), so the hold starts over.
      if (next) shownScore = null
      holdServer = server
      holdSince = t
      publish(t, [])
    },
    getView: (t = Date.now()) => view(t),
    getPhase: () => phase,
    subscribe(fn) {
      viewListeners.add(fn)
      return () => viewListeners.delete(fn)
    },
    // useSyncExternalStore pair: fires ONLY when the phase changes.
    subscribePhase(fn) {
      phaseListeners.add(fn)
      return () => phaseListeners.delete(fn)
    },
  }
}
