// @vitest-environment jsdom
// Boss-fight run audit: a scripted GPS stream goes through the REAL run tracker
// (accuracy gate, wobble filter, distance filter, vehicle detector) and the REAL
// boss view; each simulated second is recorded. AUDIT=1 prints the table.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, renderHook } from '@testing-library/react'

const geo = vi.hoisted(() => ({ cb: null }))
const store = vi.hoisted(() => ({ snap: { raid: null }, listeners: new Set() }))
const counters = vi.hoisted(() => ({ view: 0 }))
vi.mock('@capacitor/app', () => ({
  App: { addListener: () => Promise.resolve({ remove() {} }) },
}))
vi.mock('../utils/geo', () => ({
  isNative: true,
  platform: 'ios',
  watchPosition: vi.fn(async (cb) => {
    geo.cb = cb
    return 7
  }),
  clearWatch: vi.fn(),
}))
vi.mock('./useWakeLock', () => ({
  useWakeLock: () => ({ request: vi.fn(), release: vi.fn() }),
}))
vi.mock('../utils/runNotification', () => ({
  startRunNotification: vi.fn(),
  updateRunNotification: vi.fn(),
  pauseRunNotification: vi.fn(),
  stopRunNotification: vi.fn(),
}))
vi.mock('../utils/vehicleAlerts', () => ({
  VEHICLE_NOTIFICATION_HEADER: 'Vehicle detected',
  alertVehicleWarning: vi.fn(),
  alertVehicleDiscarded: vi.fn(),
  resetVehicleAlertCooldown: vi.fn(),
}))
vi.mock('../state/raidStore', () => ({
  getRaidSnapshot: () => store.snap,
  subscribeRaid: (fn) => {
    store.listeners.add(fn)
    return () => store.listeners.delete(fn)
  },
}))
vi.mock('../utils/visibleInterval', () => ({
  visibleInterval: (fn, ms) => {
    const id = setInterval(fn, ms)
    return () => clearInterval(id)
  },
}))
vi.mock('../dev/perfLog', () => ({
  perf: {
    render: (name) => {
      if (name === 'RaidFightView') counters.view += 1
    },
    geo() {},
    trackInterval: () => () => {},
  },
}))

import { useRunTracker } from './useRunTracker'
import RaidFightView from '../components/raid/RaidFightView'
import { setRaidDamageSlot } from '../utils/raidDamageSlot'
import { createFightEngine } from '../utils/raidFightEngine'
import { estimateDamage } from '../utils/raidState'
import { __setDbForTests, createMemoryDb } from '../utils/offlineDb'
import { __resetClosedRunsForTests } from '../utils/run'

// AUDIT=1 prints one summary line per case.
const AUDIT = globalThis.process?.env?.AUDIT
const T0 = 1_700_000_000_000
const LAT0 = 27.7172
const LNG0 = 85.324
const M_LAT = 111_320
const M_LNG = M_LAT * Math.cos((LAT0 * Math.PI) / 180)

// Seeded noise, so every run of the audit is the same.
function rng(seed) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

// One fix per second from a speed profile (m/s at second t), straight north.
// opts: jitter (max m), accuracy (fn t -> m), outlier {at, m}.
function script(seconds, speedAt, opts = {}) {
  const rand = rng(opts.seed || 7)
  const fixes = []
  let north = 0
  for (let t = 0; t <= seconds; t++) {
    if (t > 0) north += speedAt(t)
    let dn = 0
    let de = 0
    if (opts.jitter) {
      const j = () => (rand() * 2 - 1) * opts.jitter
      dn = j()
      de = j()
    }
    if (opts.outlier && t === opts.outlier.at) de += opts.outlier.m
    fixes.push({
      t,
      lat: LAT0 + (north + dn) / M_LAT,
      lng: LNG0 + de / M_LNG,
      accuracy: opts.accuracy ? opts.accuracy(t) : 6,
      speed: speedAt(t),
    })
  }
  return fixes
}

