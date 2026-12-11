/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import StreakBadge from './StreakBadge'
import { useProfileStreak } from '../hooks/useProfileStreak'
import {
  cloneElement,
  isValidElement,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { AvatarWithBorder } from '../avatarBorders'
import MedalMini from '../medals/MedalMini'
import PodiumHero from './PodiumHero'
import GameButton from './ui/GameButton'
import { formatRank } from '../utils/leaderboardPaging'
import podiumArt from '../assets/podium-top3.webp'
import './LeaderboardPodium.css'
import './RankBadge.css'
import { rankBadgeClass } from '../utils/rankBadge'

// Streak flame after a name; falls back to the public profile when the
// leaderboard row doesn't carry one (see hooks/useProfileStreak.js).
function EntryStreak({ player }) {
  return <StreakBadge count={useProfileStreak(player)} size="sm" />
}

// Top-3 podium (2 · 1 · 3, winner raised) above a ranked list for everyone
// else. Shared by the Solo and Club leaderboards, so it takes pre-shaped
// rows: { key, rank, name, area, avatarSrc?, player?, badge?, isPlayer?, onClick? }.
// Each podium spot is the player's own avatar (or the club badge) with a
// "1st/2nd/3rd" label, the name and the stat underneath.

const AVATAR_COLORS = [
  '#ff7a29',
  '#4fc85e',
  '#4d9bff',
  '#b36bff',
  '#ff5a8a',
  '#20c3b0',
  '#e0a355',
]

function colorFor(name) {
  let hash = 0
  for (const ch of name || '') hash = (hash * 31 + ch.charCodeAt(0)) | 0
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}

const PLACE_LABEL = { 1: '1st', 2: '2nd', 3: '3rd' }
// Avatar px: bigger than the 40px list avatars, 1st bigger still.
const PODIUM_AVATAR = { 1: 76, 2: 60, 3: 60 }
// The 1st hero starts first, the others a beat later and a beat apart, so
// they decode one after another and never dance in lockstep.
const PODIUM_HERO_DELAY_MS = { 1: 0, 2: 450, 3: 900 }

// Hero stage (Top Players): the artwork is 1536x1024 and carries the banners
// and platforms. Each hero is anchored by its feet at the centre of the platform
// ring, as % of the stage; hero height is % of the stage height.
const STAGE_RATIO = 1024 / 1536
const STAGE_SPOT = {
  // left/top: hero feet, centred on the platform ring. avatarTop: avatar
  // centre, on the front of the platform. avatarPct: avatar width, % of the
  // stage width. heightPct: hero height, % of the stage height.
  // avatarDy: extra px below avatarTop (2nd/3rd sit a little lower than 1st).
  1: { left: 49.2, top: 58.5, heightPct: 41.5, avatarTop: 74.5, avatarPct: 15 },
  2: {
    left: 23.6,
    top: 64.5,
    heightPct: 30.5,
    avatarTop: 78,
    avatarPct: 14,
    avatarDy: 12,
  },
  3: {
    left: 76,
    top: 64.5,
    heightPct: 30.5,
    avatarTop: 78,
    avatarPct: 14,
    avatarDy: 12,
  },
}
// Used before the stage has been measured (and in jsdom).
const STAGE_FALLBACK_WIDTH = 360

function useElementWidth(ref) {
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return undefined
    setWidth(node.clientWidth)
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(node)
    return () => ro.disconnect()
  }, [ref])
  return width
}

