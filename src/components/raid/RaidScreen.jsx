/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useState } from 'react'
import GameButton from '../ui/GameButton'
import Avatar from '../../game/ui/Avatar'
import TermsAgreement from '../TermsAgreement'
import { IconCheck, IconChevronLeft, IconClock, IconSwords } from '../GameIcons'
import { resolveFileUrl } from '../../api/client'
import { useEventRegistration } from '../../hooks/useEventRegistration'
import { useRaidClock } from '../../hooks/useRaid'
import {
  clearRaidPaymentStarted,
  markRaidPaymentStarted,
} from '../../state/raidStore'
import { openPaymentExternal } from '../../utils/externalLink'
import { raidPaymentUiAllowed } from '../../config/raidAccess'
import { FIGHT_BLOCK_COPY } from '../../utils/raidFight'
import { formatNumber } from '../../utils/format'
import {
  RAID_ACTION,
  formatDamage,
  formatTimeLeft,
  hpRemainingFraction,
  raidAction,
  raidMsLeft,
  remainingHp,
} from '../../utils/raidState'
import { isSeasonActive } from '../../theme/season'
import { SnowDrift } from '../../theme/seasonArt'
import BossArt from './BossArt'
import { useRaidScreenData } from './useRaidScreenData'
import './raid.css'