async function simulate({
  fixes,
  raid = {},
  background = null, // { from, to }: fixes of that span arrive in a burst at `to`
  seconds,
  plain = false, // a plain run, no boss view: the render baseline
}) {
  vi.useFakeTimers()
  vi.setSystemTime(T0)
  geo.cb = null
  store.listeners.clear()
  counters.view = 0
  localStorage.clear()
  __resetClosedRunsForTests()
  __setDbForTests(createMemoryDb())
  Object.defineProperty(navigator, 'geolocation', {
    value: {},
    configurable: true,
  })
  store.snap = {
    raid: {
      eventId: 'e1',
      boss: { id: 'b', name: 'Boss' },
      targetScore: 1000,
      currentScore: 0,
      myDamage: 0,
      ...raid,
    },
  }
  const animate = vi.fn(() => ({ cancel: vi.fn() }))
  Element.prototype.animate = animate
  window.matchMedia = vi.fn(() => ({ matches: false }))

  let hookRenders = 0
  const hook = renderHook(() => {
    hookRenders += 1
    return useRunTracker()
  })
  await act(async () => {
    hook.result.current.start(plain ? null : 'e1', { isRaid: !plain })
  })
  await vi.waitFor(() => expect(geo.cb).toBeTypeOf('function'))
  const slot = document.createElement('span')
  document.body.appendChild(slot)
  setRaidDamageSlot(slot)
  const view = render(
    plain ? (
      <i />
    ) : (
      <RaidFightView
        eventId="e1"
        readSample={hook.result.current.readLiveSample}
      />
    )
  )
  const fill = view.container.querySelector('.rf-hp-fill') || {
    style: { transform: 'scaleX(1)' },
  }
  const mirror = createFightEngine({
    targetScore: 1000,
    serverScore: raid.currentScore || 0,
    now: T0,
  })

  const send = (f, at) =>
    act(async () => {
      geo.cb({
        coords: {
          latitude: f.lat,
          longitude: f.lng,
          accuracy: f.accuracy,
          speed: f.speed,
          altitude: null,
          heading: null,
        },
        timestamp: at,
      })
    })

  const rows = []
  let popups = 0
  const hpAfterPop = () =>
    animate.mock.calls.filter((c) => c[1]?.duration === 1200).length
  const total = seconds ?? fixes[fixes.length - 1].t
  for (let t = 1; t <= total; t++) {
    const rendersBefore = hookRenders
    const viewBefore = counters.view
    const f = fixes.find((x) => x.t === t)
    const inBg = background && t > background.from && t <= background.to
    if (f && !inBg) await send(f, T0 + t * 1000)
    if (background && t === background.to) {
      // The app is back: the clock has moved, the fixes of the gap arrive at once.
      for (const g of fixes.filter(
        (x) => x.t > background.from && x.t <= background.to
      ))
        await send(g, T0 + g.t * 1000)
    }
    if (inBg && t < background.to) {
      // JS timers are frozen: only the clock moves.
      vi.setSystemTime(T0 + t * 1000)
    } else {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000)
      })
      vi.setSystemTime(T0 + t * 1000 + (inBg ? 0 : 0))
    }
    const s = hook.result.current.readLiveSample()
    mirror.sample(
      { distance: s.distance, movingSeconds: s.movingSeconds, accuracy: null },
      T0 + t * 1000
    )
    const mv = mirror.getView(T0 + t * 1000)
    popups = hpAfterPop()
    rows.push({
      t,
      dist: s.distance,
      moving: s.movingSeconds,
      pace: mv.avgPace,
      panelPace: hook.result.current.livePace,
      damage: Number(slot.textContent),
      damageText: slot.textContent,
      hp: Number(fill.style.transform.slice(7, -1)),
      kmPops: animate.mock.calls.filter((c) => c[1]?.duration === 1200).length,
      pops: popups,
      hookRenders: hookRenders - rendersBefore,
      viewRenders: counters.view - viewBefore,
    })
  }
  let pending = null
  await act(async () => {
    hook.result.current.stop()
  })
  pending = hook.result.current.pendingRun
  const out = { rows, pending, animate, hookRenders, view, hook }
  return out
}

