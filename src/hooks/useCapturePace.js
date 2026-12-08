import { useCallback, useEffect, useRef, useState } from 'react'
import { getParcelCapturePace } from '../api/territory'
import { CHIP_KMS, circleLoop, isCompleteLoop } from '../utils/captureLoop'

// "What does it take to capture this parcel?" On open, asks the server in
// parallel about what-if circles of 3, 5 and 10 km (plus the player's own loop
// when there is one) and picks the smallest size that can work. Answers are
// cached per parcel + chip, so reopening or switching back costs nothing.
// Every failure is silent (the card just doesn't show).
const DEBOUNCE_MS = 250
const TTL_MS = 60_000
export const SIZES = CHIP_KMS.map(String)
const cache = new Map() // `${parcelId}|${chip}` -> { pace, at }

const keyOf = (parcelId, chip) => `${parcelId}|${chip}`
function peek(parcelId, chip) {
  const hit = cache.get(keyOf(parcelId, chip))
  if (!hit) return undefined
  if (Date.now() - hit.at > TTL_MS) {
    cache.delete(keyOf(parcelId, chip))
    return undefined
  }
  return hit.pace
}
export const clearCapturePaceCache = () => cache.clear()

const works = (s) => s === 'ANY_PACE' || s === 'WINDOW'

export default function useCapturePace(parcelId, realLoop) {
  const hasMine = isCompleteLoop(realLoop)
  const loopRef = useRef(realLoop)
  loopRef.current = realLoop

  const [data, setData] = useState({ id: null, by: {} })
  const [pick, setPick] = useState({ id: null, chip: null })

  useEffect(() => {
    if (parcelId == null) return undefined
    const needed = hasMine ? [...SIZES, 'mine'] : SIZES
    const seeded = {}
    const missing = []
    needed.forEach((c) => {
      const hit = peek(parcelId, c)
      if (hit !== undefined) seeded[c] = { pace: hit }
      else missing.push(c)
    })
    setData({ id: parcelId, by: seeded })
    if (!missing.length) return undefined
    let cancelled = false
    const put = (c, entry) =>
      setData((d) =>
        d.id === parcelId ? { id: d.id, by: { ...d.by, [c]: entry } } : d
      )
    const timer = setTimeout(() => {
      missing.forEach((c) => {
        const loop = c === 'mine' ? loopRef.current : circleLoop(Number(c))
        getParcelCapturePace(parcelId, loop)
          .then((r) => {
            const pace = r?.capturePace ?? null
            cache.set(keyOf(parcelId, c), { pace, at: Date.now() })
            if (!cancelled) put(c, { pace })
          })
          .catch(() => {
            if (!cancelled) put(c, { pace: null })
          })
      })
    }, DEBOUNCE_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [parcelId, hasMine])

  const by = data.id === parcelId ? data.by : {}
  const needed = hasMine ? [...SIZES, 'mine'] : SIZES
  const loading = parcelId != null && !needed.every((c) => by[c])
  const status = (c) => by[c]?.pace?.status

  // Which loop the card talks about: the player's pick, else their real loop,
  // else the smallest size that works, else a non-capturable answer (shield,
  // own parcel...) so the card can say so.
  const picked =
    pick.id === parcelId && (pick.chip !== 'mine' || hasMine) ? pick.chip : null
  let chip = picked ?? (hasMine ? 'mine' : null)
  if (!chip) chip = SIZES.find((c) => works(status(c))) ?? null
  if (!chip) {
    chip = SIZES.find((c) => by[c]?.pace && status(c) !== 'IMPOSSIBLE') ?? null
  }
  const answered = SIZES.filter((c) => by[c]?.pace)
  const tooStrong =
    !loading &&
    !chip &&
    answered.length === SIZES.length &&
    SIZES.every((c) => status(c) === 'IMPOSSIBLE')
  const pace = chip && !loading ? (by[chip]?.pace ?? null) : null
  const failed = !loading && !tooStrong && !pace

  const loopKm =
    chip === 'mine' ? (realLoop?.distanceMeters ?? 0) / 1000 : Number(chip)
  // A bigger size known to work, for "Try 10 km".
  const retryKm =
    SIZES.map(Number).find((k) => k > loopKm && works(status(String(k)))) ??
    null

  const select = useCallback(
    (next) => setPick({ id: parcelId, chip: next }),
    [parcelId]
  )

  return {
    pace,
    loading,
    failed,
    tooStrong,
    chip,
    chips: hasMine ? ['mine', ...SIZES] : SIZES,
    loopKm,
    retryKm,
    select,
  }
}
