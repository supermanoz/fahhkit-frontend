/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import StreakBadge from './StreakBadge'
import { cloneElement, isValidElement } from 'react'
import { AvatarWithBorder } from '../avatarBorders'
import MedalMini from '../medals/MedalMini'
import PodiumHero from './PodiumHero'
import GameButton from './ui/GameButton'
import { formatRank } from '../utils/leaderboardPaging'
import './LeaderboardPodium.css'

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
// Hero podium (Top Players): the hero is the star, the avatar drops below the
// platform at list-ish size.
const PODIUM_AVATAR_WITH_HERO = { 1: 52, 2: 44, 3: 44 }
const PODIUM_HERO_HEIGHT = { 1: 124, 2: 104, 3: 104 }
// The 1st hero starts first, the others a beat later and a beat apart, so
// they decode one after another and never dance in lockstep.
const PODIUM_HERO_DELAY_MS = { 1: 0, 2: 450, 3: 900 }

// Solid gold cartoon crown (ink outline, gloss, jewels) for the #1 hero.
function PodiumCrown() {
  return (
    <svg
      className="lb-podium-crown"
      viewBox="0 0 48 36"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M5 31 L3 10 L15 19 L24 4 L33 19 L45 10 L43 31 Z"
        fill="#ffc933"
        stroke="#2b2a24"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path d="M8 24 H40" stroke="#d9820f" strokeWidth="4" />
      <path
        d="M10 15 L16 21 M24 9 L21 16"
        stroke="#fff6cf"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle
        cx="24"
        cy="26"
        r="3"
        fill="#ff5a8a"
        stroke="#2b2a24"
        strokeWidth="1.6"
      />
      <circle
        cx="24"
        cy="4"
        r="2.6"
        fill="#fff6cf"
        stroke="#2b2a24"
        strokeWidth="1.6"
      />
    </svg>
  )
}

function PodiumSpot({ entry, place, heroes }) {
  if (!entry) return <div className={`lb-podium-spot place-${place}`} />
  const withHero = heroes && !entry.badge
  const size = withHero ? PODIUM_AVATAR_WITH_HERO[place] : PODIUM_AVATAR[place]
  // undefined = profile still loading, null = failed: the slot keeps its size
  // (no layout jump) and the platform stands empty.
  const hero = withHero ? heroes[entry.key] : undefined
  return (
    <button
      type="button"
      className={`lb-podium-spot place-${place} ${withHero ? 'has-hero' : ''} ${entry.isPlayer ? 'is-player' : ''}`}
      onClick={entry.onClick}
      disabled={!entry.onClick}
    >
      {withHero && (
        <>
          {place === 1 && <PodiumCrown />}
          {hero ? (
            <PodiumHero
              heroName={hero.heroName}
              emoteName={hero.emoteName}
              height={PODIUM_HERO_HEIGHT[place]}
              startDelay={PODIUM_HERO_DELAY_MS[place]}
            />
          ) : (
            <span
              className="lb-podium-hero"
              style={{ height: PODIUM_HERO_HEIGHT[place] }}
            />
          )}
          <span className="lb-podium-plat">
            <span className="lb-podium-place">{PLACE_LABEL[place]}</span>
          </span>
        </>
      )}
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
      {!withHero && (
        <span className="lb-podium-place">{PLACE_LABEL[place]}</span>
      )}
      <span className="lb-podium-name">
        {entry.name}
        <StreakBadge count={entry.player?.streakCount} size="sm" />
        {entry.isPlayer && <span className="lb-you-tag">You</span>}
      </span>
      <span className="lb-podium-area">{entry.area}</span>
    </button>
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
  const rankSize =
    rankText.length > 5 ? ' is-xlong' : rankText.length > 3 ? ' is-long' : ''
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
    rankCell = <span className={`lb-col-rank${rankSize}`}>{rankText}</span>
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
          // Dense list: still frame, except the top 3 and my own row.
          animated={Boolean(entry.isPlayer) || (entry.rank ?? 99) <= 3}
          className="lb-avatar lb-row-avatar"
          wrapClassName="lb-row-avatar-wrap"
        />
      )}
      <span className="lb-col-name">
        {entry.name}
        <MedalMini player={entry.player} />
        <StreakBadge count={entry.player?.streakCount} size="sm" />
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
      {showPodium && (
        <p className="lb-refresh-note">Rankings update every 5 minutes.</p>
      )}
      {showPodium && (
        <div className="lb-podium">
          <PodiumSpot entry={second} place={2} heroes={heroes} />
          <PodiumSpot entry={first} place={1} heroes={heroes} />
          <PodiumSpot entry={third} place={3} heroes={heroes} />
        </div>
      )}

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
