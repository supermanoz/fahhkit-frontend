import { useCallback, useEffect, useRef, useState } from 'react'
import { getLastSeasonResult } from '../api/season'
import {
  hasSeenSeasonResult,
  isShowableResult,
  markSeasonResultSeen,
} from '../utils/seasonResult'

// One-time "Season N ended" popup from GET /v1/season/last-result.
//   const seasonResult = useSeasonResultPopup({ userId, blocked })
//   seasonResult.result      the payload to render, or null (nothing to show)
//   seasonResult.holdsQueue  a result is waiting or showing: later popups wait
//   seasonResult.close()
// null / error / already seen for this season number and player: nothing.
// Showing it is what counts as "seen" (it never comes back).
export function useSeasonResultPopup({ userId, blocked = false } = {}) {
  const [pending, setPending] = useState(null)
  const [doneKeys, setDoneKeys] = useState(() => new Set())
  const shownRef = useRef(null)

  useEffect(() => {
    setPending(null)
    if (!userId) return undefined
    let cancelled = false
    getLastSeasonResult()
      .then((r) => {
        if (cancelled || !isShowableResult(r)) return
        if (hasSeenSeasonResult(userId, r.seasonNumber)) return
        setPending(r)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [userId])

  const key = pending ? `${userId}:${pending.seasonNumber}` : null
  const live = pending && !doneKeys.has(key) ? pending : null
  const result = live && !blocked ? live : null

  useEffect(() => {
    if (!result || shownRef.current === key) return
    shownRef.current = key
    markSeasonResultSeen(userId, result.seasonNumber)
  }, [result, key, userId])

  const close = useCallback(() => {
    if (key) setDoneKeys((s) => new Set(s).add(key))
  }, [key])

  return { result, holdsQueue: live !== null, close }
}
