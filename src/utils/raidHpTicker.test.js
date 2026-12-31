import { describe, expect, it } from 'vitest'
import { TICK_MIN_GAP_MS, createHpTicker } from './raidFightEngine'

describe('boss HP ticker', () => {
  it('the first reading is the baseline; small drops wait until noticeable', () => {
    const tick = createHpTicker()
    expect(tick(1000, 0)).toBeNull()
    expect(tick(999.6, 1000)).toBeNull()
    expect(tick(998.8, 2000)).toEqual({ amount: 1, big: false })
  })

  it('throttles and adds up', () => {
    const tick = createHpTicker()
    tick(1000, 0)
    expect(tick(997, 1)).toEqual({ amount: 3, big: false })
    expect(tick(990, 2)).toBeNull()
    expect(tick(985, 1 + TICK_MIN_GAP_MS)).toEqual({ amount: 12, big: true })
  })

  it('HP going back up is ignored, and so is junk', () => {
    const tick = createHpTicker()
    tick(1000, 0)
    tick(900, 1)
    expect(tick(1000, 10_000)).toBeNull()
    expect(tick(900, 20_000)).toBeNull()
    expect(tick(NaN, 30_000)).toBeNull()
    expect(tick(899, 40_000)).toEqual({ amount: 1, big: false })
  })
})
