// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  bestSplitIndex,
  formatSplitLabel,
  formatSplitPace,
  formatSplitTime,
  loadRunSplits,
  moveRunSplits,
  rememberRunSplits,
  splitsOf,
} from './runSplits'
import { createRunCurve } from './runCurve'

const split = (index, paceMinPerKm, extra = {}) => ({
  index,
  meters: 1000,
  seconds: paceMinPerKm * 60,
  paceMinPerKm,
  partial: false,
  ...extra,
})

describe('formatting', () => {
  it('formats pace as m:ss and guards bad input', () => {
    expect(formatSplitPace(5.5)).toBe('5:30')
    expect(formatSplitPace(4.999)).toBe('5:00')
    expect(formatSplitPace(null)).toBe('--')
    expect(formatSplitPace(0)).toBe('--')
    expect(formatSplitPace(Infinity)).toBe('--')
  })
  it('formats moving time', () => {
    expect(formatSplitTime(330)).toBe('5:30')
    expect(formatSplitTime(3725)).toBe('1:02:05')
  })
  it('labels the partial km as distance', () => {
    expect(formatSplitLabel(split(3, 5))).toBe('3')
    expect(formatSplitLabel(split(4, 5, { meters: 432, partial: true }))).toBe(
      '0.43 km'
    )
  })
})

describe('bestSplitIndex', () => {
  it('picks the fastest full km', () => {
    expect(bestSplitIndex([split(1, 6), split(2, 5.2), split(3, 5.8)])).toBe(1)
  })
  it('never picks the partial remainder', () => {
    const s = [split(1, 6), split(2, 3, { partial: true, meters: 80 })]
    expect(bestSplitIndex(s)).toBe(0)
  })
  it('returns -1 with nothing to compare', () => {
    expect(bestSplitIndex([])).toBe(-1)
    expect(bestSplitIndex([split(1, 3, { partial: true })])).toBe(-1)
    expect(bestSplitIndex(undefined)).toBe(-1)
  })
})

describe('splitsOf / local copy', () => {
  beforeEach(() => localStorage.clear())
  it('is null without splits and carries the partial flag', () => {
    expect(splitsOf({ splits: [] })).toBeNull()
    expect(splitsOf(null)).toBeNull()
    expect(
      splitsOf({ splits: [split(1, 5)], splitsPartial: true }).partial
    ).toBe(true)
  })
  it('remembers by run id and moves to the server id', () => {
    rememberRunSplits('client-1', {
      splits: [split(1, 5)],
      splitsPartial: true,
    })
    moveRunSplits('client-1', 'srv-1')
    expect(loadRunSplits('srv-1')).toEqual({
      splits: [split(1, 5)],
      partial: true,
    })
    expect(loadRunSplits('other')).toBeNull()
  })
  it('keeps at most 50 runs, dropping the oldest', () => {
    for (let i = 0; i < 55; i++)
      rememberRunSplits(`r${i}`, { splits: [split(1, 5)] })
    expect(loadRunSplits('r0')).toBeNull()
    expect(loadRunSplits('r54')).not.toBeNull()
  })
})

describe('runCurve.isPartial', () => {
  it('is false for a fresh run and true after a reload seed', () => {
    const c = createRunCurve()
    expect(c.isPartial()).toBe(false)
    c.seed(1000, 500, 60000)
    expect(c.isPartial()).toBe(true)
    c.reset()
    expect(c.isPartial()).toBe(false)
  })
})
