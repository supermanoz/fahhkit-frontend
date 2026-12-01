import { useEffect, useRef, useState } from 'react'
import { haversineDistance } from '../utils/run'
import { isUsableFix } from '../utils/gpsFix'
import { ApiError } from '../api/client'
import {
  getRolloutStatus,
  requestRollout as requestRolloutApi,
  ALREADY_ROLLED_OUT_MESSAGE,
} from '../api/territoryRollout'
import { recordRolloutCheck } from '../utils/rolloutDebug'
import {
  shouldShowRolloutModal,
  isRolloutBlocked,
  PHASE,
} from '../utils/rolloutStatusState'
import {
  dispatchRollout,
  getRolloutMeta,
  resetRollout,
  setRolloutMeta,
  useRolloutState,
} from '../state/rolloutStore'

const RECHECK_DISTANCE_M = 1000
const RETRY_MS = 20000
// A known answer is never trusted forever: even standing still, the status is
// asked again once it is this old, so a city a moderator just disabled (or
// enabled) takes effect without the player moving or reinstalling.
export const RECHECK_TTL_MS = 5 * 60 * 1000
const TTL_POLL_MS = 30000
// Coming back from the background re-checks (the player may have travelled),
// but not more often than this, so quick app switches never spam the API.
const RESUME_MIN_INTERVAL_MS = 30000

