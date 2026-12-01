// @vitest-environment node
// A lasso: run A -> B, then loop back and close the loop on your own earlier
// path at B (the loop closes at B, not at A). Locks what the client says for
// it - the same verdict the server's sub-loop rescue gives - and the claimed
// ring the map shades.
import { describe, expect, it, beforeEach } from 'vitest'
import {
  diagnoseLoop,
  evaluateTrack,
  openLoopHint,
  resetTerritoryRules,
} from './territoryRules'
import { describeRunOutcome } from '../utils/runResultMessages'

const BASE = Date.UTC(2026, 0, 1, 7)
const LAT0 = 27.7
const LNG0 = 85.3
const M_LAT = 111_320
const M_LNG = 111_320 * Math.cos((LAT0 * Math.PI) / 180)

// Walk the polyline of [eastMeters, northMeters] corners at ~5 m / 2 s.
function walk(corners) {
  const pts = []
  let t = 0
  for (let i = 0; i < corners.length - 1; i++) {
    const [x1, y1] = corners[i]
    const [x2, y2] = corners[i + 1]
    const n = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / 5))
    for (let k = i === 0 ? 0 : 1; k <= n; k++) {
      const f = k / n
      pts.push({
        lat: LAT0 + (y1 + (y2 - y1) * f) / M_LAT,
        lng: LNG0 + (x1 + (x2 - x1) * f) / M_LNG,
        timestamp: BASE + 2000 * t++,
      })
    }
  }
  return pts
}

// A at (0,0) -> B at (100,0) is the lead-in; the loop is a `side` m square
// whose corner is B, closing back on B. The run ends AT B (a lasso).
const lasso = (side) =>
  walk([
    [0, 0],
    [100, 0],
    [100, side],
    [100 + side, side],
    [100 + side, 0],
    [100, 0],
  ])

const lonOf = (p) => (p.lng - LNG0) * M_LNG

beforeEach(() => resetTerritoryRules())

describe('lasso loop (closes at B, not A)', () => {
  it('big enough: claimed, and the claimed ring excludes the lead-in', () => {
    const r = diagnoseLoop(lasso(100))
    expect(r.outcome).toBe('CLOSED')
    expect(r.areaSqMeters).toBeGreaterThan(9000)
    // every ring vertex is on the B-loop side, none on the A->B lead-in
    expect(Math.min(...r.ring.map(lonOf))).toBeGreaterThan(90)
  })

  it('too small: LOOP_NOT_CLOSED on the server, but we report the real area', () => {
    const r = diagnoseLoop(lasso(30)) // ~900 m² < 2000
    expect(r.outcome).toBe('LOOP_NOT_CLOSED')
    expect(r.subLoop.areaSqMeters).toBeGreaterThan(800)
    expect(r.subLoop.areaSqMeters).toBeLessThan(1000)
    expect(r.ring).toBeUndefined() // nothing to shade
    const m = describeRunOutcome(
      { outcome: 'LOOP_NOT_CLOSED', rejectionReason: 'LOOP_NOT_CLOSED' },
      { loop: r }
    )
    expect(m.title).toBe('Loop too small')
    expect(m.why).toMatch(/needed/)
    expect(m.why).toMatch(/2000 m²|0\.0020 km²/)
    expect(m.why).not.toMatch(/from the start/)
    expect(openLoopHint(r.subLoop)).toMatch(/only encloses about/)
  })

  it('never comes back: original "finish near the start" wording', () => {
    const open = walk([
      [0, 0],
      [200, 0],
      [200, 200],
    ])
    const r = diagnoseLoop(open)
    expect(r.outcome).toBe('LOOP_NOT_CLOSED')
    expect(r.subLoop).toBeNull()
    const m = describeRunOutcome(
      { outcome: 'LOOP_NOT_CLOSED', loopClosureGapMeters: 250 },
      { loop: r }
    )
    expect(m.title).toBe('Loop not closed')
    expect(m.why).toBe('You ended 250 m from the start.')
    expect(m.todo).toBe('Finish within 25 m of the start.')
    expect(openLoopHint(null)).toMatch(/within 25 m of where you started/)
  })

  it('closing sub-loop the server refused: no "near the start" advice', () => {
    const m = describeRunOutcome(
      { outcome: 'LOOP_NOT_CLOSED' },
      { loop: { subLoop: { areaSqMeters: null } } }
    )
    expect(m.title).toBe('Loop not closed')
    expect(m.why).toBe(
      'The run needs a loop that closes within 25 m of itself.'
    )
    expect(`${m.why} ${m.todo}`).not.toMatch(/start/)
  })

  it('verdict is unchanged by the diagnosis', () => {
    expect(evaluateTrack(lasso(30)).outcome).toBe('LOOP_NOT_CLOSED')
    expect(evaluateTrack(lasso(100)).outcome).toBe('CLOSED')
  })
})
