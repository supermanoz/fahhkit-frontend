/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import {
  IconArea,
  IconBolt,
  IconCheck,
  IconClock,
  IconFlagCheckered,
  IconHelmet,
  IconRunning,
} from './GameIcons'
import HeroFigure from './HeroFigure'
import GameButton from './ui/GameButton'
import { Skeleton } from '../game/ui/Misc'
import { isNative } from '../utils/geo'
import { formatCoins } from '../utils/format'
import { formatLastUpdated } from '../utils/profileCache'
import { useCountdown } from '../hooks/useCountdown'
import {
  TIER_LABEL,
  coinSummary,
  countDone,
  formatProgress,
  formatReset,
  formatTarget,
  goalText,
  isAlmostThere,
  isUrgentReset,
  loadAnim,
  paceFromDescription,
  progressPercent,
  saveAnim,
  sortByTier,
} from '../utils/quests'
import './QuestsPanel.css'

// A bar that has started never looks empty.
const MIN_FILL_PCT = 8
const fillPct = (q) =>
  q.completed
    ? 100
    : q.progress > 0
      ? Math.max(MIN_FILL_PCT, progressPercent(q))
      : 0

const TYPE_ICON = {
  DISTANCE: IconFlagCheckered,
  DURATION: IconClock,
  LOOP_CLOSED: IconArea,
  PACE: IconBolt,
  RUN_COUNT: IconRunning,
  HERO_RUN: IconHelmet,
}

function Tile({ quest, hero, isNew }) {
  const Icon = TYPE_ICON[quest.type] || IconRunning
  return (
    <span className="qp-tile">
      <span className="qp-tile-face" aria-hidden="true">
        {quest.type === 'HERO_RUN' && hero ? (
          <HeroFigure hero={hero} height={44} />
        ) : (
          <Icon />
        )}
      </span>
      <span className="qp-tier">{TIER_LABEL[quest.tier]}</span>
      {quest.completed && (
        <span
          className={`qp-check${isNew ? ' is-new' : ''}`}
          role="img"
          aria-label="Completed"
        >
          <IconCheck aria-hidden="true" />
        </span>
      )}
    </span>
  )
}

