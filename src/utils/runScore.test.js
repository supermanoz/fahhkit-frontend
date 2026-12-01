import { describe, expect, it } from 'vitest'
import { formatRunScore, parcelRunScore } from './territoryGame'

describe('run score', () => {
  it('reads the parcel score as sent', () => {
    expect(parcelRunScore([{ currentScore: 4321 }])).toBe(4321)
    expect(parcelRunScore([{ currentScore: 0 }])).toBe(0)
  })
  it('sums merged parcels', () => {
    expect(parcelRunScore([{ currentScore: 100 }, { currentScore: 250 }])).toBe(
      350
    )
  })
  it('is null (never 0) when missing or ambiguous', () => {
    expect(parcelRunScore([{}])).toBeNull()
    expect(parcelRunScore([{ currentScore: null }])).toBeNull()
    expect(parcelRunScore([])).toBeNull()
    expect(parcelRunScore([{ currentScore: 1 }, {}])).toBeNull()
  })
  it('formats whole numbers, dash for unknown', () => {
    expect(formatRunScore(1234.6)).toBe('1,235')
    expect(formatRunScore(null)).toBe('—')
    expect(formatRunScore(undefined)).toBe('—')
    expect(formatRunScore(0)).toBe('0')
  })
})
