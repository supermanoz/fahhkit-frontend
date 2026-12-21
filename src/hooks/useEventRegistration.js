import { useCallback, useRef, useState } from 'react'
import { ApiError, postJson } from '../api/client'
import { navigateToPayment } from '../utils/safeUrl'

// Registering for an event, and paying for it when it has an entry fee - the
// one implementation behind the event page and the in-game boss raid screen.
//
//   POST /v1/event/{id}/register
//   fee > 0 -> POST /v1/event/registration/{registrationId}/initiate-payment,
//              then hand the returned payment URL to `openPayment`
//   free    -> the registration comes back PAID at once
//
// `openPayment(url)` decides how the payment page opens. The default leaves
// this page for it (the website); the game passes one that opens it outside
// the game window, so a running game is never torn down. It throws on an
// unsafe link, which lands in `registerError` like any other failure.
//
// `register({ pendingRegistrationId })`: the player already has a PENDING
// (unpaid) registration. With the id, no new registration is made at all - the
// payment is started on that one. Without it, the server is asked to register
// as before (the event page's behaviour).
//
// register() resolves 'registered' (free, done) | 'payment' (payment page
// opened) | 'failed'. Only one call runs at a time.
export function useEventRegistration({
  eventId,
  entryFee,
  openPayment = navigateToPayment,
}) {
  const [registration, setRegistration] = useState(null)
  const [registering, setRegistering] = useState(false)
  const [registerError, setRegisterError] = useState(null)
  const busyRef = useRef(false)

  const register = useCallback(
    async ({ pendingRegistrationId = null } = {}) => {
      if (busyRef.current) return 'failed'
      busyRef.current = true
      setRegisterError(null)
      setRegistering(true)
      try {
        const data = pendingRegistrationId
          ? { registrationId: pendingRegistrationId }
          : await postJson(`/v1/event/${eventId}/register`)
        if (Number(entryFee) > 0) {
          const payment = await postJson(
            `/v1/event/registration/${data.registrationId}/initiate-payment`
          )
          openPayment(payment.paymentUrl)
          return 'payment'
        }
        setRegistration(data)
        return 'registered'
      } catch (err) {
        const message =
          err instanceof ApiError
            ? err.message
            : 'Could not complete registration. Please try again.'
        // "Already registered" from the register call is fine (the player is
        // in); from a payment on a known registration it is a real failure.
        if (
          pendingRegistrationId ||
          !message.toLowerCase().includes('already registered')
        ) {
          setRegisterError(message)
        }
        return 'failed'
      } finally {
        busyRef.current = false
        setRegistering(false)
      }
    },
    [eventId, entryFee, openPayment]
  )

  return {
    registration,
    setRegistration,
    registering,
    registerError,
    register,
  }
}
