import { useCallback, useEffect, useRef, useState } from 'react'
import { getParcelCapturePace, getParcelPaceToBeat } from '../api/territory'
import {
  outlineAreaSqMeters,
  outlineLengthMeters,
} from '../utils/outlineLength'

// "What pace captures this parcel?" Asks the server once when a territory is
// opened (GET .../pace-to-beat, no loop inputs); IMPOSSIBLE adds a search for
// a bigger loop that can win. The answer is cached per
// parcel id for 60 s; closing the popup cancels the request. A failure is not
// cached and never throws: the card shows "Pace info unavailable" + Retry.
const TTL_MS = 60_000
const STATUSES = ['ANY_PACE', 'WINDOW', 'IMPOSSIBLE', 'OWN_PARCEL', 'SHIELDED']
// On IMPOSSIBLE, up to 3 more calls look for a bigger loop that can win (area x
// 1.25, x1.5, x2; one at a time, stopping at the first WINDOW / ANY_PACE).
export const BIGGER_FACTORS = [1.25, 1.5, 2]
const cache = new Map() // parcelId -> { pace, at }

function peek(parcelId) {
  const hit = cache.get(parcelId)
  if (!hit) return null
  if (Date.now() - hit.at > TTL_MS) {
    cache.delete(parcelId)
    return null
  }
  return hit.pace
}
export const clearCapturePaceCache = () => cache.clear()

const sane = (f, sl) =>
  Number.isFinite(f) && Number.isFinite(sl) && f > 0 && sl >= f

// What a what-if answer means: 'window' | 'any' | 'no' (INVALID_LOOP /
// IMPOSSIBLE: this size can't win) | null (unusable: treat as an error).
function readBigger(r) {
  const c = r?.capturePace
  if (!c) return null
  if (c.status === 'ANY_PACE') return { kind: 'any' }
  if (c.status === 'IMPOSSIBLE' || c.status === 'INVALID_LOOP') {
    return { kind: 'no' }
  }
  if (
    c.status === 'WINDOW' &&
    sane(c.fastestPaceMinPerKm, c.slowestPaceMinPerKm)
  ) {
    return {
      kind: 'window',
      fastest: c.fastestPaceMinPerKm,
      slowest: c.slowestPaceMinPerKm,
    }
  }
  return null
}

// Looks for a bigger loop. -> { kind: 'window'|'any', factor, km, ... } |
// { kind: 'none' } | null (no geometry, or a call failed: keep the plain
// message). Throws only on abort/network, which the caller treats as null.
async function searchBigger(parcelId, outline, signal) {
  const area = outlineAreaSqMeters(outline)
  const perimeter = outlineLengthMeters(outline)
  if (!area || !perimeter) return null
  for (const factor of BIGGER_FACTORS) {
    const per = perimeter * Math.sqrt(factor)
    const r = await getParcelCapturePace(
      parcelId,
      {
        areaSqMeters: area * factor,
        perimeterMeters: per,
        distanceMeters: per,
        closureGapMeters: 0,
      },
      { signal }
    )
    const hit = readBigger(r)
    if (!hit) return null
    if (hit.kind !== 'no') return { ...hit, factor, km: per / 1000 }
  }
  return { kind: 'none' }
}

// A usable answer, or null (-> error state).
function validate(r) {
  if (!r || !STATUSES.includes(r.status)) return null
  if (r.status === 'WINDOW') {
    const { fastestPaceMinPerKm: f, slowestPaceMinPerKm: s } = r
    if (!Number.isFinite(f) || !Number.isFinite(s) || f <= 0 || s < f) {
      return null
    }
  }
  return r
}

// -> { state: 'idle' | 'loading' | 'ready' | 'error', pace, retry }
export default function useCapturePace(parcelId, outline = null) {
  // Read when the answer arrives; a new array identity must not refetch.
  const outlineRef = useRef(outline)
  outlineRef.current = outline
  const [tries, setTries] = useState(0)
  // `id` ties a result to the parcel it answered, so a stale answer from the
  // previous territory is never shown for the next one.
  const [res, setRes] = useState({ id: null, pace: null, error: false })

  useEffect(() => {
    if (parcelId == null) return undefined
    const hit = tries === 0 ? peek(parcelId) : null
    if (hit) {
      setRes({ id: parcelId, pace: hit, error: false })
      return undefined
    }
    setRes({ id: parcelId, pace: null, error: false })
    const controller = new AbortController()
    const { signal } = controller
    ;(async () => {
      try {
        const base = validate(await getParcelPaceToBeat(parcelId, { signal }))
        if (signal.aborted) return
        if (!base) {
          setRes({ id: parcelId, pace: null, error: true })
          return
        }
        let pace = base
        if (base.status === 'IMPOSSIBLE') {
          // The skeleton stays up while looking. Any failure here keeps the
          // plain IMPOSSIBLE message (and is not cached).
          let bigger = null
          try {
            bigger = await searchBigger(parcelId, outlineRef.current, signal)
          } catch {
            bigger = null
          }
          if (signal.aborted) return
          if (bigger) pace = { ...base, bigger }
        }
        if (pace.status !== 'IMPOSSIBLE' || pace.bigger) {
          cache.set(parcelId, { pace, at: Date.now() })
        }
        setRes({ id: parcelId, pace, error: false })
      } catch {
        if (!signal.aborted) setRes({ id: parcelId, pace: null, error: true })
      }
    })()
    return () => controller.abort()
  }, [parcelId, tries])

  const retry = useCallback(() => {
    if (parcelId != null) cache.delete(parcelId)
    setTries((n) => n + 1)
  }, [parcelId])

  if (parcelId == null) return { state: 'idle', pace: null, retry }
  const mine = res.id === parcelId
  if (!mine) return { state: 'loading', pace: null, retry }
  if (res.error) return { state: 'error', pace: null, retry }
  if (res.pace) return { state: 'ready', pace: res.pace, retry }
  return { state: 'loading', pace: null, retry }
}
