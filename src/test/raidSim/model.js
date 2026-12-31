// Independent re-statement of the backend's boss raid rules, written from the code of
// supermanoz/fahhkit @ feature/territory-game 9010c48. See docs/raid-audit.md for file:line.
// It never imports app code: the point is to have a second opinion to compare against.

export const RULES = {
  paceWeight: 20,
  effortPerKm: 2,
  paceFast: 4, // min/km
  paceSlow: 12, // min/km
  elevationMax: 24.5,
  elevationFullGain: 500,
  heroes: { Blaze: { pace: 1.05 }, Bolt: { effort: 1.15 }, Phantom: {} },
  maxSustainedSpeed: 12, // m/s
}

// ElevationCalculator: 5-sample moving average, then 2 m hysteresis.
export function elevationGain(altitudes) {
  if (altitudes.length < 2) return 0
  const smooth = altitudes.map((_, i) => {
    const win = altitudes.slice(
      Math.max(0, i - 2),
      Math.min(altitudes.length, i + 3)
    )
    return win.reduce((a, b) => a + b, 0) / win.length
  })
  let gain = 0
  let ref = smooth[0]
  for (const a of smooth) {
    if (a - ref >= 2) {
      gain += a - ref
      ref = a
    } else if (a - ref <= -2) ref = a
  }
  return gain
}

export function damageOf({
  distanceM,
  durationS,
  hero = null,
  altitudes = null,
}) {
  const km = distanceM / 1000
  const pace = durationS / 60 / km
  const mult = RULES.heroes[hero] || {}
  const paceDamage =
    RULES.paceWeight *
    Math.max(0, (RULES.paceSlow - pace) / (RULES.paceSlow - RULES.paceFast)) *
    (mult.pace || 1)
  const effortDamage = RULES.effortPerKm * km * (mult.effort || 1)
  const gain = altitudes ? elevationGain(altitudes) : 0
  const elevationDamage =
    gain > 0
      ? RULES.elevationMax * Math.min(1, gain / RULES.elevationFullGain)
      : 0
  return {
    pace,
    paceDamage,
    effortDamage,
    elevationDamage,
    total: paceDamage + effortDamage + elevationDamage,
  }
}

const dayKey = (run) => `${run.player}|${run.event}|${run.day}`

// Submits runs in order, as the server would: returns one verdict per run.
export function judgeRuns(scenario, runs) {
  const players = Object.fromEntries(scenario.players.map((p) => [p.id, p]))
  const usedDays = new Set()
  return runs.map((run) => {
    const player = players[run.player]
    const reject = (code) => ({
      key: run.key,
      player: run.player,
      accepted: false,
      code,
      damage: 0,
    })
    if (run.kind === 'trainingLinked') return reject('INVALID_RUN_MODE')
    if (run.kind === 'treadmill') return reject('EMPTY_POINTS')
    if (player.payment !== 'PAID') return reject('PAID_REGISTRATION_REQUIRED')
    if (usedDays.has(dayKey(run))) return reject('RAID_ALREADY_FOUGHT_TODAY')
    usedDays.add(dayKey(run))
    // Sustained speed: the average, or the trace itself, faster than 12 m/s. The run is still
    // stored (and still uses the day), but scores nothing.
    const cheat =
      run.kind === 'speeding' ||
      run.distanceM / run.durationS > RULES.maxSustainedSpeed
    const dmg = damageOf({ ...run, hero: player.hero })
    return {
      key: run.key,
      player: run.player,
      accepted: true,
      code: null,
      outcome: cheat ? 'CHEAT_DETECTED' : 'NON_TERRITORY_SCORED',
      damage: cheat ? 0 : dmg.total,
    }
  })
}

export function leaderboard(verdicts, targetScore) {
  const byPlayer = new Map()
  for (const v of verdicts) {
    if (v.outcome !== 'NON_TERRITORY_SCORED') continue
    byPlayer.set(v.player, (byPlayer.get(v.player) || 0) + v.damage)
  }
  return [...byPlayer.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([userId, damage], i) => ({
      rank: i + 1,
      userId,
      damage,
      shareOfTarget: damage / targetScore,
    }))
}

export const total = (verdicts) =>
  verdicts.reduce((sum, v) => sum + v.damage, 0)

// What the defeat payout grants each participant (RaidRewardServiceImpl.payout / grantRewards).
export function payout(scenario, board) {
  const players = Object.fromEntries(scenario.players.map((p) => [p.id, p]))
  const { automatic, choice } = scenario.rewards
  const out = {}
  for (const { userId, damage } of board) {
    const eligible = automatic.filter((r) => damage >= r.min)
    const grant = {
      xp: 0,
      coins: 0,
      items: [],
      refunds: 0,
      hasChoice: false,
      options: [],
    }
    for (const r of eligible) {
      if (r.type === 'XP') grant.xp += r.amount
      else if (r.type === 'FAHHCOIN') grant.coins += r.amount
      else if ((players[userId].owns || []).includes(r.item))
        grant.refunds += Math.floor(scenario.items[r.item] / 2)
      else grant.items.push(r.item)
    }
    grant.options = choice.options
      .filter((o) => damage >= o.min)
      .map((o) => o.key)
    grant.hasChoice = grant.options.length > 0
    out[userId] = grant
  }
  return out
}
