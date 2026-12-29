import { useCallback, useEffect, useRef, useState } from 'react'
import { postJson } from '../../api/client'
import { getEvent, getMyRaidRank, getRaidTop } from '../../api/raid'
import { normalizeTopFighters } from '../../utils/raidState'
import { raidPaymentUiAllowed } from '../../config/raidAccess'

// What the raid screen needs besides the raid itself, each read once when the
// screen opens (and again when the raid changes under it, e.g. after paying):
//   top      the ten best fighters (null until loaded)
//   me       { rank, damage, shareOfTarget, totalParticipants } - only for a
//            player who has fought
//   event    the raid's event (its entryFee decides Join vs Pay) - only read
//            while the player is not registered
//   pending  this player's unpaid (PENDING) registration, if any - so Pay
//            continues that one instead of making a second
// Every part fails alone: a missing leaderboard never blocks the button.
export function useRaidScreenData(raid, userId) {
  const eventId = raid?.eventId ?? null
  // The apps never read the entry fee or payment history (no payment UI).
  const registered = Boolean(raid?.iAmRegistered) || !raidPaymentUiAllowed()
  const fought = Boolean(raid?.iHaveFought)
  const [state, setState] = useState({
    top: null,
    topError: false,
    topLocked: false,
    me: null,
    event: null,
    eventError: false,
    pending: null,
    loading: true,
  })
  const seq = useRef(0)

  const load = useCallback(() => {
    if (!eventId) return
    const mine = ++seq.current
    setState((s) => ({ ...s, loading: true }))
    Promise.allSettled([
      getRaidTop(eventId, 10),
      registered ? null : getEvent(eventId),
      fought ? getMyRaidRank(eventId) : null,
      registered || !userId
        ? null
        : postJson(`/v1/athlete/${userId}/history`, {
            pageNumber: 1,
            noOfRecords: 500,
          }),
    ]).then(([top, event, me, history]) => {
      if (mine !== seq.current) return
      const entry = (
        history?.status === 'fulfilled' ? history.value?.content || [] : []
      ).find((h) => h.eventId === eventId)
      setState({
        top:
          top.status === 'fulfilled'
            ? normalizeTopFighters(top.value, userId)
            : null,
        // The list is for paid entrants only: "retry" would never work.
        topLocked: top.reason?.errorCode === 'RAID_ENTRY_REQUIRED',
        topError: top.status === 'rejected',
        me: me?.status === 'fulfilled' ? me.value : null,
        event: event?.status === 'fulfilled' ? event.value : null,
        eventError: event?.status === 'rejected',
        pending:
          entry?.paymentStatus === 'PENDING' && entry.registrationId
            ? { registrationId: entry.registrationId }
            : null,
        loading: false,
      })
    })
  }, [eventId, registered, fought, userId])

  useEffect(() => {
    load()
    return () => {
      // Intentional: bumps the counter so an answer still in flight when this
      // screen closes (or the raid changes) is dropped, not applied.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      seq.current++
    }
  }, [load])

  return { ...state, reload: load }
}
