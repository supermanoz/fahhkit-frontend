/* eslint-disable react/prop-types -- test host, no prop-types dependency */
// @vitest-environment jsdom
// Measures what the boss view costs the run screen over a simulated 10-minute
// run: the page's render count and perfLog, before (no boss view) vs after
// (boss view mounted). GamePage itself has no unit-test harness, so the host
// below stands in for it the way the tracker really behaves: the tracker hook
// lives in the page, so the page re-renders once a second as `distance` /
// `elapsed` change. The view must add NOTHING to that.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { useCallback, useEffect, useRef, useState } from 'react'

const store = vi.hoisted(() => ({ snap: { raid: null }, listeners: new Set() }))
vi.mock('../../state/raidStore', () => ({
  getRaidSnapshot: () => store.snap,
  subscribeRaid: (fn) => {
    store.listeners.add(fn)
    return () => store.listeners.delete(fn)
  },
}))
vi.mock('../../utils/visibleInterval', () => ({
  visibleInterval: (fn, ms) => {
    const id = setInterval(fn, ms)
    return () => clearInterval(id)
  },
}))

import { perf } from '../../dev/perfLog'
import RaidFightView from './RaidFightView'

const RUN_SECONDS = 600
const PACE = 6 // min/km -> 100 m per 36 s... see below
const METERS_PER_SECOND = 1000 / (PACE * 60)

function Host({ withView }) {
  perf.render('GamePage')
  const [, setTick] = useState(0)
  const run = useRef({ distance: 0, movingSeconds: 0 })
  // The tracker: refs advance, state re-renders the page (as the real hook does).
  useEffect(() => {
    const id = setInterval(() => {
      run.current.distance += METERS_PER_SECOND
      run.current.movingSeconds += 1
      setTick((n) => n + 1)
    }, 1000)
    return () => clearInterval(id)
  }, [])
  const readSample = useCallback(() => ({ ...run.current }), [])
  return (
    <div>
      {withView && (
        <RaidFightView eventId="e1" heroName="blaze" readSample={readSample} />
      )}
    </div>
  )
}

// perfLog's own report: renders per component, as the dev console prints it.
function perfRows() {
  const rows = {}
  const table = vi.spyOn(console, 'table').mockImplementation((r) => {
    Object.assign(rows, r)
  })
  vi.spyOn(console, 'groupCollapsed').mockImplementation(() => {})
  vi.spyOn(console, 'groupEnd').mockImplementation(() => {})
  window.__perf.report()
  table.mockRestore()
  return rows
}

async function simulate(withView) {
  window.__perf.reset()
  let mutations = 0
  const { container } = render(<Host withView={withView} />)
  const mo = new MutationObserver((list) => {
    mutations += list.length
  })
  mo.observe(container, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  })
  for (let s = 0; s < RUN_SECONDS; s++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
  }
  mutations += mo.takeRecords().length
  mo.disconnect()
  const rows = perfRows()
  cleanup()
  return {
    page: rows['renders: GamePage']?.count ?? 0,
    view: rows['renders: RaidFightView']?.count ?? 0,
    domWrites: mutations,
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  store.listeners.clear()
  store.snap = {
    raid: {
      eventId: 'e1',
      boss: { name: 'Frost Wyrm' },
      targetScore: 100000,
      currentScore: 20000,
      myDamage: 0,
    },
  }
  Element.prototype.animate = () => ({ cancel() {} })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  delete Element.prototype.animate
})

describe('boss view cost over a simulated 10-minute run', () => {
  it('adds no renders to the page, and a handful of its own', async () => {
    const before = await simulate(false)
    const after = await simulate(true)
    console.info(
      '\n[raid-fight perf] 10-minute run @ 6:00/km, 1 Hz tracker\n' +
        `  before (no boss view): GamePage renders = ${before.page}\n` +
        `  after  (boss view)   : GamePage renders = ${after.page}, ` +
        `RaidFightView renders = ${after.view}, DOM writes by the view = ${after.domWrites}\n`
    )
    // The page renders exactly as often with the view as without it.
    expect(after.page).toBe(before.page)
    expect(before.page).toBeGreaterThanOrEqual(RUN_SECONDS)
    // One mount render; the 10-minute run stays in one phase.
    expect(after.view).toBe(1)
    expect(before.view).toBe(0)
  })

  it('a phase change is the only extra render, and the page still does not re-render for it', async () => {
    const before = await simulate(false)
    window.__perf.reset()
    const { container } = render(<Host withView />)
    for (let i = 0; i < 5; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000)
      })
    }
    store.snap = { raid: { ...store.snap.raid, currentScore: 50000 } } // 50% left
    act(() => store.listeners.forEach((l) => l()))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(container.querySelector('.raid-fight').dataset.phase).toBe('hurt')
    const rows = perfRows()
    expect(rows['renders: RaidFightView'].count).toBe(2)
    // 6 ticks -> 6 page renders + the first one; nothing for the phase change.
    expect(rows['renders: GamePage'].count).toBe(7)
    expect(before.page).toBeGreaterThan(0)
  })
})