function analyse(rows) {
  const issues = []
  let rawTimeDrops = 0
  let maxPaceStep = 0
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1]
    const b = rows[i]
    if (b.dist < a.dist - 1e-6) issues.push(`km decreased at ${b.t}s`)
    if (b.moving < a.moving - 1e-6) rawTimeDrops += 1
    // The boss scores the run's average pace, so a slowing run loses a little
    // damage (a point or two early on); a bigger jump down would mean the estimate itself broke.
    if (b.damage < a.damage - 2)
      issues.push(`damage decreased at ${b.t}s (${a.damage}->${b.damage})`)
    if (b.hp > a.hp + 1e-9) issues.push(`HP bar moved back at ${b.t}s`)
    if (a.pace != null && b.pace != null)
      maxPaceStep = Math.max(maxPaceStep, Math.abs(b.pace - a.pace))
    if (a.pace != null && b.pace == null) issues.push(`pace -> "--" at ${b.t}s`)
  }
  for (const r of rows) {
    for (const k of ['dist', 'moving', 'damage', 'hp'])
      if (!Number.isFinite(r[k])) issues.push(`${k} not finite at ${r.t}s`)
    if (r.pace != null && !Number.isFinite(r.pace))
      issues.push(`pace NaN at ${r.t}s`)
  }
  return { issues, maxPaceStep, rawTimeDrops }
}

function report(name, { rows, pending }) {
  const { issues, maxPaceStep, rawTimeDrops } = analyse(rows)
  const last = rows[rows.length - 1]
  const fin = estimateDamage({
    distanceMeters: pending?.distanceMeters ?? pending?.distance ?? last.dist,
    movingSeconds: pending?.durationSeconds ?? last.moving,
  })
  const avgR = rows.reduce((a, r) => a + r.hookRenders, 0) / rows.length
  const dashes = rows.filter((r) => r.pace == null).length
  const firstPanel = rows.findIndex((r) => r.panelPace != null)
  const panelDashAfter =
    firstPanel < 0
      ? 0
      : rows.slice(firstPanel).filter((r) => r.panelPace == null).length
  const hps = rows.map((r) => r.hp)
  const summary = {
    name,
    seconds: last.t,
    km: +(last.dist / 1000).toFixed(3),
    movingEnd: last.moving,
    paceEnd: last.pace == null ? null : +last.pace.toFixed(2),
    panelPaceEnd: last.panelPace == null ? null : +last.panelPace.toFixed(2),
    maxPaceStepPerSec: +maxPaceStep.toFixed(2),
    dashSeconds: dashes,
    panelDashAfterFirst: panelDashAfter,
    hpEnd: last.hp,
    hpMin: Math.min(...hps),
    liveDamage: last.damage,
    finalDamage: +fin.total.toFixed(1),
    pops: last.pops,
    hookRendersPerSec: +avgR.toFixed(2),
    viewRenders: counters.view,
    rawTimeDrops,
    damageDrops: issues.filter((i) => i.startsWith('damage')).length,
    otherIssues: issues.filter((i) => !i.startsWith('damage')),
  }
  if (AUDIT) console.log('AUDIT ' + JSON.stringify(summary))
  return summary
}

beforeEach(() => {
  vi.clearAllMocks()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  delete Element.prototype.animate
})

const jog = () => 2.78 // 6:00/km