// Thick rounded bar, value written inside. Opens from the last value the
// player saw and fills up to the current one.
function Bar({ quest, from, reduced }) {
  const to = fillPct(quest)
  const [w, setW] = useState(reduced ? to : from)
  useEffect(() => {
    if (reduced) {
      setW(to)
      return undefined
    }
    const id = requestAnimationFrame(() => setW(to))
    return () => cancelAnimationFrame(id)
  }, [to, reduced])
  const almost = isAlmostThere(quest)
  return (
    <span
      className={`qp-bar${almost ? ' is-almost' : ''}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={quest.target}
      aria-valuenow={quest.progress}
      aria-valuetext={formatProgress(quest)}
    >
      {w > 0 && <span className="qp-fill" style={{ width: `${w}%` }} />}
      <span className="qp-bar-text" data-testid="quest-progress">
        {formatProgress(quest)}
      </span>
    </span>
  )
}

function RewardChip({ quest, isNew }) {
  return (
    <span
      className={`qp-reward${quest.completed ? ' is-done' : ''}`}
      aria-label={`${quest.rewardFahhcoin} Fahhcoin${quest.completed ? ', done' : ''}`}
    >
      {quest.completed ? 'Done ' : ''}+{formatCoins(quest.rewardFahhcoin)}
      <span className="game-coin" aria-hidden="true" />
      {isNew && (
        <span className="qp-burst" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <i key={i} style={{ '--a': `${i * 60}deg` }} />
          ))}
        </span>
      )}
    </span>
  )
}

function Details({ quest, hero, id, onStartRun }) {
  const pace =
    quest.type === 'PACE' ? paceFromDescription(quest.description) : null
  return (
    <div className="qp-more" id={id} data-testid="quest-details">
      {hero && (
        <div className="qp-hero" data-testid="quest-hero">
          <span className="qp-hero-pic" aria-hidden="true">
            <HeroFigure hero={hero} height={52} />
          </span>
          <span className="qp-hero-name">{hero.name}</span>
        </div>
      )}
      <dl className="qp-facts">
        <div>
          <dt>What to do</dt>
          <dd>{quest.description}</dd>
        </div>
        {pace && (
          <div>
            <dt>Speed</dt>
            <dd className="qp-pace" data-testid="quest-pace">
              {pace}
            </dd>
          </div>
        )}
        <div>
          <dt>Target</dt>
          <dd>
            {formatTarget(quest)} (you are at {formatProgress(quest)})
          </dd>
        </div>
        <div>
          <dt>Which runs</dt>
          <dd>Counts for Conquer and Training runs.</dd>
        </div>
        <div>
          <dt>Reward</dt>
          <dd>
            +{formatCoins(quest.rewardFahhcoin)} coins. Coins arrive after your
            run is scored.
          </dd>
        </div>
      </dl>
      {!quest.completed && onStartRun && (
        <GameButton size="md" fullWidth onClick={onStartRun}>
          Start run
        </GameButton>
      )}
    </div>
  )
}

function QuestCard({
  quest,
  hero,
  index,
  from,
  isNew,
  loopLocked,
  open,
  onToggle,
  onStartRun,
  reduced,
}) {
  const { completed, tier } = quest
  const detailsId = `qp-more-${quest.id}`
  const ref = useRef(null)
  // Opening a card near the bottom of the scrolling list brings it into view
  // once the expand animation has made room.
  const toggle = () => {
    onToggle()
    if (!open) {
      setTimeout(
        () =>
          ref.current?.scrollIntoView?.({
            block: 'nearest',
            behavior: reduced ? 'auto' : 'smooth',
          }),
        reduced ? 0 : 240
      )
    }
  }
  return (
    <motion.li
      ref={ref}
      className={`qp-card qp-${tier.toLowerCase()}${completed ? ' is-done' : ''}${open ? ' is-open' : ''}`}
      data-testid="quest-card"
      data-tier={tier}
      data-completed={completed ? 'true' : 'false'}
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: reduced ? 0 : index * 0.04 }}
    >
      <button
        type="button"
        className="qp-head"
        aria-expanded={open}
        aria-controls={detailsId}
        onClick={toggle}
      >
        <Tile quest={quest} hero={hero} isNew={isNew} />
        <span className="qp-mid">
          <span className="qp-title">{quest.title}</span>
          <span className="qp-goal">
            <span>{goalText(quest, hero?.name)}</span>
            {isAlmostThere(quest) && (
              <span className="qp-almost">Almost there!</span>
            )}
          </span>
          <Bar quest={quest} from={from} reduced={reduced} />
        </span>
        <RewardChip quest={quest} isNew={isNew} />
      </button>
      {loopLocked && !completed && (
        <p className="qp-note">
          Needs territory capture, which is not open in your area yet.
        </p>
      )}
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="more"
            className="qp-more-wrap"
            initial={reduced ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.22, ease: 'easeOut' }}
          >
            <Details
              quest={quest}
              hero={hero}
              id={detailsId}
              onStartRun={onStartRun}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  )
}

function Summary({ board, remaining }) {
  const { done, total } = countDone(board)
  const { earned, total: coinTotal } = coinSummary(board)
  const urgent = isUrgentReset(remaining)
  return (
    <div className="qp-sum" data-testid="quests-summary">
      <div className="qp-sum-row">
        <span className="qp-sum-title" data-testid="quests-done">
          {done} / {total} done
        </span>
        {board.resetsAt && (
          <span
            className={`qp-pill${urgent ? ' is-urgent' : ''}`}
            data-testid="quests-reset"
          >
            New quests in {formatReset(remaining)}
          </span>
        )}
      </div>
      <div
        className="qp-sum-bar"
        role="progressbar"
        aria-label="Quests done today"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
      >
        <span
          className="qp-sum-fill"
          style={{ width: `${total ? (done / total) * 100 : 0}%` }}
        />
        <span
          className="qp-sum-notches"
          style={{ gridTemplateColumns: `repeat(${total}, 1fr)` }}
        >
          {/* finished first, so the checks sit under the filled part */}
          {[...board.quests]
            .sort((a, b) => Number(b.completed) - Number(a.completed))
            .map((q) => (
              <span key={q.id} className="qp-notch">
                {q.completed && <IconCheck aria-hidden="true" />}
              </span>
            ))}
        </span>
      </div>
      <p className="qp-sum-coins" data-testid="quests-coins">
        +{formatCoins(earned)} / {formatCoins(coinTotal)} coins earned today
        <span className="game-coin" aria-hidden="true" />
      </p>
    </div>
  )
}

function Skeletons() {
  return (
    <ul className="qp-list" aria-hidden="true" data-testid="quests-skeleton">
      {[0, 1, 2, 3].map((i) => (
        <li key={i} className="qp-card qp-skel">
          <Skeleton width={56} height={56} />
          <span className="qp-skel-lines">
            <Skeleton width="60%" height={16} />
            <Skeleton width="40%" height={12} />
            <Skeleton width="100%" height={24} />
          </span>
        </li>
      ))}
    </ul>
  )
}

// The Quests tab of the daily-reward sheet. Read-only: the server counts runs
// and pays the coins itself, so there is nothing to claim here.
export default function QuestsPanel({
  quests, // useQuests()
  heroes = [],
  userId = null,
  offline = false,
  territoryLocked = false,
  onRetry,
  onStartRun,
}) {
  const { board, status } = quests
  const reduced = useReducedMotion()
  const [openId, setOpenId] = useState(null) // one card open at a time
  const remaining = useCountdown(board?.resetsAt ?? null, 0, true)
  const heroById = useMemo(
    () => new Map(heroes.map((h) => [String(h.id), h])),
    [heroes]
  )
  const list = useMemo(() => sortByTier(board?.quests ?? []), [board])

  // What the player last saw (bar start values) and which completions were
  // already celebrated: read once per board day, written back as they change.
  const questDate = board?.questDate ?? null
  const animRef = useRef(null)
  if (questDate && animRef.current?.date !== questDate) {
    animRef.current = { date: questDate, ...loadAnim(userId, questDate) }
  }
  const [celebrate, setCelebrate] = useState(() => new Set())
  useEffect(() => {
    const a = animRef.current
    if (!board || !a) return
    const fresh = board.quests
      .filter((q) => q.completed && !a.celebrated.has(q.id))
      .map((q) => q.id)
    if (fresh.length > 0) {
      fresh.forEach((id) => a.celebrated.add(id))
      setCelebrate((prev) => new Set([...prev, ...fresh]))
      if (!reduced) {
        if (isNative)
          Haptics.impact({ style: ImpactStyle.Light }).catch(() => {})
        else navigator.vibrate?.(15)
      }
    }
    // Remember where each bar got to for the next time the tab opens.
    board.quests.forEach((q) => {
      a.pct[q.id] = fillPct(q)
    })
    saveAnim(userId, board.questDate, a)
  }, [board, userId, reduced])

  const loading = !board && (status === 'loading' || status === 'idle')
  const failed = !board && status === 'error'
  const stale = Boolean(board) && (offline || quests.fromCache)

  return (
    <div className="qp" data-testid="quests-panel">
      {board && list.length > 0 && (
        <Summary board={board} remaining={remaining} />
      )}

      {stale && (
        <p className="qp-stale" role="status" data-testid="quests-stale">
          {offline ? "You're offline. " : "Couldn't refresh. "}
          {quests.updatedAt
            ? `Showing quests from ${formatLastUpdated(quests.updatedAt)}.`
            : 'Showing your last known quests.'}
        </p>
      )}

      {loading && <Skeletons />}

      {failed && (
        <div className="qp-state" role="alert" data-testid="quests-error">
          <p>{quests.error || 'Could not load your quests.'}</p>
          <GameButton variant="neutral" size="sm" onClick={onRetry}>
            Try again
          </GameButton>
        </div>
      )}

      {board && list.length === 0 && (
        <div className="qp-state" data-testid="quests-empty">
          <p>No quests today. Check back after the reset.</p>
        </div>
      )}

      {list.length > 0 && (
        <ul className="qp-list">
          {list.map((q, i) => (
            <QuestCard
              key={q.id}
              quest={q}
              index={i}
              hero={q.heroId ? heroById.get(q.heroId) : null}
              from={animRef.current?.pct?.[q.id] ?? 0}
              isNew={celebrate.has(q.id)}
              loopLocked={territoryLocked && q.type === 'LOOP_CLOSED'}
              open={openId === q.id}
              onToggle={() => setOpenId(openId === q.id ? null : q.id)}
              onStartRun={onStartRun}
              reduced={reduced}
            />
          ))}
        </ul>
      )}
    </div>
  )
}
