// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { useState } from 'react'

const store = vi.hoisted(() => ({
  snap: { raid: null },
  listeners: new Set(),
}))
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
const perfRender = vi.hoisted(() => vi.fn())
vi.mock('../../dev/perfLog', () => ({
  perf: { render: perfRender, geo() {}, trackInterval: () => () => {} },
}))

import RaidFightView from './RaidFightView'
import { setRaidDamageSlot } from '../../utils/raidDamageSlot'

const raid = (o = {}) => ({
  eventId: 'e1',
  boss: { id: 'b1', name: 'Frost Wyrm' },
  targetScore: 1000,
  currentScore: 0,
  myDamage: 0,
  ...o,
})
const push = (r) => {
  store.snap = { raid: r }
  act(() => store.listeners.forEach((l) => l()))
}
const sampleAt = (km, pace) => ({
  distance: km * 1000,
  movingSeconds: km * pace * 60,
})
const tick = (ms = 1000) => act(() => vi.advanceTimersByTime(ms))

let animate
beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  store.listeners.clear()
  store.snap = { raid: raid() }
  animate = vi.fn(() => ({ cancel: vi.fn() }))
  Element.prototype.animate = animate
  window.matchMedia = vi.fn(() => ({ matches: false }))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  delete Element.prototype.animate
})

// The run panel's Damage figure (GamePage owns it; the fight view writes it).
function damageSlot() {
  const el = document.createElement('span')
  el.dataset.testid = 'run-damage'
  document.body.appendChild(el)
  setRaidDamageSlot(el)
  return el
}

function show(props = {}) {
  let current = sampleAt(0, 6)
  const readSample = vi.fn(() => current)
  const slot = damageSlot()
  const utils = render(
    <RaidFightView eventId="e1" readSample={readSample} {...props} />
  )
  return {
    slot,
    ...utils,
    readSample,
    run: (km, pace) => {
      current = sampleAt(km, pace)
    },
    q: (sel) => utils.container.querySelector(sel),
    all: (sel) => [...utils.container.querySelectorAll(sel)],
  }
}

describe('RaidFightView: what is on screen', () => {
  it('the boss chip: name, a slim HP bar with 3 faint ticks, no HP numbers', () => {
    const v = show()
    expect(v.q('.rf-name').textContent).toBe('Frost Wyrm')
    expect(v.all('[data-testid="rf-tick"]').map((t) => t.style.left)).toEqual([
      '25%',
      '50%',
      '75%',
    ])
    expect(v.container.textContent).not.toMatch(/HP|\d\s*\/\s*\d/)
    // Never a canvas: the map underneath is the only one on the run screen.
    expect(v.all('canvas')).toHaveLength(0)
  })

  it('no big boss art and no centre stats box any more', () => {
    const v = show()
    expect(v.q('.rf-stage')).toBeNull()
    expect(v.q('.rf-card')).toBeNull()
    expect(v.container.textContent).not.toMatch(
      /Your damage|Distance|Time|Pace/
    )
    expect(v.q('[data-testid="rf-hero"]')).toBeNull()
  })

  it('with the boss art: exactly one <img> in the round portrait', () => {
    store.snap = {
      raid: raid({
        boss: { name: 'Frost Wyrm', portraitUrl: 'https://x/boss.webp' },
      }),
    }
    const v = show()
    expect(v.all('img')).toHaveLength(1)
    expect(v.q('img').getAttribute('src')).toBe('https://x/boss.webp')
    expect(v.q('.raid-chip-face img')).not.toBeNull()
    expect(v.q('[data-testid="boss-phantom"]')).toBeNull()
  })

  it('writes the damage into the run panel (one decimal)', () => {
    const v = show()
    expect(v.slot.textContent).toBe('0.0')
    v.run(2, 6)
    tick()
    tick(500) // the damage number counts up over ~400 ms
    expect(v.slot.textContent).toBe('19.0') // 15 pace + 2*2
    expect(v.q('.rf-hp-fill').style.transform).toBe('scaleX(0.9810)')
  })

  it('the damage counts up over ~400 ms (no React state) and lands on the value', () => {
    const v = show()
    const num = () => v.slot.textContent
    expect(num()).toBe('0.0')
    v.run(2, 6)
    tick(1000) // the 1 Hz sample picks it up; the count-up starts
    tick(100)
    const mid = Number(num())
    expect(mid).toBeGreaterThan(0)
    expect(mid).toBeLessThan(19)
    tick(500)
    expect(num()).toBe('19.0')
  })

  it('warming up: the pace part is not dealt yet, distance only', () => {
    const v = show()
    v.run(0.03, 6) // 30 m, 11 s: under 30 s and 50 m
    tick()
    tick(500)
    expect(Number(v.slot.textContent)).toBeLessThan(1)
    v.run(0.5, 6)
    tick()
    tick(500)
    expect(Number(v.slot.textContent)).toBeGreaterThan(15)
  })

  it('a push for another raid is ignored', () => {
    const v = show()
    push(raid({ eventId: 'other', currentScore: 900 }))
    expect(v.q('.raid-fight').dataset.phase).toBe('full')
  })

  it('my run already in the server number: my estimate is not added again', () => {
    const v = show()
    const fill = () => v.q('.rf-hp-fill').style.transform
    v.run(5, 6) // 25 estimated
    push(raid({ currentScore: 0, myDamage: 0 }))
    tick()
    expect(fill()).toBe('scaleX(0.9750)')
    push(raid({ currentScore: 25, myDamage: 25 }))
    expect(fill()).toBe('scaleX(0.9750)')
    push(raid({ currentScore: 130, myDamage: 25 }))
    expect(fill()).toBe('scaleX(0.8700)')
  })

  it('damage from an earlier day does not hide this run from the boss HP', () => {
    store.snap = { raid: raid({ currentScore: 100, myDamage: 40 }) }
    const v = show()
    v.run(5, 6) // 25 estimated on top of the 100 already there
    tick()
    expect(v.q('.rf-hp-fill').style.transform).toBe('scaleX(0.8750)')
  })

  it('the HP bar never moves backwards during a run', () => {
    const v = show()
    const fill = () => Number(v.q('.rf-hp-fill').style.transform.slice(7, -1))
    push(raid({ currentScore: 500 }))
    const low = fill()
    expect(low).toBeLessThanOrEqual(0.5)
    push(raid({ currentScore: 300 })) // a lower server number (e.g. a refund)
    expect(fill()).toBeLessThanOrEqual(low)
    v.run(0.2, 6)
    tick()
    expect(fill()).toBeLessThanOrEqual(low)
  })
})

