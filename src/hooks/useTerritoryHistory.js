import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../api/client'
import { describeLoadError, logLoadFailure } from '../utils/loadError'
import { findTerritoryHistory } from '../api/territoryHistory'
import { findMyParcels, getTerritoryProfileByUserId } from '../api/territory'
import {
  HISTORY_PAGE_SIZE,
  normalizeHistoryRow,
  rowsFromParcels,
} from '../utils/territoryHistory'

// Rows already seen this session, so an offline reopen still shows something.
const cache = new Map()

// The history endpoint isn't on the deployed backend yet: depending on the
// server that shows up as 404/405/501 or as a generic 400/500 for an unknown
// path. Any HTTP answer (not "no connection", not an auth problem) means "use
// the current-territories fallback" rather than an error card.
const notBuilt = (err) =>
  err instanceof ApiError && ![0, 401, 403].includes(err.status)

// Latest 5 territory runs for `userId`, "View more" pages the rest.
// status: 'loading' | 'ready' | 'error'. `offline` = the last failure was
// "no internet" (cached rows, if any, are still listed).
export function useTerritoryHistory({ userId, isOwn = false }) {
  const [state, setState] = useState({
    rows: [],
    status: 'loading',
    hasMore: false,
    loadingMore: false,
    offline: false,
    moreError: false,
    failure: null,
    source: 'history',
  })
  const pageRef = useRef(1)
  const genRef = useRef(0)
  const parcelsRef = useRef(null) // fallback: every current parcel, paged locally
  // Another player's history is derived from THEIR parcels (the profile
  // response): the backend has no per-player events endpoint, and the only
  // events endpoint (POST /v1/territory/event/find) is the caller's own.
  const initialSource = isOwn ? 'history' : 'fallback'
  const sourceRef = useRef(initialSource)
  const moreInFlightRef = useRef(false)

  const fetchPage = useCallback(
    async (page) => {
      if (sourceRef.current === 'history') {
        try {
          const res = await findTerritoryHistory(
            isOwn ? undefined : userId,
            page,
            HISTORY_PAGE_SIZE
          )
          const content = Array.isArray(res?.content) ? res.content : []
          const hasMore =
            typeof res?.totalPages === 'number'
              ? page < res.totalPages
              : res?.last === false
          return { rows: content.map(normalizeHistoryRow), hasMore }
        } catch (err) {
          if (!notBuilt(err)) throw err
          sourceRef.current = 'fallback'
        }
      }
      if (!parcelsRef.current) {
        parcelsRef.current = rowsFromParcels(
          isOwn
            ? (await findMyParcels(1, 100))?.content
            : (await getTerritoryProfileByUserId(userId))?.parcels
        )
      }
      const from = (page - 1) * HISTORY_PAGE_SIZE
      return {
        rows: parcelsRef.current.slice(from, from + HISTORY_PAGE_SIZE),
        hasMore: from + HISTORY_PAGE_SIZE < parcelsRef.current.length,
      }
    },
    [userId, isOwn]
  )

  const load = useCallback(
    async (page) => {
      const gen = genRef.current
      setState((s) =>
        page === 1
          ? {
              ...s,
              status: s.rows.length ? s.status : 'loading',
              offline: false,
            }
          : { ...s, loadingMore: true, moreError: false }
      )
      try {
        const { rows, hasMore } = await fetchPage(page)
        if (gen !== genRef.current) return
        pageRef.current = page
        setState((s) => {
          const all = page === 1 ? rows : [...s.rows, ...rows]
          cache.set(userId, all)
          return {
            rows: all,
            status: 'ready',
            hasMore,
            loadingMore: false,
            offline: false,
            moreError: false,
            source: sourceRef.current,
          }
        })
      } catch (err) {
        if (gen !== genRef.current) return
        logLoadFailure(
          sourceRef.current === 'history' ? 'POST' : 'GET',
          sourceRef.current === 'history'
            ? '/v1/territory/history/find'
            : `/v1/territory/profile/${userId}`,
          err
        )
        setState((s) => ({
          ...s,
          status: s.rows.length && page > 1 ? 'ready' : 'error',
          loadingMore: false,
          moreError: page > 1,
          offline: describeLoadError(err).kind === 'offline',
          failure: describeLoadError(err),
        }))
      }
    },
    [fetchPage, userId]
  )

  useEffect(() => {
    genRef.current += 1
    pageRef.current = 1
    parcelsRef.current = null
    sourceRef.current = initialSource
    setState({
      rows: cache.get(userId) || [],
      status: 'loading',
      hasMore: false,
      loadingMore: false,
      offline: false,
      moreError: false,
      source: initialSource,
    })
    if (userId) load(1)
  }, [userId, isOwn, load, initialSource])

  return {
    ...state,
    retry: () =>
      load(
        state.rows.length && pageRef.current >= 1 && state.moreError
          ? pageRef.current + 1
          : 1
      ),
    // A ref guard (not state): scroll + effect can both call this in the same
    // tick, before `loadingMore` re-renders, and must not load a page twice.
    more: () => {
      if (state.loadingMore || moreInFlightRef.current) return
      moreInFlightRef.current = true
      load(pageRef.current + 1).finally(() => {
        moreInFlightRef.current = false
      })
    },
  }
}