// One club podium spot (no heroes): avatar/badge + 1st/2nd/3rd pill, name, stat.
function PodiumSpot({ entry, place }) {
  if (!entry) return <div className={`lb-podium-spot place-${place}`} />
  const size = PODIUM_AVATAR[place]
  return (
    <button
      type="button"
      className={`lb-podium-spot place-${place} ${entry.isPlayer ? 'is-player' : ''}`}
      onClick={entry.onClick}
      disabled={!entry.onClick}
    >
      {entry.badge ? (
        <span className="lb-podium-badge">
          {isValidElement(entry.badge)
            ? cloneElement(entry.badge, { size })
            : entry.badge}
        </span>
      ) : (
        <AvatarWithBorder
          player={entry.player}
          name={entry.name}
          src={entry.avatarSrc}
          size={size}
          fallbackColor={colorFor(entry.name)}
          initials={2}
          animated
          className="lb-avatar lb-podium-avatar"
          wrapClassName="lb-podium-avatar-wrap"
        />
      )}
      <span className="lb-podium-place">{PLACE_LABEL[place]}</span>
      <span className="lb-podium-name">
        <span className="lb-name-text club-name">{entry.name}</span>
        <EntryStreak player={entry.player} />
        {entry.isPlayer && <span className="lb-you-tag">You</span>}
      </span>
      <span className="lb-podium-area">{entry.area}</span>
    </button>
  )
}

// A hero on the stage. Hero loading is unchanged: undefined = profile still
// loading, null = failed; both leave the platform empty at the same size.
function StageHero({ entry, place, hero, stageWidth }) {
  if (!entry) return null
  const spot = STAGE_SPOT[place]
  const height = Math.round(
    (stageWidth || STAGE_FALLBACK_WIDTH) * STAGE_RATIO * (spot.heightPct / 100)
  )
  return (
    <button
      type="button"
      className={`lb-stage-hero place-${place}`}
      style={{ left: `${spot.left}%`, top: `${spot.top}%` }}
      onClick={entry.onClick}
      disabled={!entry.onClick}
      aria-label={`${PLACE_LABEL[place]}: ${entry.name}`}
    >
      {hero ? (
        <PodiumHero
          heroName={hero.heroName}
          emoteName={hero.emoteName}
          height={height}
          startDelay={PODIUM_HERO_DELAY_MS[place]}
        />
      ) : (
        <span className="lb-podium-hero" style={{ height }} />
      )}
    </button>
  )
}

// The avatar, on the front of the platform (over the artwork).
function StageAvatar({ entry, place, stageWidth }) {
  if (!entry) return null
  const spot = STAGE_SPOT[place]
  const avatarPx = Math.round(
    (stageWidth || STAGE_FALLBACK_WIDTH) * (spot.avatarPct / 100)
  )
  return (
    <button
      type="button"
      className={`lb-stage-avatar place-${place}`}
      style={{
        left: `${spot.left}%`,
        top: spot.avatarDy
          ? `calc(${spot.avatarTop}% + ${spot.avatarDy}px)`
          : `${spot.avatarTop}%`,
      }}
      onClick={entry.onClick}
      disabled={!entry.onClick}
      aria-label={`${PLACE_LABEL[place]}: ${entry.name}`}
    >
      <AvatarWithBorder
        player={entry.player}
        name={entry.name}
        src={entry.avatarSrc}
        size={avatarPx}
        fallbackColor={colorFor(entry.name)}
        initials={2}
        animated
        className="lb-avatar lb-podium-avatar"
        wrapClassName="lb-podium-avatar-wrap"
      />
    </button>
  )
}

// Name and territory, on the page below the artwork, under their platform.
function StageNameCol({ entry, place }) {
  if (!entry) return null
  return (
    <button
      type="button"
      className={`lb-stage-col place-${place} ${entry.isPlayer ? 'is-player' : ''}`}
      onClick={entry.onClick}
      disabled={!entry.onClick}
    >
      <span className="lb-stage-name">
        <span className="lb-name-text">{entry.name}</span>
        <EntryStreak player={entry.player} />
        {entry.isPlayer && <span className="lb-you-tag">You</span>}
      </span>
      <span className="lb-stage-area">{entry.area}</span>
    </button>
  )
}