describe('RaidFightView: the Phantom fallback portrait', () => {
  // The sheet loads through a dynamic import: real timers so it can resolve.
  beforeEach(() => {
    vi.useRealTimers()
  })
  it('no portraitUrl: the Phantom head tilt in the same round ring', async () => {
    const v = show()
    const head = v.q('[data-testid="boss-phantom"]')
    expect(head).not.toBeNull()
    await vi.waitFor(() => expect(head.style.backgroundImage).toMatch(/url\(/))
    expect(v.q('.raid-chip-face').contains(head)).toBe(true)
    // Animated with the sheet's own frames: one background-position step each.
    const call = animate.mock.calls.find((c) =>
      c[0].some((k) => 'backgroundPosition' in k)
    )
    expect(call).toBeTruthy()
    expect(call[0].length).toBe(139)
    expect(call[1].iterations).toBe(Infinity)
    expect(v.all('img')).toHaveLength(0)
  })

  it('a portrait that fails to load falls back to the Phantom', async () => {
    store.snap = {
      raid: raid({
        boss: { name: 'Frost Wyrm', portraitUrl: 'https://x/b.webp' },
      }),
    }
    const v = show()
    expect(v.q('[data-testid="boss-phantom"]')).toBeNull()
    act(() => {
      v.q('img').dispatchEvent(new Event('error'))
    })
    await act(async () => {})
    expect(v.q('[data-testid="boss-phantom"]')).not.toBeNull()
    expect(v.all('img')).toHaveLength(0)
  })

  it('prefers-reduced-motion: the head stays still on its first frame', async () => {
    window.matchMedia = vi.fn(() => ({ matches: true }))
    const v = show()
    const head = v.q('[data-testid="boss-phantom"]')
    await vi.waitFor(() => expect(head.style.backgroundImage).toMatch(/url\(/))
    expect(animate).not.toHaveBeenCalled()
  })
})

describe('RaidFightView: phases (the only React state)', () => {
  it('full -> hurt below 58% -> critical below 25%, with cracks only in critical', () => {
    const v = show()
    const root = () => v.q('.raid-fight')
    expect(root().dataset.phase).toBe('full')
    expect(v.q('[data-testid="rf-cracks"]')).toBeNull()
    push(raid({ currentScore: 430 })) // 57% left
    expect(root().dataset.phase).toBe('hurt')
    expect(v.q('[data-testid="rf-cracks"]')).toBeNull()
    push(raid({ currentScore: 760 })) // 24% left
    expect(root().dataset.phase).toBe('critical')
    expect(v.q('[data-testid="rf-cracks"]')).not.toBeNull()
  })

  it('starts in the phase the server HP is already in', () => {
    store.snap = { raid: raid({ currentScore: 800 }) }
    const v = show()
    expect(v.q('.raid-fight').dataset.phase).toBe('critical')
  })

  it('re-renders on a phase change and at no other time', () => {
    const v = show()
    expect(perfRender).toHaveBeenCalledTimes(1)
    for (let i = 1; i <= 120; i++) {
      v.run(i / 100, 6)
      tick()
    }
    expect(perfRender).toHaveBeenCalledTimes(1)
    push(raid({ currentScore: 100 }))
    push(raid({ currentScore: 200 }))
    expect(perfRender).toHaveBeenCalledTimes(1)
    push(raid({ currentScore: 500 })) // -> hurt
    expect(perfRender).toHaveBeenCalledTimes(2)
    push(raid({ currentScore: 600 }))
    expect(perfRender).toHaveBeenCalledTimes(2)
    push(raid({ currentScore: 800 })) // -> critical
    expect(perfRender).toHaveBeenCalledTimes(3)
  })

  it('a parent re-render with the same props does not re-render it', () => {
    const readSample = vi.fn(() => sampleAt(0, 6))
    function Parent() {
      const [n, setN] = useState(0)
      return (
        <>
          <button onClick={() => setN(n + 1)}>{n}</button>
          <RaidFightView eventId="e1" readSample={readSample} />
        </>
      )
    }
    const { getByRole } = render(<Parent />)
    expect(perfRender).toHaveBeenCalledTimes(1)
    for (let i = 0; i < 30; i++) act(() => getByRole('button').click())
    expect(perfRender).toHaveBeenCalledTimes(1)
  })
})

describe('RaidFightView: hits and the damage-number pool', () => {
  it('a pace hit when pace damage starts, then +2.0 per km', () => {
    const v = show()
    v.run(0.5, 10)
    tick()
    const nodes = v.all('[data-testid="rf-dmg"]')
    expect(nodes[0].textContent).toBe('+5.0') // 10:00/km
    expect(nodes[0].dataset.kind).toBe('pace')
    v.run(1.05, 6)
    tick()
    expect(nodes[1].textContent).toBe('+2.0')
    expect(nodes[1].dataset.kind).toBe('km')
  })

  it('exactly 3 number nodes, the same ones recycled for every hit', () => {
    const v = show()
    const before = v.all('[data-testid="rf-dmg"]')
    expect(before).toHaveLength(3)
    v.run(0.5, 6)
    tick() // pace hit
    for (let km = 1; km <= 6; km++) {
      v.run(km + 0.01, 6)
      tick()
    }
    const after = v.all('[data-testid="rf-dmg"]')
    expect(after).toHaveLength(3)
    after.forEach((n, i) => expect(n).toBe(before[i]))
    // 7 hits over 3 nodes: the first node was reused for hits 1, 4 and 7.
    expect(after[0].textContent).toBe('+2.0')
  })

  it('a hit flashes red and shakes the portrait ~300 ms and floats the number 1.2 s', () => {
    store.snap = {
      raid: raid({
        boss: { name: 'Frost Wyrm', portraitUrl: 'https://x/b.webp' },
      }),
    }
    const v = show()
    v.run(0.5, 6)
    tick()
    const calls = animate.mock.calls
    expect(calls).toHaveLength(4) // +number, -tick, shake, flash
    const durations = calls.map((c) => c[1].duration).sort((a, b) => a - b)
    // A 16 HP chunk (the pace bonus) shakes harder and longer.
    expect(durations).toEqual([420, 420, 900, 1200])
    const props = new Set(
      calls.flatMap((c) => c[0].flatMap((k) => Object.keys(k)))
    )
    expect(props.has('filter')).toBe(false)
    expect(props.has('transform')).toBe(true)
    expect(props.has('opacity')).toBe(true)
  })

  it('the +number starts over the run panel Damage figure', () => {
    const v = show()
    v.slot.getBoundingClientRect = () => ({
      left: 100,
      top: 400,
      width: 60,
      height: 30,
    })
    v.run(0.5, 6)
    tick()
    const n = v.all('[data-testid="rf-dmg"]')[0]
    expect(n.style.left).toBe('130px')
    expect(n.style.top).toBe('400px')
  })

  it('a quiet second animates nothing', () => {
    const v = show()
    v.run(0.03, 6) // warming up: under 1 HP
    tick()
    tick()
    expect(animate).not.toHaveBeenCalled()
  })

  it('prefers-reduced-motion: the number only fades - no shake, flash or travel', () => {
    window.matchMedia = vi.fn(() => ({ matches: true }))
    store.snap = {
      raid: raid({
        boss: { name: 'Frost Wyrm', portraitUrl: 'https://x/b.webp' },
      }),
    }
    const v = show()
    v.run(0.5, 6)
    tick()
    expect(animate).toHaveBeenCalledTimes(2) // +number and -tick, fades only
    const frames = animate.mock.calls.flatMap((c) => c[0])
    expect(frames.every((f) => !('transform' in f))).toBe(true)
  })
})

describe('RaidFightView: lifecycle', () => {
  it('stops sampling and cancels animations when the run ends', () => {
    const cancel = vi.fn()
    animate.mockImplementation(() => ({ cancel }))
    store.snap = {
      raid: raid({
        boss: { name: 'Frost Wyrm', portraitUrl: 'https://x/b.webp' },
      }),
    }
    const v = show()
    v.run(0.5, 6)
    tick()
    const calls = v.readSample.mock.calls.length
    v.unmount()
    expect(cancel).toHaveBeenCalled()
    tick(10_000)
    expect(v.readSample.mock.calls.length).toBe(calls)
  })

  it('samples once at mount and then once a second', () => {
    const v = show()
    expect(v.readSample).toHaveBeenCalledTimes(1)
    tick(5000)
    expect(v.readSample).toHaveBeenCalledTimes(6)
  })

  it('works without Web Animations (older WebView): numbers still update', () => {
    delete Element.prototype.animate
    const v = show()
    v.run(0.5, 6)
    expect(() => tick()).not.toThrow()
    expect(v.all('[data-testid="rf-dmg"]')[0].textContent).toBe('+15.0')
  })
})

describe('RaidFightView: boss HP polish', () => {
  const scale = (v) => Number(v.q('.rf-hp-fill').style.transform.slice(7, -1))
  const losses = (v) =>
    v.all('[data-testid="rf-hp-loss"]').map((n) => n.textContent)
  const tickCalls = () =>
    animate.mock.calls.filter((c) => c[1].duration === 900)

  it('the bar only ever goes down, whatever the server and samples say', () => {
    const v = show()
    let last = 1
    for (const [km, score] of [
      [1, 100],
      [2, 40],
      [2, 300],
      [1, 0],
      [3, 250],
    ]) {
      v.run(km, 6)
      push(raid({ currentScore: score }))
      tick()
      expect(scale(v)).toBeLessThanOrEqual(last)
      last = scale(v)
    }
  })

  it('at most one "-X" per 4 s; drops in between are added up', () => {
    const v = show()
    push(raid({ currentScore: 3 }))
    expect(losses(v)[0]).toBe('-3')
    push(raid({ currentScore: 5 }))
    tick(1000)
    push(raid({ currentScore: 9 }))
    tick(1000)
    expect(tickCalls()).toHaveLength(1)
    tick(3000)
    expect(tickCalls()).toHaveLength(2)
    expect(losses(v)[1]).toBe('-6')
    tick(10_000)
    expect(tickCalls()).toHaveLength(2)
  })

  it('labels the estimate with the run panel figure', () => {
    const v = show()
    v.run(2, 6)
    tick()
    tick(500)
    expect(v.q('.rf-estimate').textContent).toBe('Estimated damage 19.0')
    expect(v.slot.textContent).toBe('19.0')
  })

  it('no HP data: no bar, no label, no ticks - then it appears when known', () => {
    store.snap = { raid: null }
    const v = show()
    v.run(2, 6)
    tick()
    expect(v.q('.rf-bar').hidden).toBe(true)
    expect(v.q('.rf-estimate').hidden).toBe(true)
    expect(v.q('.raid-fight').dataset.phase).toBe('full')
    expect(losses(v)).toEqual(['', ''])
    push(raid({ targetScore: undefined }))
    expect(v.q('.rf-bar').hidden).toBe(true)
    push(raid({ currentScore: 500 }))
    tick()
    expect(v.q('.rf-bar').hidden).toBe(false)
    expect(scale(v)).toBeLessThan(0.5)
    // Learning the HP is not a hit.
    expect(losses(v)).toEqual(['', ''])
  })
})
