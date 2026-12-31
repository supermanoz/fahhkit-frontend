import { useCallback, useEffect, useRef, useState } from 'react'
import { getTopIndividuals, getTopIndividualsLocal } from '../api/territory'

// Individual leaderboard: the top 100 in ONE request, shown as one list.
//   World -> GET /v1/leaderboard/individual/top?limit=100
//   City  -> GET /v1/leaderboard/individual/top/local?limit=100
// The backend has no "my rank" endpoint, so a World player outside the top 100
// is looked up in the top 1000 (only then, only on World), used just to find
// their own entry and kept in memory for a minute.
export const TOP_LIMIT = 100
export const RANK_LOOKUP_LIMIT = 1000
export const RANK_CACHE_MS = 60_000

let lookupCache = null // { at, rows } | { at, promise }

export function clearRankLookupCache() {
  lookupCache = null
  prefetched = null
}

function fetchTop(scope) {
  const request =
    scope === 'city'
      ? getTopIndividualsLocal(TOP_LIMIT)
      : getTopIndividuals(TOP_LIMIT)
  return request.then((rows) => (Array.isArray(rows) ? rows : []))
}

// A list fetched just before the leaderboard opens (see utils/podiumPreload.js).
// The next open uses it once; it is never older than PREFETCH_MS.
export const PREFETCH_MS = 30_000
let prefetched = null // { key, at, rows | null, promise }

export function prefetchTopIndividuals(scope, userId) {
  const key = `${scope}:${userId ?? ''}`
  if (prefetched?.key === key && Date.now() - prefetched.at < PREFETCH_MS) {
    return prefetched.promise
  }
  const entry = { key, at: Date.now(), rows: null }
  entry.promise = fetchTop(scope)
    .then((rows) => (entry.rows = rows))
    .catch((err) => {
      if (prefetched === entry) prefetched = null
      throw err
    })
  prefetched = entry
  return entry.promise
}

function takePrefetched(scope, userId) {
  const entry = prefetched
  if (entry?.key !== `${scope}:${userId ?? ''}`) return null
  prefetched = null
  return Date.now() - entry.at < PREFETCH_MS ? entry : null
}

// The top-1000 list, shared + cached for RANK_CACHE_MS. Failures are not cached.
export function loadRankLookup(now = Date.now()) {
  if (lookupCache && now - lookupCache.at < RANK_CACHE_MS) {
    return lookupCache.promise
  }
  const entry = { at: now }
  entry.promise = getTopIndividuals(RANK_LOOKUP_LIMIT)
    .then((rows) => (Array.isArray(rows) ? rows : []))
    .catch((err) => {
      if (lookupCache === entry) lookupCache = null
      throw err
    })
  lookupCache = entry
  return entry.promise
}

// scope: 'global' | 'city'.  active: the leaderboard screen is open.
// me: { rank, entry } -> status 'idle' | 'loading' | 'ready'; entry is my row
// from the top 1000 (null = not found there -> Unranked).
export function useIndividualLeaderboard({ active, scope, userId }) {
  const [state, setState] = useState({
    scope: null,
    rows: [],
    loading: false,
    error: null,
  })
  const genRef = useRef(0)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!active) return undefined
    const gen = ++genRef.current
    const early = takePrefetched(scope, userId)
    if (early?.rows) {
      setState({ scope, rows: early.rows, loading: false, error: null })
      return () => {
        genRef.current += 1
      }
    }
    setState({ scope, rows: [], loading: true, error: null })
    ;(early?.promise || fetchTop(scope))
      .then((rows) => {
        if (gen !== genRef.current) return
        setState({ scope, rows, loading: false, error: null })
      })
      .catch((err) => {
        if (gen !== genRef.current) return
        setState({
          scope,
          rows: [],
          loading: false,
          error: {
            message: err?.message || 'Could not load the leaderboard.',
          },
        })
      })
    return () => {
      genRef.current += 1
    }
    // userId only keys the prefetched list; it must not trigger a refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, scope, attempt])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])

  // Only this scope's rows count (a stale scope's rows are never matched).
  const current = state.scope === scope
  const rows = current ? state.rows : []
  const loading = !current || state.loading
  const error = current ? state.error : null
  const inTop = Boolean(userId) && rows.some((r) => r.userId === userId)

  const needsLookup =
    active &&
    scope === 'global' &&
    Boolean(userId) &&
    current &&
    !state.loading &&
    !state.error &&
    !inTop
  const [lookup, setLookup] = useState({ status: 'idle', entry: null })
  useEffect(() => {
    if (!needsLookup) {
      setLookup((l) =>
        l.status === 'idle' ? l : { status: 'idle', entry: null }
      )
      return undefined
    }
    let stale = false
    setLookup((l) =>
      l.status === 'loading' ? l : { status: 'loading', entry: null }
    )
    loadRankLookup()
      .then((all) => {
        if (stale) return
        setLookup({
          status: 'ready',
          entry: all.find((r) => r.userId === userId) || null,
        })
      })
      // No error state for the dock: not found == Unranked.
      .catch(() => {
        if (!stale) setLookup({ status: 'ready', entry: null })
      })
    return () => {
      stale = true
    }
  }, [needsLookup, userId])

  return {
    rows,
    loading,
    error,
    retry,
    myTopEntry: inTop ? rows.find((r) => r.userId === userId) : null,
    lookup: needsLookup ? lookup : { status: 'idle', entry: null },
  }
}
