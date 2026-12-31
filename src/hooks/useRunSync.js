import { useCallback, useEffect, useRef, useState } from 'react'
import { isOnline, probe, subscribeConnectivity } from '../utils/connectivity'
import { onAppActivityChange } from '../utils/appActivity'
import { RECOVERED_EVENT } from '../utils/serverStatus'
import { flushOutbox } from '../utils/runSync'
import {
  listOutbox,
  subscribeOutbox,
  subscribeUploadRequests,
} from '../utils/runOutbox'
import { migrateStoredRuns } from '../utils/finishedRun'
import { getUser } from '../api/client'

// Flushes the outbox for `userId` whenever it could succeed: a run just queued,
// app start / the account changing (= right after login), the connection coming
// back, the app returning to the foreground, and when a backoff delay is over. Also exposes
// the account's outbox for the UI (pending-runs list).
export function useRunSync({ userId, send, onSynced, onRaidDayRejected }) {
  const sendRef = useRef(send)
  sendRef.current = send
  const syncedRef = useRef(onSynced)
  syncedRef.current = onSynced
  const dayRejectedRef = useRef(onRaidDayRejected)
  dayRejectedRef.current = onRaidDayRejected
  const timerRef = useRef(null)
  const [runs, setRuns] = useState([])

  const refresh = useCallback(async () => {
    setRuns(userId ? await listOutbox(userId) : [])
  }, [userId])

  // `force` = the player's Sync: re-check the connection instead of trusting a
  // stale "offline", and skip any backoff wait. `immediate` = something changed
  // (start, login, foreground, online): skip the wait too.
  const flush = useCallback(
    async ({ force = false, immediate = false } = {}) => {
      if (!userId) return
      if (!isOnline() && !(force && (await probe().catch(() => false)))) return
      const out = await flushOutbox({
        userId,
        force: force === true,
        immediate,
        stillCurrent: () => {
          const current = getUser()?.id
          return current == null || current === userId
        },
        send: (payload, id) => sendRef.current(payload, id),
        onSynced: (rec, res) => syncedRef.current?.(rec, res),
        onRaidDayRejected: (rec) => dayRejectedRef.current?.(rec),
      })
      clearTimeout(timerRef.current)
      if (out.nextDueAt) {
        timerRef.current = setTimeout(
          () => flush(),
          Math.max(500, out.nextDueAt - Date.now())
        )
      }
    },
    [userId]
  )

  useEffect(() => {
    refresh()
    return subscribeOutbox(refresh)
  }, [refresh])

  useEffect(() => {
    const now = () => flush({ immediate: true })
    // Anything still sitting in the run slot joins the queue first.
    if (userId)
      migrateStoredRuns()
        .catch(() => {})
        .then(now)
    const offConn = subscribeConnectivity((s) => s.online && now())
    const offApp = onAppActivityChange((active) => active && now())
    const offQueued = subscribeUploadRequests(now)
    // The server came back after downtime (the device never went offline, so
    // connectivity saw nothing): upload what was queued meanwhile.
    const onRecovered = () => now()
    window.addEventListener(RECOVERED_EVENT, onRecovered)
    return () => {
      offConn()
      offApp()
      offQueued()
      window.removeEventListener(RECOVERED_EVENT, onRecovered)
      clearTimeout(timerRef.current)
    }
  }, [flush, userId])

  return { runs, flush, refresh }
}
