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
import { getStageAnchors, STAGE_ASPECT, stageAt } from '../utils/stageAnchors'
import './LeaderboardPodium.css'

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

// Hero stage (Top Players): each place gets the stage art of its own hero
// (utils/stageAnchors.js, which owns the feet/height anchors). Stage width is
// a fraction of the podium width: 1st 100%, 2nd and 3rd 78%, the two lower
// stages sit below it, pushed outward so their platforms clear each other
// (the outer 12% of their art crops at the podium edge), with the 1st in front. The stages carry their own rock
// platform, so there are no podium blocks - the name/avatar plate sits over
// the bottom clouds of each stage (the bottom PLATE_BAND of it).
// Units below are fractions of the podium width W.
const STAGE_SPOT = {
  1: { w: 1, left: 0, top: 0 },
  2: { w: 0.78, left: -0.12, top: 0.56 },
  3: { w: 0.78, left: 0.34, top: 0.56 },
}
const PLATE_BAND = 0.06 // bottom share of the stage the plate overlaps
// Podium height / width: the lowest stage's bottom edge.
const PODIUM_HEIGHT = STAGE_SPOT[2].top + STAGE_SPOT[2].w / STAGE_ASPECT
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
        <span className="lb-name-text">{entry.name}</span>
        <EntryStreak player={entry.player} />
        {entry.isPlayer && <span className="lb-you-tag">You</span>}
      </span>
      <span className="lb-podium-area">{entry.area}</span>
    </button>
  )
}

// Where one place's stage, hero feet and plate land, in px of the podium -
// the same anchors/sizes as every other stage (utils/stageAnchors.js).
function placeSpot(place, hero, stageWidth) {
  const W = stageWidth || STAGE_FALLBACK_WIDTH
  const spot = STAGE_SPOT[place]
  const anchors = getStageAnchors(hero?.heroName)
  const st = stageAt(anchors, spot.w * W, spot.left * W, spot.top * W)
  return { anchors, ...st }
}

// A hero on the stage. Hero loading is unchanged: undefined = profile still
// loading, null = failed; both leave the platform empty at the same size.
function StageHero({ entry, place, hero, spot }) {
  if (!entry) return null
  const height = Math.round(spot.heroH)
  return (
    <>
      <span
        className="lb-stage-shadow"
        aria-hidden="true"
        style={{
          left: spot.feet.x,
          top: spot.feet.y,
          width: spot.shadowW,
          height: spot.shadowW * 0.28,
          '--stage-shadow': spot.anchors.color,
        }}
      />
      <button
        type="button"
        className={`lb-stage-hero place-${place}`}
        style={{ left: spot.feet.x, top: spot.feet.y }}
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
    </>
  )
}

// Avatar + name/territory plate over the bottom clouds of a place's stage.
// Centred on the platform's x, vertically in the bottom PLATE_BAND.
function StageInfo({ entry, place, spot }) {
  if (!entry) return null
  const avatarPx = Math.round(spot.height * PLATE_BAND)
  return (
    <button
      type="button"
      className={`lb-stage-info place-${place} ${entry.isPlayer ? 'is-player' : ''}`}
      style={{
        left: spot.feet.x,
        top: spot.top + spot.height * (1 - PLATE_BAND / 2),
        maxWidth: spot.width * 0.8,
      }}
      onClick={entry.onClick}
      disabled={!entry.onClick}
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
      <span className="lb-stage-text">
        <span className="lb-stage-name">
          <span className="lb-name-text">{entry.name}</span>
          <EntryStreak player={entry.player} />
          {entry.isPlayer && <span className="lb-you-tag">You</span>}
        </span>
        <span className="lb-stage-area">{entry.area}</span>
      </span>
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
  const spots = slots.map(([entry, place]) =>
    placeSpot(place, entry ? heroes[entry.key] : undefined, stageWidth)
  )
  // Back to front: the two lower stages, then the 1st's in front of them,
  // then heroes, then plates.
  const stageOrder = [0, 2, 1]
  return (
    <div
      className="lb-podium-stage"
      ref={stageRef}
      style={{ aspectRatio: `1 / ${PODIUM_HEIGHT}` }}
    >
      {stageOrder.map((i) => {
        const [entry, place] = slots[i]
        const sp = spots[i]
        if (!entry) return null
        return (
          <img
            key={`s${place}`}
            className="lb-stage-art"
            src={sp.anchors.src}
            alt=""
            aria-hidden="true"
            decoding="async"
            style={{
              left: sp.left,
              top: sp.top,
              width: sp.width,
              height: sp.height,
            }}
          />
        )
      })}
      {slots.map(([entry, place], i) => (
        <StageHero
          key={`h${place}`}
          entry={entry}
          place={place}
          hero={entry ? heroes[entry.key] : undefined}
          spot={spots[i]}
        />
      ))}
      {slots.map(([entry, place], i) => (
        <StageInfo
          key={`i${place}`}
          entry={entry}
          place={place}
          spot={spots[i]}
        />
      ))}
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
          // Only ~8 borders animate at once (see avatarBorders/animation.js),
          // so rows near the viewport animate and the rest stay still.
          animated
          className="lb-avatar lb-row-avatar"
          wrapClassName="lb-row-avatar-wrap"
        />
      )}
      <span className="lb-col-name">
        <span className="lb-name-text">{entry.name}</span>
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