function HeroPodium({ first, second, third, heroes }) {
  const stageRef = useRef(null)
  const stageWidth = useElementWidth(stageRef)
  const slots = [
    [second, 2],
    [first, 1],
    [third, 3],
  ]
  const stageW = stageWidth || STAGE_FALLBACK_WIDTH
  return (
    <div className="lb-podium-block" style={{ '--cqw': `${stageW / 100}px` }}>
      <div
        className="lb-podium-stage"
        ref={stageRef}
        style={{ backgroundImage: `url(${podiumArt})` }}
      >
        {slots.map(([entry, place]) => (
          <StageHero
            key={`h${place}`}
            entry={entry}
            place={place}
            hero={entry ? heroes[entry.key] : undefined}
            stageWidth={stageWidth}
          />
        ))}
        {slots.map(([entry, place]) => (
          <StageAvatar
            key={`a${place}`}
            entry={entry}
            place={place}
            stageWidth={stageWidth}
          />
        ))}
      </div>
      <div className="lb-stage-names">
        {slots.map(([entry, place]) => (
          <StageNameCol key={`n${place}`} entry={entry} place={place} />
        ))}
      </div>
    </div>
  )
}

// Rank/avatar-or-badge/name(+You tag)/stat - the one row layout shared by
// the rank-4+ list and the pinned duplicate below, so "the same row
// everyone else gets" (see GamePage.jsx's brief) can't drift between the
// two call sites.
function RowContent({ entry }) {
  // Large ranks ("1,178") shrink to fit the round chip; an unknown rank is a
  // dash, never an invented number.
  const rankText =
    typeof entry.rank === 'number' || entry.rank == null
      ? formatRank(entry.rank)
      : String(entry.rank)
  // Docked row only: still looking my rank up (small pulse), or not on the
  // board at all ("Unranked": plain text, no number).
  let rankCell
  if (entry.rankLoading) {
    rankCell = (
      <span
        className="lb-col-rank is-loading"
        role="status"
        aria-label="Finding your rank"
      />
    )
  } else if (entry.rankText) {
    rankCell = <span className="lb-col-rank is-text">{entry.rankText}</span>
  } else {
    rankCell = (
      <span
        className={rankBadgeClass(
          typeof entry.rank === 'number' ? entry.rank : null,
          rankText
        )}
      >
        {rankText}
      </span>
    )
  }
  return (
    <>
      {rankCell}
      {entry.badge ? (
        <span className="lb-row-badge">{entry.badge}</span>
      ) : (
        <AvatarWithBorder
          player={entry.player}
          name={entry.name}
          src={entry.avatarSrc}
          size={40}
          fallbackColor={colorFor(entry.name)}
          initials={2}
          // Only ~8 borders animate at once (see avatarBorders/animation.js),
          // so rows near the viewport animate and the rest stay still.
          animated
          className="lb-avatar lb-row-avatar"
          wrapClassName="lb-row-avatar-wrap"
        />
      )}
      <span className="lb-col-name">
        <span className={`lb-name-text${entry.badge ? ' club-name' : ''}`}>
          {entry.name}
        </span>
        <MedalMini player={entry.player} />
        <EntryStreak player={entry.player} />
        {entry.isPlayer && <span className="lb-you-tag">You</span>}
      </span>
      <span className="lb-col-area">{entry.area}</span>
    </>
  )
}

