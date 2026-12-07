import { describe, expect, it } from 'vitest'
import {
  MAX_AGE_MS,
  addSeen,
  evaluateNews,
  isBroadcastPush,
} from './newsPopupState'

const NOW = Date.parse('2026-12-08T12:00:00Z')
const post = (id, ageMs, extra = {}) => ({
  id,
  title: `t${id}`,
  publishedAt: new Date(NOW - ageMs).toISOString(),
  ...extra,
})

describe('evaluateNews', () => {
  it('marks everything seen on the first check and shows nothing', () => {
    const r = evaluateNews([post(1, 1000), post(2, 5000)], null, NOW)
    expect(r.toShow).toEqual([])
    expect(r.seenIds).toEqual(['1', '2'])
  })
  it('shows unseen posts newest first', () => {
    const r = evaluateNews(
      [post(1, 9000), post(3, 1000), post(2, 5000)],
      ['1'],
      NOW
    )
    expect(r.toShow.map((n) => n.id)).toEqual([3, 2])
  })
  it('drops posts older than 7 days and important notices', () => {
    const r = evaluateNews(
      [
        post(1, MAX_AGE_MS + 1),
        post(2, 1000, { type: 'IMPORTANT_NOTICE' }),
        post(3, 1000),
      ],
      [],
      NOW
    )
    expect(r.toShow.map((n) => n.id)).toEqual([3])
  })
  it('addSeen dedupes by string id', () => {
    expect(addSeen(['1'], [1, 2])).toEqual(['1', '2'])
  })
})

describe('isBroadcastPush', () => {
  it('matches type or category', () => {
    expect(isBroadcastPush({ type: 'BROADCAST' })).toBe(true)
    expect(isBroadcastPush({ category: 'broadcasts' })).toBe(true)
    expect(isBroadcastPush({ type: 'CLUB_WAR' })).toBe(false)
    expect(isBroadcastPush(undefined)).toBe(false)
  })
})