describe('boss run audit', () => {
  it('steady 6:00/km jog', async () => {
    const r = await simulate({ fixes: script(300, jog) })
    const s = report('steady', r)
    expect(s.otherIssues).toEqual([])
    expect(s.damageDrops).toBe(0)
    expect(s.maxPaceStepPerSec).toBeLessThan(0.5)
    expect(Math.abs(s.liveDamage - s.finalDamage)).toBeLessThanOrEqual(0.2)
    expect(s.pops).toBe(1)
    expect(s.viewRenders).toBe(1) // the boss view never re-renders during the run
  }, 60000)

  it('noisy GPS', async () => {
    const r = await simulate({
      fixes: script(300, jog, {
        jitter: 10,
        accuracy: (t) => 5 + ((t * 7) % 30),
      }),
    })
    const s = report('noisy', r)
    expect(s.otherIssues).toEqual([])
    expect(s.damageDrops).toBe(0)
    expect(Math.abs(s.liveDamage - s.finalDamage)).toBeLessThanOrEqual(0.2)
    expect(s.pops).toBe(1)
  }, 60000)

  it('outlier', async () => {
    const r = await simulate({
      fixes: script(200, jog, { outlier: { at: 100, m: 400 } }),
    })
    const s = report('outlier', r)
    expect(s.otherIssues).toEqual([])
    expect(s.damageDrops).toBe(0)
    expect(s.km).toBeLessThan(0.6) // the 400 m jump is not credited
    expect(Math.abs(s.liveDamage - s.finalDamage)).toBeLessThanOrEqual(0.2)
  }, 60000)

  it('stop and go', async () => {
    const r = await simulate({
      fixes: script(240, (t) => (t > 100 && t <= 120 ? 0 : jog())),
    })
    const s = report('stopgo', r)
    expect(s.otherIssues).toEqual([])
    expect(s.damageDrops).toBe(0)
    expect(s.pops).toBe(1)
    expect(Math.abs(s.liveDamage - s.finalDamage)).toBeLessThanOrEqual(0.2)
    if (AUDIT)
      console.log(
        'AUDIT-ROWS ' +
          JSON.stringify(
            r.rows
              .filter((x) => x.t >= 98 && x.t <= 135)
              .map((x) => [
                x.t,
                Math.round(x.dist),
                x.pace && +x.pace.toFixed(2),
                x.panelPace && +x.panelPace.toFixed(2),
                x.damageText,
              ])
          )
      )
  }, 60000)

  it('very slow walk', async () => {
    const r = await simulate({ fixes: script(300, () => 0.9) })
    report('slowwalk-0.9', r) // under ~1 m/s the distance filter credits nothing
    const r2 = await simulate({ fixes: script(300, () => 1.2) })
    const s2 = report('slowwalk-1.2', r2)
    expect(s2.otherIssues).toEqual([])
    expect(Math.abs(s2.liveDamage - s2.finalDamage)).toBeLessThanOrEqual(0.5)
    const r3 = await simulate({ fixes: script(300, () => 1.5) })
    const s3 = report('slowwalk-1.5', r3)
    expect(s3.otherIssues).toEqual([])
    expect(s3.damageDrops).toBe(0)
    expect(Math.abs(s3.liveDamage - s3.finalDamage)).toBeLessThanOrEqual(0.2)
  }, 60000)

  it('warm-up and the 100 m crossing (fast start)', async () => {
    const r = await simulate({ fixes: script(60, () => 3.6) })
    const s = report('warmup-fast', r)
    expect(s.otherIssues).toEqual([])
    expect(s.damageDrops).toBe(0)
    // the +20 lands once, on crossing 100 m (not before)
    const first = r.rows.find((x) => x.pops > 0)
    expect(first.dist).toBeGreaterThanOrEqual(100)
    expect(s.pops).toBe(1)
    if (AUDIT)
      console.log(
        'AUDIT-ROWS ' +
          JSON.stringify(
            r.rows
              .slice(0, 45)
              .map((x) => [
                x.t,
                Math.round(x.dist),
                x.pace && +x.pace.toFixed(2),
                x.damageText,
                x.pops,
              ])
          )
      )
  }, 60000)

  it('background / screen lock for 60 s', async () => {
    const r = await simulate({
      fixes: script(240, jog),
      background: { from: 100, to: 160 },
    })
    const s = report('background', r)
    expect(s.otherIssues).toEqual([])
    expect(s.damageDrops).toBe(0)
    expect(Math.abs(s.liveDamage - s.finalDamage)).toBeLessThanOrEqual(0.2)
    expect(s.pops).toBe(1)
  }, 60000)

  it('render baseline: the same run without the boss view', async () => {
    const r = await simulate({ fixes: script(120, jog), plain: true })
    const plain = report('plain-run', r)
    const boss = report('boss-run', await simulate({ fixes: script(120, jog) }))
    // the boss view adds no renders to the page's own per-second cost
    expect(boss.hookRendersPerSec).toBe(plain.hookRendersPerSec)
  }, 60000)

  it('a full km: one +20 and one +2 pop, nothing twice', async () => {
    const r = await simulate({ fixes: script(400, () => 3.0) })
    const s = report('one-km', r)
    expect(s.pops).toBe(2)
  }, 60000)

  it('HP hits 0 mid-run', async () => {
    const r = await simulate({
      fixes: script(240, jog),
      raid: { currentScore: 985, targetScore: 1000 },
    })
    const s = report('hp0', r)
    expect(s.otherIssues).toEqual([])
    expect(s.hpEnd).toBe(0)
    expect(s.hpMin).toBe(0)
    expect(s.pops).toBe(1)
  }, 60000)
})
