/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useRef, useState } from 'react'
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
import {
  RAID_IN_APP_PAYMENT,
  raidPaymentUiAllowed,
} from '../../config/raidAccess'
import { ATTACKED_TODAY_BLOCKS, FIGHT_BLOCK_COPY } from '../../utils/raidFight'
import { formatNumber } from '../../utils/format'
import {
  RAID_ACTION,
  formatDamage,
  formatTimeLeft,
  hpRemainingFraction,
  isAttackedToday,
  localDayKey,
  msUntilLocalMidnight,
  cleanTagline,
  raidAction,
  raidMsLeft,
  remainingHp,
} from '../../utils/raidState'
import { isSeasonActive } from '../../theme/season'
import { SnowDrift } from '../../theme/seasonArt'
import BossArt from './BossArt'
import RaidLore from './RaidLore'
import { useRaidScreenData } from './useRaidScreenData'
import './raid.css'

// The boss raid screen (opened from the main-screen chip): the boss, its HP,
// the top fighters and ONE big button whose state follows the player:
//   Join · Fight · Attacked today · Defeated
// (utils/raidState.js raidAction). A FREE raid joins through the event
// registration flow. A raid with an entry fee the player has not registered
// for shows only a calm "You haven't registered" state with "Check again" -
// no price, no Pay, no link out (store policy; RAID_IN_APP_PAYMENT = true
// brings the old Pay flow back). The screen re-reads the raid fresh every
// time it opens, and hooks/useRaid.js keeps it fresh on resume / every 5 min,
// so a player who registered elsewhere sees Fight without restarting.
//
// `onFight(raid)`: starts the one-run fight. Without it the Fight button is
// shown but not tappable. `fightBlock` (utils/raidFight.js fightBlockReason):
// a fight for this raid already exists on the phone - Fight stays off and says
// why. `fightBusy`: the Fight tap is being checked with the server.
// `onOpenRewards`: shown ("Choose your reward") while a reward choice waits.
// Least time between two "Check again" reads.
export const CHECK_AGAIN_GAP_MS = 5000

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

  // Always ask the server for THIS moment's raid when the screen opens.
  const refreshRef = useRef(refresh)
  refreshRef.current = refresh
  useEffect(() => {
    refreshRef.current?.({ fresh: true })
  }, [])
  const registration = useEventRegistration({
    eventId: raid.eventId,
    entryFee,
    openPayment: openPaymentExternal,
  })
  const [agreed, setAgreed] = useState(false)
  const [payingOutside, setPayingOutside] = useState(false)

  // One attack per local day: today's attack is made when the server says so
  // (attackedToday) or a run for this raid that started today is on the phone
  // (fightBlock). Yesterday's never counts; the clock flips it at midnight.
  const attacked =
    ATTACKED_TODAY_BLOCKS.includes(fightBlock) || isAttackedToday(raid, now)
  const action = raidAction(raid, { entryFee, now, attackedToday: attacked })
  // The local date changed while the screen is open: read the raid again (the
  // server's attackedToday is for the new day now).
  const day = localDayKey(now)
  const dayRef = useRef(day)
  useEffect(() => {
    if (dayRef.current === day) return
    dayRef.current = day
    refreshRef.current?.({ fresh: true })
  }, [day])
  const entryAction = action === RAID_ACTION.JOIN || action === RAID_ACTION.PAY
  // Not registered and no in-app way in: the apps (fee unknown, never read), or
  // a raid whose entry fee is known to be > 0 (a pending payment included).
  const notRegistered =
    entryAction &&
    (!entryUi || (!RAID_IN_APP_PAYMENT && data.event != null && entryFee > 0))
  const needsEntry = entryUi && entryAction && !notRegistered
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

  // "Check again": a fresh read of the raid, at most once every 5 s.
  const [checking, setChecking] = useState(false)
  const [cooling, setCooling] = useState(false)
  const [checked, setChecked] = useState(false)
  const lastCheck = useRef(0)
  const coolTimer = useRef(null)
  useEffect(() => () => clearTimeout(coolTimer.current), [])
  async function handleCheckAgain() {
    const t = Date.now()
    if (checking || t - lastCheck.current < CHECK_AGAIN_GAP_MS) return
    lastCheck.current = t
    setChecking(true)
    setCooling(true)
    clearTimeout(coolTimer.current)
    coolTimer.current = setTimeout(() => setCooling(false), CHECK_AGAIN_GAP_MS)
    try {
      await refresh?.({ fresh: true })
    } finally {
      setChecking(false)
      setChecked(true)
    }
  }

  let button
  if (notRegistered) {
    button = (
      <div className="raid-notreg" data-testid="raid-not-registered">
        <p className="raid-notreg-text">
          You haven&apos;t registered for this raid.
        </p>
        {checked && !checking && (
          <p className="raid-hint" role="status">
            Still not registered.
          </p>
        )}
        <GameButton
          variant="neutral"
          size="lg"
          fullWidth
          loading={checking}
          disabled={offline || checking || cooling}
          onClick={handleCheckAgain}
        >
          Check again
        </GameButton>
      </div>
    )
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
        Fight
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
        {action === RAID_ACTION.ATTACKED
          ? 'Attacked today - come back tomorrow'
          : raid.defeated
            ? 'Boss defeated'
            : 'Raid over'}
        {action === RAID_ACTION.ATTACKED && (
          <IconCheck className="raid-btn-done-check" aria-hidden="true" />
        )}
      </GameButton>
    )
  }

  let youLabel = entryUi ? 'You · not registered' : 'You'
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
      <button
        type="button"
        className="raid-back"
        onClick={onClose}
        aria-label="Back"
      >
        <IconChevronLeft aria-hidden="true" />
      </button>
      <div className="raid-scroll" data-testid="raid-scroll">
        <header className="raid-hero">
          <BossArt
            boss={raid.boss}
            className="raid-hero-art"
            alt={raid.boss?.name || 'Boss'}
          />
          <h1 className="raid-name">{raid.boss?.name || 'Boss raid'}</h1>
          {cleanTagline(raid.boss?.tagline) && (
            <p className="raid-tagline">
              &ldquo;{cleanTagline(raid.boss.tagline)}&rdquo;
            </p>
          )}
          {isSeasonActive() && <SnowDrift className="raid-snow" />}
        </header>

        <div className="raid-body">
          <RaidLore
            lore={raid.boss?.lore}
            description={
              raid.description ??
              raid.eventDescription ??
              data.event?.description
            }
          />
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
          {action === RAID_ACTION.ATTACKED && (
            <p className="raid-note" data-testid="raid-reset-time">
              New attack in {formatTimeLeft(msUntilLocalMidnight(now))}
            </p>
          )}
          {fightBlock &&
            fightBlock !== 'today' &&
            (action === RAID_ACTION.FIGHT ||
              action === RAID_ACTION.ATTACKED) && (
              <p className="raid-note" data-testid="raid-fight-block">
                {FIGHT_BLOCK_COPY[fightBlock]}
              </p>
            )}
          {offline &&
            (needsEntry || notRegistered || action === RAID_ACTION.FIGHT) && (
              <p className="raid-note">
                You&apos;re offline. Connect to continue.
              </p>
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
    </div>
  )
}
