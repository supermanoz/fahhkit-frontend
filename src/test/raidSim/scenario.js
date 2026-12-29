// Deterministic 250-player raid: same seed, same players, same runs.
// Times are relative (days before today + minute of day) so the data never goes stale.
import { damageOf, judgeRuns, total } from './model'

export const SEED = 20261229

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function buildScenario(seed = SEED) {
  const rnd = mulberry32(seed)
  const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1))
  const players = []
  const runs = []
  const late = [] // submitted after the boss has fallen

  const hero = () => {
    const r = rnd()
    return r < 0.6 ? null : r < 0.75 ? 'Blaze' : r < 0.9 ? 'Bolt' : 'Phantom'
  }
  const add = (group, extra = {}) => {
    const n = players.length + 1
    const p = {
      id: `P${String(n).padStart(3, '0')}`,
      group,
      payment: 'PAID',
      hero: hero(),
      owns: [],
      ...extra,
    }
    players.push(p)
    return p
  }
  const run = (player, distanceM, secPerKm, extra = {}) => {
    const r = {
      key: `R${String(runs.length + late.length + 1).padStart(3, '0')}`,
      player: player.id,
      event: 'main',
      day: 2,
      minute: 360 + (players.length % 600),
      distanceM,
      durationS: Math.round((distanceM / 1000) * secPerKm),
      kind: 'normal',
      ...extra,
    }
    ;(extra.late ? late : runs).push(r)
    return r
  }

  // 180 x exactly 5 km, 4:00 - 12:00/km, edges first.
  const edges = [239, 240, 720, 721, 1200]
  for (let i = 0; i < 180; i++) {
    const p = add('exact5k', i < 5 ? { hero: null } : {})
    // Four identical runners (no hero) so the leaderboard always has a tie.
    const tie = i >= 5 && i < 9
    if (tie) p.hero = null
    const pace = i < 5 ? edges[i] : tie ? 330 : int(240, 720)
    const climb = i >= 20 && i % 10 === 0 ? [50, 250, 600][(i / 10) % 3] : 0
    const extra = {}
    if (climb) {
      const n = Math.ceil((5 * pace) / 20) + 1
      extra.altitudes = Array.from(
        { length: n },
        (_, k) => Math.round((1300 + (climb * k) / (n - 1)) * 10) / 10
      )
    }
    run(p, 5000, pace, extra)
  }
  for (let i = 0; i < 15; i++)
    run(add('short'), i % 2 ? 4900 : 3000, int(270, 600))
  for (let i = 0; i < 15; i++)
    run(add('long'), [7000, 10000, 21097][i % 3], int(270, 480))
  ;[42195, 42195, 50000, 80000, 100000].forEach((d) =>
    run(add('ultra'), d, int(330, 480))
  )

  for (let i = 0; i < 10; i++) {
    const p = add('twiceSameDay')
    run(p, 5000, int(300, 480), { day: 3, minute: 420 })
    run(p, 5000, int(300, 480), { day: 3, minute: 1080 })
  }
  for (let i = 0; i < 10; i++) {
    const p = add('separateDays')
    // Player 0 straddles midnight: 23:30 and 00:10, two calendar days 40 minutes apart.
    const times =
      i === 0
        ? [
            [4, 1410],
            [3, 10],
            [2, 420],
          ]
        : [
            [4, 420],
            [3, 420],
            [2, 420],
          ]
    times.forEach(([day, minute]) =>
      run(p, 5000, int(300, 480), { day, minute })
    )
  }
  for (let i = 0; i < 15; i++) add('neverRan')

  // Invalid / suspicious runs.
  ;[
    'gpsJump',
    'gpsJump',
    'speeding',
    'speeding',
    'treadmill',
    'trainingLinked',
    'perfectPace',
    'perfectPace',
    'inflated',
    'inflated',
  ].forEach((kind) => {
    const p = add('flagged')
    if (kind === 'inflated')
      run(p, 42195, 100, { kind }) // 10 m/s claimed over a 200 m trace
    else run(p, 5000, kind === 'perfectPace' ? 240 : 300, { kind })
  })

  ;[
    'PENDING',
    'PENDING',
    'PENDING',
    'FAILED',
    'FAILED',
    'REFUNDED',
    'REFUNDED',
    'CANCELLED',
    'NONE',
    'NONE',
  ].forEach((payment) => run(add('notPaid', { payment }), 5000, 330))

  // After the boss falls: five regulars and two no-shows fight today.
  players
    .filter((p) => p.group === 'separateDays')
    .slice(0, 5)
    .forEach((p) => run(p, 10000, 300, { late: true, day: 0 }))
  players
    .filter((p) => p.group === 'neverRan')
    .slice(0, 2)
    .forEach((p) => run(p, 10000, 300, { late: true, day: 0 }))

  // Some players already own reward items.
  players
    .filter((p, i) => i % 9 === 0 && p.payment === 'PAID')
    .forEach((p) => p.owns.push('badge'))
  players
    .filter((p, i) => i % 13 === 0 && p.payment === 'PAID')
    .forEach((p) => p.owns.push('raidHero'))

  // Deterministic shuffle of submit order (same-player pairs keep their relative order by sort below).
  const order = runs
    .map((r, i) => ({ r, k: rnd(), i }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.r)

  const scenario = {
    seed,
    players,
    runs: order,
    lateRuns: late,
    items: { badge: 301, frame: 400, raidHero: 500 },
    rewards: {
      automatic: [
        { key: 'xp', type: 'XP', amount: 100, min: 0 },
        { key: 'coins', type: 'FAHHCOIN', amount: 50, min: 0 },
        { key: 'bonus', type: 'FAHHCOIN', amount: 100, min: 25 },
        { key: 'badge', type: 'STORE_ITEM', item: 'badge', min: 0 },
        { key: 'hero', type: 'HERO', item: 'raidHero', min: 40 },
      ],
      choice: {
        label: 'Spoils',
        maxPicks: 1,
        options: [
          {
            key: 'optCoins',
            type: 'FAHHCOIN',
            amount: 200,
            min: 0,
            isDefault: true,
          },
          { key: 'optXp', type: 'XP', amount: 500, min: 20 },
          { key: 'optFrame', type: 'STORE_ITEM', item: 'frame', min: 40 },
        ],
      },
      claimWindowHours: 24,
    },
  }
  // Beatable but not trivial: 85% of everything the valid runs add up to.
  scenario.targetScore = Math.floor(total(judgeRuns(scenario, order)) * 0.85)
  scenario.side = buildSideEvents(rnd)
  return scenario
}

// Small separate raids for the edge cases that need their own target.
function buildSideEvents(rnd) {
  const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1))
  const mk = (distanceM, secPerKm) => ({
    distanceM,
    durationS: Math.round((distanceM / 1000) * secPerKm),
  })
  // "sum == target": the target is the decimal sum a moderator would type (4 dp).
  const ties = Array.from({ length: 60 }, () => {
    const runs = Array.from({ length: int(3, 8) }, () =>
      mk(int(3, 12) * 1000, 6 * int(42, 116))
    )
    const sum = runs.reduce((s, r) => s + damageOf(r).total, 0)
    return { runs, targetScore: Math.round(sum * 1e4) / 1e4, exactSum: sum }
  }).filter((t) => Math.abs(t.exactSum - t.targetScore) < 1e-9) // only sums that really are 4 dp
  const kill = Array.from({ length: 20 }, () => mk(5000, 360))
  return {
    ties,
    overshoot: { targetScore: 10, runs: [mk(42195, 300)] },
    concurrency: {
      targetScore: kill.reduce((s, r) => s + damageOf(r).total, 0) - 1,
      runs: kill,
    },
  }
}
