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

function show(props = {}) {
  let current = sampleAt(0, 6)
  const readSample = vi.fn(() => current)
  const utils = render(
    <RaidFightView
      eventId="e1"
      heroName="blaze"
      readSample={readSample}
      {...props}
    />
  )
  return {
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
  it('boss name, HP bar with the 25/50/75 marks, stats card, one boss picture', () => {
    const v = show()
    expect(v.q('.rf-hp-name').textContent).toBe('Frost Wyrm')
    expect(v.all('[data-testid="rf-tick"]').map((t) => t.style.left)).toEqual([
      '25%',
      '50%',
      '75%',
    ])
    expect(v.container.textContent).toMatch(/Your damage/)
    expect(v.all('img, svg').length).toBeGreaterThanOrEqual(1)
    // Never a canvas: the map underneath is the only one on the run screen.
    expect(v.all('canvas')).toHaveLength(0)
  })

  it('with the boss art: exactly one <img>', () => {
    store.snap = {
      raid: raid({
        boss: { name: 'Frost Wyrm', portraitUrl: 'https://x/boss.webp' },
      }),
    }
    const v = show()
    expect(v.all('img')).toHaveLength(1)
    expect(v.q('img').getAttribute('src')).toBe('https://x/boss.webp')
  })

  it('writes the numbers once a second: damage (one decimal), HP, distance, time, pace', () => {
    const v = show()
    v.run(2, 6)
    tick()
    const text = v.container.textContent
    expect(text).toContain('24.0') // 20 pace + 2*2
    expect(text).toContain('2.00 km')
    expect(text).toContain('12:00')
    expect(text).toContain('6:00 /km')
    expect(text).toMatch(/976 \/ 1,000 HP/)
    expect(v.q('.rf-hp-fill').style.transform).toBe('scaleX(0.9760)')
  })

  it('"Boss lost N HP in the last 5 min" appears when the socket number moves', () => {
    const v = show()
    expect(v.q('.rf-lost').textContent).toBe('')
    push(raid({ currentScore: 120 }))
    expect(v.q('.rf-lost').textContent).toBe(
      'Boss lost 120 HP in the last 5 min'
    )
  })

  it('a push for another raid is ignored', () => {
    const v = show()
    push(raid({ eventId: 'other', currentScore: 900 }))
    expect(v.q('.raid-fight').dataset.phase).toBe('full')
  })

  it('my run already in the server number: my estimate is not added again', () => {
    const v = show()
    v.run(5, 6) // 30 estimated
    push(raid({ currentScore: 0, myDamage: 0 }))
    tick()
    expect(v.container.textContent).toMatch(/970 \/ 1,000 HP/)
    push(raid({ currentScore: 30, myDamage: 30 }))
    expect(v.container.textContent).toMatch(/970 \/ 1,000 HP/)
    push(raid({ currentScore: 130, myDamage: 30 }))
    expect(v.container.textContent).toMatch(/870 \/ 1,000 HP/)
  })
})

describe('RaidFightView: phases (the only React state)', () => {
  it('full -> hurt below 58% -> critical below 25%, with cracks + tint only in critical', () => {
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
    expect(v.q('[data-testid="rf-tint"]')).not.toBeNull()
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
          <RaidFightView
            eventId="e1"
            heroName="blaze"
            readSample={readSample}
          />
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
  it('+20.0 when the pace enters the band, then +2.0 per km', () => {
    const v = show()
    v.run(0.5, 10)
    tick()
    const nodes = v.all('[data-testid="rf-dmg"]')
    expect(nodes[0].textContent).toBe('+20.0')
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

  it('a hit flashes + recoils the boss and plays the hero slash, with transform/opacity only', () => {
    const v = show()
    v.run(0.5, 6)
    tick()
    const keyframes = animate.mock.calls.map((c) => c[0])
    expect(keyframes).toHaveLength(4) // number, boss, flash, hero
    const props = new Set(keyframes.flat().flatMap((k) => Object.keys(k)))
    expect(props.has('filter')).toBe(false)
    expect(props.has('transform')).toBe(true)
    expect(props.has('opacity')).toBe(true)
  })

  it('no hero art for an unknown hero: no slash, nothing breaks', () => {
    const v = show({ heroName: 'no-such-hero' })
    expect(v.q('[data-testid="rf-hero"]')).toBeNull()
    v.run(0.5, 6)
    tick()
    expect(animate).toHaveBeenCalled()
  })

  it('a quiet second animates nothing', () => {
    const v = show()
    v.run(0.05, 6)
    tick()
    tick()
    expect(animate).not.toHaveBeenCalled()
  })

  it('prefers-reduced-motion: the number only fades - no recoil, flash, slash or travel', () => {
    window.matchMedia = vi.fn(() => ({ matches: true }))
    const v = show()
    v.run(0.5, 6)
    tick()
    expect(animate).toHaveBeenCalledTimes(1)
    const frames = animate.mock.calls[0][0]
    expect(frames.every((f) => !('transform' in f))).toBe(true)
  })
})

describe('RaidFightView: lifecycle', () => {
  it('stops sampling and cancels animations when the run ends', () => {
    const cancel = vi.fn()
    animate.mockImplementation(() => ({ cancel }))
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
    expect(v.all('[data-testid="rf-dmg"]')[0].textContent).toBe('+20.0')
  })
})