// The boss raid screen (opened from the main-screen chip): the boss, its HP,
// the top fighters and ONE big button whose state follows the player:
//   Join · Pay Rs. X · Fight · Already fought · Defeated
// (utils/raidState.js raidAction). Joining and paying use the event
// registration flow; a payment page opens OUTSIDE the game, and coming back
// re-reads the raid (hooks/useRaid.js).
//
// `onFight(raid)`: starts the one-run fight. Without it the Fight button is
// shown but not tappable. `fightBlock` (utils/raidFight.js fightBlockReason):
// a fight for this raid already exists on the phone - Fight stays off and says
// why. `fightBusy`: the Fight tap is being checked with the server.
// `onOpenRewards`: shown ("Choose your reward") while a reward choice waits.
export default function RaidScreen({
  raid,
  userId,
  offline = false,
  refresh,
  onClose,
  onFight,
  fightBlock = null,
  fightBusy = false,
  onOpenRewards = null,
}) {
  const now = useRaidClock(true)
  const data = useRaidScreenData(raid, userId)
  // Android / iOS: no entry fee, no Join / Pay button, no terms link, no
  // browser payment page - the player got in outside the app.
  const entryUi = raidPaymentUiAllowed()
  const entryFee = Number(data.event?.entryFee) || 0
  const registration = useEventRegistration({
    eventId: raid.eventId,
    entryFee,
    openPayment: openPaymentExternal,
  })
  const [agreed, setAgreed] = useState(false)
  const [payingOutside, setPayingOutside] = useState(false)

  const action = raidAction(raid, { entryFee, now })
  const hideEntry =
    !entryUi && (action === RAID_ACTION.JOIN || action === RAID_ACTION.PAY)
  const needsEntry =
    entryUi && (action === RAID_ACTION.JOIN || action === RAID_ACTION.PAY)
  // Join vs Pay needs the entry fee; never guess "free".
  const feeKnown = !needsEntry || data.event != null
  // The first registration asks for the event terms (same as the event
  // page); finishing an unpaid one does not.
  const needsTerms = needsEntry && !data.pending
  const left = hpRemainingFraction(raid.currentScore, raid.targetScore)
  const myDamage = data.me?.damage ?? raid.myDamage ?? 0

  async function handleEntry() {
    if (action === RAID_ACTION.PAY) markRaidPaymentStarted()
    const result = await registration.register({
      pendingRegistrationId: data.pending?.registrationId ?? null,
    })
    if (result === 'payment') {
      setPayingOutside(true)
      return
    }
    clearRaidPaymentStarted()
    // Joined (or the server says we already were): show the true state now.
    await refresh?.({ fresh: true })
  }

  let button
  if (hideEntry) {
    button = null
  } else if (!feeKnown) {
    button = data.eventError ? (
      <GameButton variant="danger" size="lg" fullWidth onClick={data.reload}>
        Couldn&apos;t load · Tap to retry
      </GameButton>
    ) : (
      <GameButton variant="danger" size="lg" fullWidth disabled>
        Loading…
      </GameButton>
    )
  } else if (needsEntry) {
    button = (
      <GameButton
        variant="danger"
        size="lg"
        fullWidth
        loading={registration.registering}
        disabled={
          offline || registration.registering || (needsTerms && !agreed)
        }
        onClick={handleEntry}
      >
        {action === RAID_ACTION.PAY
          ? `Pay Rs. ${formatNumber(entryFee)}`
          : 'Join the raid'}
      </GameButton>
    )
  } else if (action === RAID_ACTION.FIGHT) {
    button = (
      <GameButton
        variant="danger"
        size="lg"
        fullWidth
        loading={fightBusy}
        disabled={offline || !onFight || Boolean(fightBlock)}
        onClick={() => onFight?.(raid)}
      >
        Fight · one run only
      </GameButton>
    )
  } else {
    button = (
      <GameButton
        variant="neutral"
        size="lg"
        fullWidth
        disabled
        className="raid-btn-done"
      >
        {action === RAID_ACTION.FOUGHT
          ? 'Already fought'
          : raid.defeated
            ? 'Boss defeated'
            : 'Raid over'}
        {action === RAID_ACTION.FOUGHT && (
          <IconCheck className="raid-btn-done-check" aria-hidden="true" />
        )}
      </GameButton>
    )
  }

  let youLabel = entryUi ? 'You · not joined yet' : 'You'
  if (raid.iHaveFought) {
    youLabel = data.me?.rank
      ? `You · #${data.me.rank}${
          data.me.totalParticipants ? ` of ${data.me.totalParticipants}` : ''
        }`
      : 'You · fought'
  } else if (raid.iAmRegistered) youLabel = 'You · not fought yet'

  return (
    <div
      className="raid-screen"
      role="dialog"
      aria-modal="true"
      aria-label={`Boss raid: ${raid.boss?.name || 'boss'}`}
      data-testid="raid-screen"
    >
      <header className="raid-hero">
        <button
          type="button"
          className="raid-back"
          onClick={onClose}
          aria-label="Back"
        >
          <IconChevronLeft aria-hidden="true" />
        </button>
        <BossArt
          boss={raid.boss}
          className="raid-hero-art"
          alt={raid.boss?.name || 'Boss'}
        />
        <h1 className="raid-name">{raid.boss?.name || 'Boss raid'}</h1>
        {raid.boss?.tagline && (
          <p className="raid-tagline">&ldquo;{raid.boss.tagline}&rdquo;</p>
        )}
        {isSeasonActive() && <SnowDrift className="raid-snow" />}
      </header>

      <div className="raid-body">
        <section className="raid-hp">
          <div className="raid-hp-row">
            <span className="raid-hp-label">BOSS HP</span>
            <span className="raid-time-pill">
              <IconClock className="raid-time-icon" aria-hidden="true" />
              {raid.defeated
                ? 'Defeated'
                : `${formatTimeLeft(raidMsLeft(raid, now))} left`}
            </span>
          </div>
          <div className="raid-hp-row">
            <span className="raid-hp-big">
              <span className="raid-hp-num" data-testid="raid-hp">
                <b>{formatNumber(remainingHp(raid))}</b> /{' '}
                {formatNumber(Math.round(raid.targetScore))}
              </span>
              <span className="raid-hp-unit"> HP</span>
            </span>
            <span className="raid-hp-pct">
              {Math.round(left * 100)}%{left < 1 ? ' left' : ''}
            </span>
          </div>
          <div
            className="raid-hp-bar"
            role="progressbar"
            aria-label="Boss HP"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(left * 100)}
          >
            <div
              className="raid-hp-fill"
              style={{ transform: `scaleX(${left})` }}
            />
          </div>
          <p className="raid-hp-sub">
            Everyone&apos;s runs hit the boss together.
          </p>
        </section>

        <section className="raid-top" aria-label="Top fighters">
          <h2 className="raid-top-title">TOP FIGHTERS</h2>
          <ol className="raid-top-list">
            {data.top == null ? (
              <li className="raid-top-empty">
                {data.topError ? (
                  <button
                    type="button"
                    className="raid-link"
                    onClick={data.reload}
                  >
                    Couldn&apos;t load · Tap to retry
                  </button>
                ) : (
                  'Loading…'
                )}
              </li>
            ) : data.top.length === 0 ? (
              <li className="raid-top-empty">
                <IconSwords
                  className="raid-top-empty-icon"
                  aria-hidden="true"
                />
                No one has fought yet. Be the first!
              </li>
            ) : (
              data.top.map((f) => (
                <li
                  key={f.key}
                  className={`raid-fighter${f.isMe ? ' is-me' : ''}`}
                >
                  <span
                    className={`raid-rank raid-rank-${Math.min(f.rank, 4)}`}
                  >
                    {f.rank}
                  </span>
                  <Avatar
                    src={f.photo ? resolveFileUrl(f.photo) : undefined}
                    name={f.name}
                    size={28}
                  />
                  <span className="raid-fighter-name">{f.name}</span>
                  <span className="raid-fighter-dmg">
                    {formatDamage(f.damage)}
                  </span>
                </li>
              ))
            )}
          </ol>
          <div className="raid-you">
            <span className="raid-you-label">{youLabel}</span>
            <span className="raid-fighter-dmg" data-testid="raid-my-damage">
              {raid.iHaveFought ? formatDamage(myDamage) : '0.0'}
            </span>
          </div>
        </section>

        {needsEntry && feeKnown && data.pending && (
          <p className="raid-note">
            Your last payment didn&apos;t finish. Pick up where you left off.
          </p>
        )}
        {needsEntry && feeKnown && needsTerms && (
          <TermsAgreement
            id="raid-terms-agreement"
            to="/terms/event-registration"
            checked={agreed}
            onChange={setAgreed}
          />
        )}
        {needsEntry && feeKnown && needsTerms && !agreed && (
          <p className="raid-hint" data-testid="raid-terms-hint">
            Tick the box to {action === RAID_ACTION.PAY ? 'pay' : 'join'}
          </p>
        )}
        {registration.registerError && (
          <p className="raid-error" role="alert">
            {registration.registerError}
          </p>
        )}
        {payingOutside && needsEntry && (
          <p className="raid-note">
            Finish paying in the browser, then come back. This updates by
            itself.
          </p>
        )}
        {fightBlock && action === RAID_ACTION.FIGHT && (
          <p className="raid-note" data-testid="raid-fight-block">
            {FIGHT_BLOCK_COPY[fightBlock]}
          </p>
        )}
        {offline && (needsEntry || action === RAID_ACTION.FIGHT) && (
          <p className="raid-note">You&apos;re offline. Connect to continue.</p>
        )}

        {raid.hasPendingRewardChoice === true && onOpenRewards && (
          <div className="raid-action">
            <GameButton
              variant="gold"
              size="lg"
              fullWidth
              data-testid="raid-choose-rewards"
              onClick={onOpenRewards}
            >
              Choose your reward
            </GameButton>
          </div>
        )}
        {button && <div className="raid-action">{button}</div>}
      </div>
    </div>
  )
}
