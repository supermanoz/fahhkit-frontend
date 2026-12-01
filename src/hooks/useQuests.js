import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { getQuests } from '../api/quests'
import {
  QUEST_RUN_DELAYS_MS,
  loadCachedBoard,
  loadSeen,
  newlyCompleted,
  normalizeBoard,
  questBadge,
  saveCachedBoard,
  saveSeen,
  totalReward,
  unseenCompleted,
} from '../utils/quests'
import { isAppActive, onAppActivityChange } from '../utils/appActivity'

// Owns the daily quest board: fetch at login / foreground / sheet open, the
// post-run refetch schedule, the "newly completed" dot, and the completion
// callback. The server decides everything (progress, completion, coins) - this
// only reads. There is no claim call and nothing is pushed, so after a run it
// simply asks again a few times (QUEST_RUN_DELAYS_MS).
//
//   status: idle | loading | ready | error | unavailable
//   fromCache: the board shown is the on-device copy (offline / still loading)
//
// `userId` null => logged out => nothing runs. `onCompleted({ quests, total })`
// fires once per newly completed quest found by a post-run refetch.
export function useQuests({ userId, onCompleted }) {
  const [state, dispatch] = useReducer(reduce, initial)
  const [seen, setSeen] = useState(null)
  const userRef = useRef(userId)
  userRef.current = userId
  const stateRef = useRef(state)
  stateRef.current = state
  const onCompletedRef = useRef(onCompleted)
  onCompletedRef.current = onCompleted
  const inflightRef = useRef(null)
  const timersRef = useRef([])
  const announceRef = useRef(false)

  const fetchBoard = useCallback(({ announce = false, fresh = false } = {}) => {
    const uid = userRef.current
    if (!uid) return Promise.resolve()
    announceRef.current = announceRef.current || announce
    // Single flight: a second ask while one is running rides on it (and its
    // `announce` is kept for when it lands).
    if (inflightRef.current) return inflightRef.current
    dispatch({ type: 'START' })
    const run = (async () => {
      try {
        const board = normalizeBoard(await getQuests({ fresh }))
        if (userRef.current !== uid) return
        if (!board) {
          dispatch({ type: 'UNAVAILABLE' })
          return
        }
        const prev = stateRef.current.board
        const done = newlyCompleted(prev, board)
        saveCachedBoard(uid, board)
        // Baseline: the first board of a day counts as already seen, so only
        // completions after it light the chest dot.
        let known = loadSeen(uid, board.questDate)
        if (!known) {
          known = new Set(
            board.quests.filter((q) => q.completed).map((q) => q.id)
          )
          saveSeen(uid, board.questDate, known)
        }
        setSeen(known)
        dispatch({ type: 'OK', board })
        if (announceRef.current && done.length > 0) {
          onCompletedRef.current?.({ quests: done, total: totalReward(done) })
        }
      } catch (e) {
        if (userRef.current !== uid) return
        dispatch({
          type: 'FAIL',
          // An HTTP answer (404...) with nothing to show = no such feature
          // here; no answer at all (status 0) = offline / network.
          http: (e?.status ?? 0) > 0,
          message: e?.message || 'Could not load your quests.',
        })
      } finally {
        announceRef.current = false
        inflightRef.current = null
      }
    })()
    inflightRef.current = run
    return run
  }, [])

  // Login / account switch: show the on-device copy straight away, then ask.
  useEffect(() => {
    dispatch({ type: 'RESET' })
    setSeen(null)
    inflightRef.current = null
    if (!userId) return
    const cached = loadCachedBoard(userId)
    if (cached) {
      setSeen(loadSeen(userId, cached.board.questDate))
      dispatch({ type: 'CACHED', board: cached.board, at: cached.at })
    }
    fetchBoard()
  }, [userId, fetchBoard])

  // Foreground return.
  useEffect(() => {
    if (!userId) return undefined
    let last = isAppActive()
    return onAppActivityChange(() => {
      const now = isAppActive()
      if (now && !last) fetchBoard()
      last = now
    })
  }, [userId, fetchBoard])

  // Midnight (Nepal): the board resets, ask for the new one.
  const resetsAt = state.board?.resetsAt ?? null
  useEffect(() => {
    if (!userId || !resetsAt) return undefined
    const ms = resetsAt - Date.now()
    const id = setTimeout(
      () => fetchBoard({ fresh: true }),
      Math.min(Math.max(ms, 0) + 1500, 2 ** 31 - 1)
    )
    return () => clearTimeout(id)
  }, [userId, resetsAt, fetchBoard])

  const clearTimers = useCallback(() => {
    timersRef.current.forEach(clearTimeout)
    timersRef.current = []
  }, [])
  useEffect(() => clearTimers, [userId, clearTimers])

  // A run was just submitted: look again at ~1 s, 3 s and 6 s. Fire-and-forget
  // timers - nothing here awaits or blocks the post-run screen.
  const afterRun = useCallback(() => {
    if (!userRef.current) return
    clearTimers()
    timersRef.current = QUEST_RUN_DELAYS_MS.map((ms) =>
      setTimeout(() => fetchBoard({ announce: true, fresh: true }), ms)
    )
  }, [clearTimers, fetchBoard])

  // The sheet was opened: everything completed so far has been seen.
  const markSeen = useCallback(() => {
    const board = stateRef.current.board
    if (!board) return
    const ids = new Set(
      board.quests.filter((q) => q.completed).map((q) => q.id)
    )
    saveSeen(userRef.current, board.questDate, ids)
    setSeen((prev) =>
      prev && prev.size === ids.size && [...ids].every((id) => prev.has(id))
        ? prev
        : ids
    )
  }, [])

  const board = state.board
  return {
    board,
    status: state.status,
    fromCache: state.fromCache,
    updatedAt: state.updatedAt,
    error: state.error,
    badge: questBadge(board),
    dot: unseenCompleted(board, seen),
    // Hidden entirely only when the backend has no such endpoint.
    available: Boolean(userId) && state.status !== 'unavailable',
    refetch: fetchBoard,
    afterRun,
    markSeen,
  }
}

const initial = {
  board: null,
  status: 'idle',
  fromCache: false,
  updatedAt: null,
  error: null,
}

function reduce(state, action) {
  switch (action.type) {
    case 'RESET':
      return initial
    case 'CACHED':
      return {
        ...state,
        board: action.board,
        fromCache: true,
        updatedAt: action.at,
        status: 'loading',
      }
    case 'START':
      // A board already on screen stays put while it refreshes.
      return {
        ...state,
        status: state.board ? state.status : 'loading',
      }
    case 'OK':
      return {
        board: action.board,
        status: 'ready',
        fromCache: false,
        updatedAt: Date.now(),
        error: null,
      }
    case 'UNAVAILABLE':
      return state.board
        ? { ...state, status: 'ready' }
        : { ...initial, status: 'unavailable' }
    case 'FAIL':
      if (action.http && !state.board) {
        return { ...initial, status: 'unavailable' }
      }
      // Keep whatever we had (cache or last good board); just flag it stale.
      return {
        ...state,
        status: state.board ? 'ready' : 'error',
        fromCache: Boolean(state.board),
        error: action.message,
      }
    default:
      return state
  }
}