// Shown in place of the podium/list while a request is in flight - without
// a distinct loading state, the panel briefly showed its "no one here yet"
// empty message on every first load (the array is empty before the
// request even lands), reading as "there's nothing here" rather than
// "still loading." Shaped like the real podium+rows so the layout doesn't
// jump once data arrives.
export function LeaderboardSkeleton() {
  return (
    <div className="lb lb-skeleton" aria-hidden="true">
      <div className="lb-podium">
        <div className="lb-podium-spot place-2">
          <span className="lb-skeleton-block lb-skeleton-podium" />
        </div>
        <div className="lb-podium-spot place-1">
          <span className="lb-skeleton-block lb-skeleton-podium" />
        </div>
        <div className="lb-podium-spot place-3">
          <span className="lb-skeleton-block lb-skeleton-podium" />
        </div>
      </div>
      <ul className="lb-list">
        {[0, 1, 2].map((i) => (
          <li key={i}>
            <span className="lb-row lb-skeleton-row">
              <span className="lb-skeleton-block lb-skeleton-chip" />
              <span className="lb-skeleton-block lb-skeleton-avatar" />
              <span className="lb-skeleton-block lb-skeleton-name" />
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// Prev / Next + "Page 2 · 21-40". The list above keeps showing the current
// page while the next one loads; a failed load keeps it too and offers Retry.
function Pager({ pager }) {
  const { page, hasPrev, hasNext, loading, error, range, onPrev, onNext } =
    pager
  if (!hasPrev && !hasNext && !error) return null
  return (
    <div className="lb-pager" data-testid="lb-pager">
      {error && (
        <div className="lb-pager-error" role="alert">
          <span>{error.message || "Couldn't load that page."}</span>
          <GameButton size="sm" variant="neutral" onClick={pager.onRetry}>
            Retry
          </GameButton>
        </div>
      )}
      <div className="lb-pager-row">
        <GameButton
          size="sm"
          variant="neutral"
          onClick={onPrev}
          disabled={!hasPrev || loading}
          aria-label="Previous page"
        >
          Prev
        </GameButton>
        <span className="lb-pager-label" aria-live="polite">
          Page {page}
          {range && <span className="lb-pager-range"> · {range}</span>}
        </span>
        <GameButton
          size="sm"
          variant="neutral"
          onClick={onNext}
          disabled={!hasNext}
          loading={loading}
          aria-label="Next page"
        >
          Next
        </GameButton>
      </div>
    </div>
  )
}

export default function LeaderboardPodium({
  entries,
  nameLabel = 'Runner',
  statLabel = 'Territory',
  page = 1,
  pager = null,
  // { [entry.key]: { heroName, emoteName } | null | undefined } - when given,
  // the podium shows each player's hero (performing their emote) on a
  // platform; omitted (clubs) keeps the avatar/badge podium.
  heroes = null,
}) {
  // The podium (top 3) belongs to page 1 only; later pages are plain rows.
  const showPodium = page === 1
  const [first, second, third] = showPodium ? entries : []
  const rest = showPodium ? entries.slice(3) : entries

  return (
    <div className="lb">
      {showPodium &&
        (heroes ? (
          <HeroPodium
            first={first}
            second={second}
            third={third}
            heroes={heroes}
          />
        ) : (
          <div className="lb-podium">
            <PodiumSpot entry={second} place={2} />
            <PodiumSpot entry={first} place={1} />
            <PodiumSpot entry={third} place={3} />
          </div>
        ))}

      {rest.length > 0 && (
        <div className={pager?.loading ? 'lb-page is-loading' : 'lb-page'}>
          <div className="lb-list-head">
            <span className="lb-col-rank">Rank</span>
            <span className="lb-col-name">{nameLabel}</span>
            <span className="lb-col-area">{statLabel}</span>
          </div>
          <ul className="lb-list" aria-busy={pager?.loading || undefined}>
            {rest.map((entry) => (
              <li key={entry.key}>
                <button
                  type="button"
                  className={`lb-row ${entry.isPlayer ? 'is-player' : ''}`}
                  onClick={entry.onClick}
                  disabled={!entry.onClick}
                >
                  <RowContent entry={entry} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {pager && <Pager pager={pager} />}
    </div>
  )
}

// The player's own standing, docked at the bottom of the leaderboard sheet.
// Rendered by the parent as a SIBLING after the scrolling panel (never inside
// it): { rank (number | null = unranked), rankLoading?, rankText?, name, avatarSrc?, badge?, area,
// onClick? }. null = nothing to dock (e.g. no club yet).
export function LeaderboardDock({ me }) {
  if (!me) return null
  return (
    <div className="lb lb-dock lb-pinned-you" data-testid="lb-pinned-you">
      <button
        type="button"
        className="lb-row is-player"
        onClick={me.onClick}
        disabled={!me.onClick}
      >
        <RowContent entry={{ ...me, isPlayer: true }} />
      </button>
    </div>
  )
}
