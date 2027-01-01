import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ApiError,
  canManageEvents,
  getJson,
  postJson,
  resolveFileUrl,
} from '../api/client'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { useRaidPeek } from '../hooks/useRaid'
import { useEventRegistrationStatuses } from '../hooks/useRegisteredEvents'
import { useEventRegistration } from '../hooks/useEventRegistration'
import Navbar from '../components/Navbar'
import RaidCountdown from '../components/raid/RaidCountdown'
import Footer from '../components/Footer'
import Carousel from '../components/Carousel'
import TermsAgreement from '../components/TermsAgreement'
import FallbackPaymentCard from '../components/FallbackPaymentCard'
import { raidPaymentUiAllowed } from '../config/raidAccess'
import {
  EVENT_TYPE_LABELS,
  formatDate,
  isRegistrationClosed,
} from '../utils/events'
import './EventDetailPage.css'
import { formatNumber } from '../utils/format'

export default function EventDetailPage() {
  const { id } = useParams()
  const { user, isAuthed, loading: userLoading } = useCurrentUser()
  const registrationStatuses = useEventRegistrationStatuses()
  const [event, setEvent] = useState(null)
  // Raid block: only while this event is the open raid, or for 24 h after.
  const { raid: visibleRaid } = useRaidPeek(user?.id, event?.type === 'RAID')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [confirmingCancel, setConfirmingCancel] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState(null)
  const [agreedToTerms, setAgreedToTerms] = useState(false)
  const [selfApproving, setSelfApproving] = useState(false)
  const [selfApproveError, setSelfApproveError] = useState(null)
  const {
    registration,
    setRegistration,
    registering,
    registerError,
    register,
  } = useEventRegistration({ eventId: id, entryFee: event?.entryFee })

  useEffect(() => {
    getJson(`/v1/event/${id}`)
      .then(setEvent)
      .catch((err) =>
        setError(
          err instanceof ApiError
            ? err.message
            : 'Could not load this event. Please try again.'
        )
      )
      .finally(() => setLoading(false))
  }, [id])

  // Only a PENDING registration can be cancelled here (see EventService.cancelRegistration
  // on the backend) - a PAID one is a real registration, not an abandoned payment attempt.
  async function handleCancelRegistration() {
    setCancelError(null)
    setCancelling(true)
    try {
      const data = await postJson(
        `/v1/event/registration/${currentRegistrationId}/cancel`
      )
      setRegistration(data)
      setConfirmingCancel(false)
    } catch (err) {
      setCancelError(
        err instanceof ApiError
          ? err.message
          : 'Could not cancel your registration. Please try again.'
      )
    } finally {
      setCancelling(false)
    }
  }

  // Staff only: mark their OWN unpaid registration as paid (for testing),
  // through the same call the registrants page uses.
  async function handleSelfApprove() {
    setSelfApproveError(null)
    setSelfApproving(true)
    try {
      const updated = await postJson(
        '/v1/event/registration/update-payment-status',
        {
          registrationId: currentRegistrationId,
          paymentStatus: 'PAID',
          remarks: 'Staff self-approval for testing',
        }
      )
      setRegistration({
        ...registration,
        registrationId: currentRegistrationId,
        ...updated,
        paymentStatus: updated?.paymentStatus || 'PAID',
      })
      getJson(`/v1/event/${id}`)
        .then(setEvent)
        .catch(() => {})
    } catch (err) {
      setSelfApproveError(
        err instanceof ApiError
          ? err.message
          : 'Could not update your registration. Please try again.'
      )
    } finally {
      setSelfApproving(false)
    }
  }

  const images = event
    ? [event.eventImageUrl1, event.eventImageUrl2, event.eventImageUrl3].filter(
        Boolean
      )
    : []
  const closed = event?.status === 'CANCELLED' || event?.status === 'COMPLETED'
  const deadlinePassed = isRegistrationClosed(event)
  const historyEntry = registrationStatuses.get(id)
  const currentStatus =
    registration?.paymentStatus || historyEntry?.paymentStatus
  const currentRegistrationId =
    registration?.registrationId || historyEntry?.registrationId
  // A free event (entry fee empty or 0) never has a payment to finish: a
  // PENDING / FAILED / CANCELLED registration there (e.g. made when it still had a fee, or
  // not approved yet) is just waiting for staff. No payment button or text,
  // and initiate-payment is never called.
  const showSelfApprove =
    canManageEvents(user) &&
    Boolean(currentRegistrationId) &&
    Boolean(currentStatus) &&
    currentStatus !== 'PAID'
  const awaitingApproval =
    event != null &&
    !(Number(event.entryFee) > 0) &&
    (currentStatus === 'PENDING' ||
      currentStatus === 'FAILED' ||
      currentStatus === 'CANCELLED')

  const selfApproveBlock = showSelfApprove ? (
    <div className="event-detail-self-approve">
      {selfApproveError && (
        <div className="banner error" role="alert">
          {selfApproveError}
        </div>
      )}
      <button
        type="button"
        className="btn btn-outline btn-sm btn-block"
        onClick={handleSelfApprove}
        disabled={selfApproving}
      >
        {selfApproving ? 'Updating…' : 'Mark my registration as paid (staff)'}
      </button>
    </div>
  ) : null

  const raidShown = event?.type === 'RAID' && visibleRaid?.eventId === event.id

  // Manual-payment fallback: web only, paid events, and never for a player who
  // has paid (or whose status is still unknown, so they aren't asked twice).
  const showFallbackPay =
    raidPaymentUiAllowed() &&
    Number(event?.entryFee) > 0 &&
    !userLoading &&
    !registrationStatuses.loading &&
    currentStatus !== 'PAID'

  return (
    <div className="event-detail-page">
      <Navbar />
      <div className="event-detail-top">
        <div className="event-detail-back">
          <Link to="/events" className="event-detail-back-link">
            &larr; Back to Events
          </Link>
          {canManageEvents(user) && (
            <div className="event-detail-manage-actions">
              <Link
                to={`/events/${id}/registrations`}
                className="btn btn-outline"
              >
                View Registrants
              </Link>
              <Link to={`/events/${id}/edit`} className="btn btn-outline">
                Edit Event
              </Link>
            </div>
          )}
        </div>

        {error && <div className="banner error">{error}</div>}
        {loading && <p className="event-detail-muted">Loading...</p>}
      </div>

      {!loading && event && (
        <>
          {images.length > 0 ? (
            <div className="event-detail-gallery">
              <Carousel
                slides={images.map((img) => ({
                  image: resolveFileUrl(img),
                  content: <></>,
                }))}
                intervalMs={7000}
              />
            </div>
          ) : (
            <div
              className="event-detail-gallery event-detail-gallery-empty"
              aria-hidden="true"
            />
          )}

          <div className="event-detail-wrap">
            <div className="event-detail-body">
              <div className="event-detail-main glass-card" data-aos="fade-up">
                <span className="event-card-type">
                  {EVENT_TYPE_LABELS[event.type] || event.type}
                </span>
                <h1>{event.name}</h1>
                {event.description && (
                  <p className="event-detail-description">
                    {event.description}
                  </p>
                )}

                {/* Co-op raid: every registrant's run score is damage on
                    the boss (currentScore) until it hits targetScore. The
                    backend tallies it on a schedule, so this is as of the
                    last page load. */}
                {raidShown && event.targetScore > 0 && (
                  <div className="event-raid">
                    <div className="event-raid-head">
                      <span>
                        {event.raidDefeatedAt
                          ? '🏆 Boss defeated!'
                          : '🐉 Raid boss'}
                      </span>
                      <span>
                        {formatNumber(event.currentScore || 0)} /{' '}
                        {formatNumber(event.targetScore)} dmg
                      </span>
                    </div>
                    <div
                      className="event-raid-bar"
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={event.targetScore}
                      aria-valuenow={event.currentScore || 0}
                    >
                      <div
                        className={`event-raid-fill ${event.raidDefeatedAt ? 'is-defeated' : ''}`}
                        style={{
                          width: `${Math.min(
                            100,
                            ((event.currentScore || 0) / event.targetScore) *
                              100
                          )}%`,
                        }}
                      />
                    </div>
                    {!event.raidDefeatedAt && (
                      <RaidCountdown
                        startsAt={event.date}
                        endsAt={event.raidEndsAt}
                      />
                    )}
                    {!event.raidDefeatedAt && (
                      <p className="event-raid-note">
                        Every registered runner&apos;s run chips away at it.
                        Bring friends.
                      </p>
                    )}
                  </div>
                )}

                <dl className="event-detail-meta">
                  <div>
                    <dt>Date</dt>
                    <dd>{formatDate(event.date)}</dd>
                  </div>
                  {event.venue && (
                    <div>
                      <dt>Venue</dt>
                      <dd>{event.venue}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Entry Fee</dt>
                    <dd>
                      {Number(event.entryFee) > 0 ? event.entryFee : 'Free'}
                    </dd>
                  </div>
                  {event.capacity != null && (
                    <div>
                      <dt>Capacity</dt>
                      <dd>{event.capacity}</dd>
                    </div>
                  )}
                  {event.registrationDeadline && (
                    <div>
                      <dt>Registration Deadline</dt>
                      <dd>{formatDate(event.registrationDeadline)}</dd>
                    </div>
                  )}
                </dl>
              </div>

              <div
                className={`event-detail-side ${showFallbackPay ? 'has-fallback' : ''}`}
              >
                <aside
                  className="event-detail-register glass-card"
                  data-aos="fade-up"
                  data-aos-delay="100"
                >
                  <h2>Registration</h2>

                  {currentStatus === 'PAID' ? (
                    <div className="event-detail-registered">
                      <p className="event-detail-registered-title">
                        You&apos;re registered!
                      </p>
                      {registration?.registrationId && (
                        <dl>
                          <div>
                            <dt>Registration ID</dt>
                            <dd>{registration.registrationId}</dd>
                          </div>
                        </dl>
                      )}
                    </div>
                  ) : closed ? (
                    <p className="event-detail-muted">
                      {event.status === 'CANCELLED'
                        ? 'This event has been cancelled.'
                        : 'This event has already taken place.'}
                    </p>
                  ) : deadlinePassed ? (
                    <p className="event-detail-muted">
                      Registration for this event has closed.
                    </p>
                  ) : userLoading ? (
                    <p className="event-detail-muted">Loading...</p>
                  ) : canManageEvents(user) && event.type !== 'RAID' ? (
                    <>
                      <Link
                        to={`/events/${id}/registrations`}
                        className="btn btn-primary btn-block"
                      >
                        View Applicants
                      </Link>
                      {selfApproveBlock}
                    </>
                  ) : isAuthed ? (
                    <>
                      {canManageEvents(user) && (
                        <Link
                          to={`/events/${id}/registrations`}
                          className="btn btn-outline btn-block"
                        >
                          View Applicants
                        </Link>
                      )}
                      {selfApproveBlock}
                      {awaitingApproval && (
                        <p
                          className="event-detail-muted"
                          data-testid="event-awaiting-approval"
                        >
                          Your registration is waiting for approval. Ask the
                          organiser.
                        </p>
                      )}
                      {!awaitingApproval && currentStatus === 'PENDING' && (
                        <p className="event-detail-muted">
                          Your last payment attempt didn&apos;t finish — pick up
                          where you left off.
                        </p>
                      )}
                      {!awaitingApproval &&
                        (currentStatus === 'FAILED' ||
                          currentStatus === 'CANCELLED') && (
                          <p className="event-detail-muted">
                            Your last payment didn&apos;t go through. You can
                            try again.
                          </p>
                        )}
                      {registerError && (
                        <div className="banner error">{registerError}</div>
                      )}
                      {!currentStatus && (
                        <TermsAgreement
                          id="event-terms-agreement"
                          to="/terms/event-registration"
                          checked={agreedToTerms}
                          onChange={setAgreedToTerms}
                        />
                      )}
                      {!awaitingApproval && (
                        <button
                          type="button"
                          className="btn btn-primary btn-block"
                          onClick={() =>
                            register({
                              pendingRegistrationId:
                                currentStatus === 'PENDING'
                                  ? currentRegistrationId
                                  : null,
                            })
                          }
                          disabled={
                            registering || (!currentStatus && !agreedToTerms)
                          }
                        >
                          {registering
                            ? 'Redirecting...'
                            : currentStatus
                              ? 'Complete Payment'
                              : 'Register for this Event'}
                        </button>
                      )}
                      {currentStatus === 'PENDING' && currentRegistrationId && (
                        <div className="event-detail-cancel-registration">
                          {cancelError && (
                            <div className="banner error">{cancelError}</div>
                          )}
                          {confirmingCancel ? (
                            <>
                              <p className="event-detail-muted">
                                Cancel this pending registration?
                              </p>
                              <div className="event-detail-cancel-actions">
                                <button
                                  type="button"
                                  className="btn btn-outline btn-block"
                                  onClick={() => setConfirmingCancel(false)}
                                  disabled={cancelling}
                                >
                                  Keep It
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-block"
                                  onClick={handleCancelRegistration}
                                  disabled={cancelling}
                                >
                                  {cancelling
                                    ? 'Cancelling...'
                                    : 'Confirm Cancel'}
                                </button>
                              </div>
                            </>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-outline btn-danger-outline btn-block"
                              onClick={() => setConfirmingCancel(true)}
                            >
                              Cancel Registration
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <p className="event-detail-muted">
                        Sign up for a FahhKit account to register for this
                        event.
                      </p>
                      <Link
                        to="/register"
                        className="btn btn-primary btn-block"
                      >
                        Sign Up to Register
                      </Link>
                    </>
                  )}
                </aside>
                {showFallbackPay && <FallbackPaymentCard />}
              </div>
            </div>
          </div>
        </>
      )}
      <Footer />
    </div>
  )
}
