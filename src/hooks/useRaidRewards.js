import { useCallback, useEffect, useState } from 'react'
import { getMyRaidChoices, getRaidRewards } from '../api/raid'

// The reward groups of a raid: my-choices (the groups with a choice waiting,
// only the options I qualify for) AND /raid-rewards (every option, so the
// locked ones can be shown with the damage they need).
//   status 'loading' | 'ready' | 'error'
export function useRaidRewards(eventId, enabled = true) {
  const [state, setState] = useState({
    status: 'loading',
    choices: [],
    all: null,
  })
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    if (!enabled || !eventId) return undefined
    let cancelled = false
    setState((s) => ({ ...s, status: 'loading' }))
    Promise.allSettled([
      getMyRaidChoices(eventId),
      getRaidRewards(eventId),
    ]).then(([mine, all]) => {
      if (cancelled) return
      // The choices decide what can be picked: without them there is no
      // picker. /raid-rewards is only the "locked options" extra.
      if (mine.status !== 'fulfilled') {
        setState({ status: 'error', choices: [], all: null })
        return
      }
      setState({
        status: 'ready',
        choices: Array.isArray(mine.value) ? mine.value : [],
        // { rewards, choiceGroups, claimWindowHours } or null
        all: all.status === 'fulfilled' ? all.value : null,
      })
    })
    return () => {
      cancelled = true
    }
  }, [eventId, enabled, nonce])

  const reload = useCallback(() => setNonce((n) => n + 1), [])
  return { ...state, reload }
}

// The automatic rewards (nothing to choose) for the defeat popup. Failure is
// quiet: the popup just leaves that part out.
export function useRaidAutoRewards(eventId, enabled = true) {
  const [all, setAll] = useState(null)
  useEffect(() => {
    if (!enabled || !eventId) return undefined
    let cancelled = false
    getRaidRewards(eventId)
      .then((v) => !cancelled && setAll(v ?? {}))
      .catch(() => !cancelled && setAll({}))
    return () => {
      cancelled = true
    }
  }, [eventId, enabled])
  return all
}
