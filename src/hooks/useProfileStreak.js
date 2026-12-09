import { useEffect, useState } from 'react'
import { getTerritoryProfileByUserId } from '../api/territory'
import { entryStreak, streakOf } from '../utils/streak'

// The individual leaderboard payload carries no streakCount, but every
// player's public profile does. So a row without one borrows it from there:
// cached per user for the session, de-duplicated, and fetched a few at a
// time so a 100-row board doesn't fire 100 requests at once.
const TTL_MS = 5 * 60 * 1000
const MAX_PARALLEL = 4
const cache = new Map() // userId -> { value, at }
const inflight = new Map() // userId -> Promise<number>
const waiting = []
let running = 0

function pump() {
  while (running < MAX_PARALLEL && waiting.length) {
    const job = waiting.shift()
    running++
    job().finally(() => {
      running--
      pump()
    })
  }
}

function fetchStreak(userId) {
  const hit = cache.get(userId)
  if (hit && Date.now() - hit.at < TTL_MS) return Promise.resolve(hit.value)
  if (inflight.has(userId)) return inflight.get(userId)
  const p = new Promise((resolve) => {
    waiting.push(() =>
      getTerritoryProfileByUserId(userId)
        .then((prof) => {
          const value = streakOf(prof?.streakCount)
          cache.set(userId, { value, at: Date.now() })
          resolve(value)
        })
        .catch(() => resolve(0))
        .finally(() => inflight.delete(userId))
    )
    pump()
  })
  inflight.set(userId, p)
  return p
}

export function useProfileStreak(player) {
  const direct = entryStreak(player)
  const userId = player?.userId ?? null
  const [fetched, setFetched] = useState(() => cache.get(userId)?.value ?? 0)
  useEffect(() => {
    if (direct || !userId) return
    let live = true
    fetchStreak(userId).then((v) => live && setFetched(v))
    return () => {
      live = false
    }
  }, [direct, userId])
  return direct || (userId ? fetched : 0)
}
