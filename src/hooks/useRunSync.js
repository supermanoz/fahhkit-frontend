import { useCallback, useEffect, useRef, useState } from 'react'
import { isOnline, probe, subscribeConnectivity } from '../utils/connectivity'
import { onAppActivityChange } from '../utils/appActivity'
import { RECOVERED_EVENT } from '../utils/serverStatus'
import { flushOutbox } from '../utils/runSync'
import { listOutbox, subscribeOutbox } from '../utils/runOutbox'

// Flushes the outbox for `userId` whenever it could succeed: app start / the
// account changing (= right after login), the connection coming back, the app
// returning to the foreground, and when a backoff delay is over. Also exposes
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

  // `force` = the player's Sync now: re-check the connection instead of
  // trusting a stale "offline", and skip any backoff wait.
  const flush = useCallback(
    async ({ force = false } = {}) => {
      if (!userId) return
      if (!isOnline() && !(force && (await probe().catch(() => false)))) return
      const out = await flushOutbox({
        userId,
        force: force === true,
        send: (payload, id) => sendRef.current(payload, id),
        onSynced: (rec, res) => syncedRef.current?.(rec, res),
        onRaidDayRejected: (rec) => dayRejectedRef.current?.(rec),
      })
      clearTimeout(timerRef.current)
      if (out.nextDueAt) {
        timerRef.current = setTimeout(
          flush,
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
    flush()
    const offConn = subscribeConnectivity((s) => s.online && flush())
    const offApp = onAppActivityChange((active) => active && flush())
    // The server came back after downtime (the device never went offline, so
    // connectivity saw nothing): upload what was queued meanwhile.
    const onRecovered = () => flush()
    window.addEventListener(RECOVERED_EVENT, onRecovered)
    return () => {
      offConn()
      offApp()
      window.removeEventListener(RECOVERED_EVENT, onRecovered)
      clearTimeout(timerRef.current)
    }
  }, [flush])

  return { runs, flush, refresh }
}
