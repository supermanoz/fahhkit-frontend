import { useCallback, useEffect, useRef, useState } from 'react'
import { findBroadcastMail } from '../api/mail'
import {
  addSeen,
  evaluateNews,
  readSeen,
  writeSeen,
} from '../utils/newsPopupState'
import { visibleInterval } from '../utils/visibleInterval'
import { isAppActive, onAppActivityChange } from '../utils/appActivity'

const POLL_MS = 60_000
const PAGE_SIZE = 10

// Pops the newest unseen News post on the HUD, one at a time. Checks on
// mount, when the app returns to the foreground, every minute while visible
// and on demand (`check`, used by broadcast pushes). `blocked` holds the
// popup back (run in progress, other popups...) - queued items just wait.
export function useNewsPopup({ userId, blocked }) {
  const [queue, setQueue] = useState([])
  const seenRef = useRef(null)
  const inFlightRef = useRef(false)

  const check = useCallback(async () => {
    if (!userId || inFlightRef.current || !isAppActive()) return
    inFlightRef.current = true
    try {
      const page = await findBroadcastMail(1, PAGE_SIZE)
      const items = page?.content || []
      const seen = seenRef.current ?? readSeen(userId)
      const { seenIds, toShow } = evaluateNews(items, seen)
      if (seen == null) writeSeen(userId, seenIds)
      seenRef.current = seenIds
      setQueue((prev) => {
        const have = new Set(prev.map((n) => n.id))
        const merged = [...prev, ...toShow.filter((n) => !have.has(n.id))]
        return merged.length === prev.length ? prev : merged
      })
    } catch {
      // Best-effort - the next tick tries again.
    } finally {
      inFlightRef.current = false
    }
  }, [userId])

  useEffect(() => {
    seenRef.current = null
    setQueue([])
    if (!userId) return
    check()
    // Paused while the app is backgrounded / the screen is locked.
    const stopPoll = visibleInterval(check, POLL_MS, 'news-poll')
    const off = onAppActivityChange((active) => active && check())
    return () => {
      stopPoll()
      off()
    }
  }, [userId, check])

  const markSeen = useCallback(
    (ids) => {
      if (!userId || !ids.length) return
      const next = addSeen(seenRef.current ?? readSeen(userId) ?? [], ids)
      seenRef.current = next
      writeSeen(userId, next)
      const gone = new Set(ids.map(String))
      setQueue((prev) => {
        const rest = prev.filter((n) => !gone.has(String(n.id)))
        return rest.length === prev.length ? prev : rest
      })
    },
    [userId]
  )

  const current = !blocked && queue.length > 0 ? queue[0] : null
  const dismiss = useCallback(() => {
    if (current) markSeen([current.id])
  }, [current, markSeen])

  return { current, pending: queue.length > 0, check, dismiss, markSeen }
}