// Checks whether territory capture is available in the player's region and
// writes the answer to the shared store (state/rolloutStore.js), which every
// entry point reads through isTerritoryAvailable. It exposes what GamePage
// needs to show the "Game not rolled out" popup and shade Territory Capture. `position` is whatever GamePage already has from
// its standing GPS watch (liveLocation) - this hook never prompts for
// location itself ("never ask for location twice in a row").
//
// WHEN it checks (once per session, never per GPS tick):
//   - on the first USABLE fix (utils/gpsFix.js: real coordinates, not 0,0,
//     not stale, not hopelessly inaccurate) - which is right after a login /
//     signup / app start with a session, and right after the location
//     permission is granted, because the GPS watch only produces a fix then;
//   - again when the player has moved more than RECHECK_DISTANCE_M since the
//     last check (walking into a rolled-out city unlocks without a restart);
//   - on the first FRESH fix after the app returns from the background
//     (`resumeTick`), at most once per RESUME_MIN_INTERVAL_MS;
//   - every RETRY_MS while the result is unknown (a failed check);
//   - whenever the last check is older than RECHECK_TTL_MS (5 min), even if
//     the player hasn't moved.
// `userId` resets everything when a different player signs in.
//
// A failed check (offline, 404 because the backend hasn't deployed the
// endpoint, location denied, ...) FAILS OPEN: an unknown state, `blocked`
// stays false, no popup, nothing shaded, and the check is retried later (a
// re-check that fails after a KNOWN answer keeps that answer). A successful
// answer with rolledOut:false always wins: popup + Territory lock. A recent
// answer (< RECHECK_TTL_MS, same area) is reused after the game page remounts.
// Every check is recorded in
// utils/rolloutDebug.js (coordinates sent, response, decision) and shown in
// Settings > About on test/dev builds.
export function useRolloutStatus(
  position,
  { userId = null, resumeTick = 0 } = {}
) {
  // The store outlives this component: never show another player's answer.
  const seenUserRef = useRef(undefined)
  if (seenUserRef.current === undefined) {
    seenUserRef.current = userId
    if (getRolloutMeta().userId !== userId)
      resetRollout(userId, { silent: true })
  }
  const state = useRolloutState()
  const dispatch = dispatchRollout
  // The store outlives this component: when the same player is still signed in
  // and the last answer is fresh, start from it (position + time) instead of
  // asking again - "cache at most a few minutes".
  const cached = (() => {
    const m = getRolloutMeta()
    const fresh =
      m.userId === userId &&
      m.at > 0 &&
      Date.now() - m.at < RECHECK_TTL_MS &&
      m.lat != null
    return fresh ? m : null
  })()
  // Last position a check was made for - a re-check only fires once the
  // player has moved RECHECK_DISTANCE_M away from it (so a GPS wobble never
  // re-fires it, but travelling into/out of a rolled-out city does).
  const checkedAtRef = useRef(
    cached ? { lat: cached.lat, lng: cached.lng, tick: 0 } : null
  )
  const inFlightRef = useRef(false)
  const lastCheckAtRef = useRef(cached ? cached.at : 0)
  // Set when the app comes back to the foreground: { at, base } - the next
  // fix that is NEWER than `base` (and not older than `at`) triggers a check.
  const resumeRef = useRef(null)
  // Bumped when the player changes so an in-flight answer for the previous
  // player is dropped.
  const generationRef = useRef(0)
  const positionRef = useRef(position)
  positionRef.current = position
  // Bumped by the retry timer so a failed/unknown check is re-attempted even
  // if the player is standing still.
  const [retryTick, setRetryTick] = useState(0)
  // Bumped by the TTL poll when the last check has gone stale.
  const [ttlTick, setTtlTick] = useState(0)

  // A different player: forget the last one's result and position.
  const userRef = useRef(userId)
  useEffect(() => {
    if (userRef.current === userId) return
    const previous = userRef.current
    userRef.current = userId
    // The profile loads a moment after sign-in: null -> id is the SAME
    // session finding out who it is, not another player. Keep the check that
    // is already running/done and only note the id on the cache.
    if (previous == null && userId != null) {
      setRolloutMeta({ userId })
      return
    }
    generationRef.current += 1
    checkedAtRef.current = null
    resumeRef.current = null
    inFlightRef.current = false
    lastCheckAtRef.current = 0
    resetRollout(userId)
    setRetryTick((n) => n + 1)
  }, [userId])

  // Back from the background: arm a re-check for the next fresh fix.
  useEffect(() => {
    if (!resumeTick) return
    if (Date.now() - lastCheckAtRef.current < RESUME_MIN_INTERVAL_MS) return
    // Armed, not run: the check effect fires on the next NEW fix (the GPS
    // watch keeps delivering them), never on the possibly-stale current one.
    resumeRef.current = { at: Date.now(), base: positionRef.current }
  }, [resumeTick])

  // Staleness poll: cheap timer, only bumps state once the last check is
  // older than the TTL (and the app is in the foreground).
  useEffect(() => {
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      if (
        lastCheckAtRef.current &&
        Date.now() - lastCheckAtRef.current >= RECHECK_TTL_MS
      ) {
        setTtlTick((n) => n + 1)
      }
    }, TTL_POLL_MS)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    // Never on a missing, 0,0, stale or very coarse fix.
    if (!isUsableFix(position)) return
    const last = checkedAtRef.current
    const resume = resumeRef.current
    const freshAfterResume =
      Boolean(resume) &&
      position !== resume.base &&
      (position.timestamp == null || position.timestamp >= resume.at - 1000)
    const stale =
      lastCheckAtRef.current > 0 &&
      Date.now() - lastCheckAtRef.current >= RECHECK_TTL_MS
    const trigger = !last
      ? 'first'
      : haversineDistance(last, position) > RECHECK_DISTANCE_M
        ? 'moved'
        : last.tick !== retryTick
          ? 'retry'
          : freshAfterResume
            ? 'resume'
            : stale
              ? 'ttl'
              : null
    if (!trigger || inFlightRef.current) return
    if (freshAfterResume) resumeRef.current = null
    const generation = generationRef.current
    checkedAtRef.current = {
      lat: position.lat,
      lng: position.lng,
      tick: retryTick,
    }
    inFlightRef.current = true
    lastCheckAtRef.current = Date.now()
    setRolloutMeta({
      userId,
      at: lastCheckAtRef.current,
      lat: position.lat,
      lng: position.lng,
    })

    dispatch({ type: 'CHECK_START' })
    getRolloutStatus(position.lat, position.lng)
      .then((result) => {
        if (generation !== generationRef.current) return
        recordRolloutCheck({
          trigger,
          lat: position.lat,
          lng: position.lng,
          accuracy: position.accuracy ?? null,
          ok: true,
          response: result,
          decision: result.rolledOut
            ? 'unlocked'
            : result.alreadyRequested
              ? 'locked + already-requested chip'
              : 'locked + popup',
        })
        dispatch({
          type: 'CHECK_SUCCESS',
          rolledOut: Boolean(result.rolledOut),
          alreadyRequested: Boolean(result.alreadyRequested),
          cityName: result.cityName,
          countryName: result.countryName,
          requestCount: result.requestCount,
        })
      })
      .catch((err) => {
        if (generation !== generationRef.current) return
        // Offline, 404 (backend hasn't shipped the endpoint yet), or any
        // other error: unknown state - treated as available (never locks).
        // Forget where we checked so the retry timer tries again.
        checkedAtRef.current = null
        setRolloutMeta({ at: 0 })
        const errorText =
          err instanceof ApiError
            ? err.status === 0
              ? `network/timeout (${err.message})`
              : `HTTP ${err.status} ${err.message}`
            : String(err)
        recordRolloutCheck({
          trigger,
          lat: position.lat,
          lng: position.lng,
          accuracy: position.accuracy ?? null,
          ok: false,
          error: errorText,
          decision: 'fail-open (unknown: nothing shown or locked, retrying)',
        })
        dispatch({ type: 'CHECK_FAILED' })
      })
      .finally(() => {
        if (generation === generationRef.current) inFlightRef.current = false
      })
  }, [position, retryTick, ttlTick, userId, dispatch])

  // Retry while the state is unknown.
  useEffect(() => {
    if (state.phase !== PHASE.FAILED) return
    const id = setTimeout(() => setRetryTick((n) => n + 1), RETRY_MS)
    return () => clearTimeout(id)
  }, [state.phase, retryTick])

  async function request() {
    if (!isUsableFix(position)) {
      dispatch({
        type: 'REQUEST_FAILED',
        message:
          'We can\u2019t find your location right now. Try again in a bit.',
      })
      return
    }
    dispatch({ type: 'REQUEST_START' })
    try {
      const result = await requestRolloutApi(position.lat, position.lng)
      dispatch({ type: 'REQUEST_SUCCESS', requestCount: result.requestCount })
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.errorCode === 'ALREADY_ROLLED_OUT' ||
          err.message === ALREADY_ROLLED_OUT_MESSAGE)
      ) {
        // It went live between the check and the tap: unlock now, and ask the
        // status endpoint again so the cache matches the server.
        dispatch({ type: 'REQUEST_ALREADY_ROLLED_OUT' })
        checkedAtRef.current = null
        setRetryTick((n) => n + 1)
      } else {
        dispatch({
          type: 'REQUEST_FAILED',
          message: friendlyRequestError(err),
        })
      }
    }
  }

  function dismiss() {
    dispatch({ type: 'DISMISS' })
  }

  return {
    state,
    showModal: shouldShowRolloutModal(state),
    blocked: isRolloutBlocked(state),
    request,
    dismiss,
  }
}

// Players never see raw server text for a failed request.
function friendlyRequestError(err) {
  if (err instanceof ApiError) {
    if (err.status === 0) {
      return 'No connection. Check your internet and try again.'
    }
    if (err.errorCode === 'LOCATION_NOT_RESOLVED') {
      return 'We couldn\u2019t work out which city you\u2019re in. Try again in a bit.'
    }
  }
  return 'Couldn\u2019t send your request. Please try again.'
}
