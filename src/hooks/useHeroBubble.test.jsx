import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  HERO_BUBBLE_FIRST_MS,
  HERO_BUBBLE_MAX_GAP_MS,
  HERO_BUBBLE_SHOW_MS,
  useHeroBubble,
} from './useHeroBubble'
import { pickHeroBubbleLine } from '../utils/heroBubble'
import {
  HERO_BUBBLE_EVENING_LINES,
  HERO_BUBBLE_LINES,
  HERO_BUBBLE_MAX_CHARS,
  HERO_BUBBLE_MORNING_LINES,
} from '../constants/heroBubbles'

const wait = (ms) => act(() => vi.advanceTimersByTime(ms))
const setup = () =>
  renderHook((props) => useHeroBubble(props), {
    initialProps: { idle: true, name: 'Sam', level: 5 },
  })

describe('useHeroBubble', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('first speaks after 20s idle, for 3.5s, then again within 45s', () => {
    const { result } = setup()
    wait(HERO_BUBBLE_FIRST_MS - 1)
    expect(result.current.bubble).toBeNull()
    wait(1)
    const first = result.current.bubble.text
    wait(HERO_BUBBLE_SHOW_MS)
    expect(result.current.bubble).toBeNull()
    wait(HERO_BUBBLE_MAX_GAP_MS)
    expect(result.current.bubble?.text).not.toBe(first)
  })

  // Run start, a panel opening and a hidden tab all arrive as idle=false here
  // or through useAppActive.
  it('hides at once when busy and waits the full 20s again', () => {
    const { result, rerender } = setup()
    wait(HERO_BUBBLE_FIRST_MS)
    rerender({ idle: false })
    expect(result.current.bubble).toBeNull()
    wait(120000)
    expect(result.current.bubble).toBeNull()
    rerender({ idle: true })
    wait(HERO_BUBBLE_FIRST_MS - 1)
    expect(result.current.bubble).toBeNull()
    wait(1)
    expect(result.current.bubble).not.toBeNull()
  })

  it('a busy spell before the first bubble resets the timer', () => {
    const { result, rerender } = setup()
    wait(15000)
    rerender({ idle: false })
    rerender({ idle: true })
    wait(15000)
    expect(result.current.bubble).toBeNull()
  })

  const tap = (result) => act(() => result.current.say())

  it('a tap shows a bubble at once, never the same twice in a row', () => {
    const { result } = setup()
    let last = null
    for (let i = 0; i < 30; i += 1) {
      tap(result)
      expect(result.current.bubble.text).not.toBe(last)
      last = result.current.bubble.text
      wait(HERO_BUBBLE_SHOW_MS)
    }
  })

  it('ignores a tap while a bubble is showing', () => {
    const { result } = setup()
    tap(result)
    const first = result.current.bubble
    wait(1000)
    tap(result)
    expect(result.current.bubble).toBe(first)
    wait(HERO_BUBBLE_SHOW_MS - 1000)
    expect(result.current.bubble).toBeNull()
  })

  it('ignores a tap while running or with a panel open', () => {
    const { result, rerender } = setup()
    rerender({ idle: false })
    tap(result)
    expect(result.current.bubble).toBeNull()
    // ...and it is not queued for later.
    rerender({ idle: true })
    expect(result.current.bubble).toBeNull()
  })

  it('a tap restarts the 20s idle wait', () => {
    const { result } = setup()
    wait(15000)
    tap(result)
    wait(HERO_BUBBLE_FIRST_MS - 1)
    expect(result.current.bubble).toBeNull()
    wait(1)
    expect(result.current.bubble).not.toBeNull()
  })
})

describe('pickHeroBubbleLine', () => {
  const all = [
    ...HERO_BUBBLE_LINES,
    ...HERO_BUBBLE_MORNING_LINES,
    ...HERO_BUBBLE_EVENING_LINES,
  ]

  it('never repeats the last line', () => {
    for (const last of all) {
      for (let i = 0; i < 20; i += 1) {
        const line = pickHeroBubbleLine({
          name: 'Sam',
          level: 5,
          hour: 8,
          last,
          random: () => i / 20,
        })
        expect(line.template).not.toBe(last)
      }
    }
  })

  it('fills in name and next level, and stays short', () => {
    for (let i = 0; i < 50; i += 1) {
      for (const name of ['', 'Sam', 'A'.repeat(20)]) {
        const { text } = pickHeroBubbleLine({
          name,
          level: 5,
          hour: 18,
          random: () => i / 50,
        })
        expect(text.length).toBeLessThanOrEqual(HERO_BUBBLE_MAX_CHARS)
        expect(text).not.toMatch(/[{}]|Level 5|, !/)
      }
    }
  })
})
