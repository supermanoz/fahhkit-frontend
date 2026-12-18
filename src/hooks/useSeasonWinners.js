import { useCallback, useEffect, useRef, useState } from 'react'
import { useAppActive } from './useAppActive'
import {
  cachedWinners,
  loadSeasonHistory,
  loadSeasonWinners,
  resetSeasonWinners,
  resumeRefreshDue,
} from '../state/seasonWinnersStore'

// "Last season's winners" data. Reads the ended-season history once when
// `enabled` (leaderboard open), then the newest season's winners (cached per
// season number); coming back to the app refreshes at most once a minute.
// Failures never block anything: `winners` stays null.
//
//   { history, winners, seasonNumber, status }
//   status: 'loading' | 'ready' | 'empty' (no season has ended yet) | 'error'
export function useSeasonWinners({ enabled = true, userId = null } = {}) {
  const [state, setState] = useState({
    history: [],
    winners: null,
    seasonNumber: null,
    status: 'loading',
  })
  const genRef = useRef(0)
  const loadedFor = useRef(null)
  const appActive = useAppActive()
  const wasActive = useRef(appActive)

  const load = useCallback(async () => {
    const gen = genRef.current
    try {
      const history = await loadSeasonHistory()
      if (gen !== genRef.current) return
      const newest = history[0]
      if (!newest) {
        setState({
          history: [],
          winners: null,
          seasonNumber: null,
          status: 'empty',
        })
        return
      }
      const n = Number(newest.seasonNumber)
      setState((s) => ({
        history,
        winners: cachedWinners(n),
        seasonNumber: s.seasonNumber === n ? s.seasonNumber : n,
        status: s.status === 'ready' ? 'ready' : 'loading',
      }))
      const winners = await loadSeasonWinners(n)
      if (gen !== genRef.current) return
      setState({ history, winners, seasonNumber: n, status: 'ready' })
    } catch {
      if (gen !== genRef.current) return
      // Keep whatever was already shown; otherwise say it could not load.
      setState((s) => (s.winners ? s : { ...s, status: 'error' }))
    }
  }, [])

  // A different player: forget everything.
  useEffect(() => {
    genRef.current += 1
    resetSeasonWinners()
    loadedFor.current = null
    setState({
      history: [],
      winners: null,
      seasonNumber: null,
      status: 'loading',
    })
  }, [userId])

  // Once per open (and per player).
  useEffect(() => {
    if (!enabled || !userId) return
    if (loadedFor.current === userId) return
    loadedFor.current = userId
    load()
  }, [enabled, userId, load])

  // Back from the background: refresh, at most once a minute.
  useEffect(() => {
    const resumed = appActive && !wasActive.current
    wasActive.current = appActive
    if (resumed && enabled && userId && resumeRefreshDue()) load()
  }, [appActive, enabled, userId, load])

  return state
}
