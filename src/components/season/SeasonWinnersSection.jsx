/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { AvatarWithBorder } from '../../avatarBorders'
import { resolveFileUrl } from '../../api/client'
import AreaText from '../AreaText'
import ClubBadge from '../ClubBadge'
import ClubTrophyIcon from '../ClubTrophyIcon'
import { IconFlag } from '../GameIcons'
import { formatCoins } from '../../utils/format'
import { playerNameOf } from '../../utils/playerName'
import { topThree } from '../../utils/seasonResult'
import './season.css'

// "Season N winners": podium of the top 3 players (1st in the centre, larger)
// and a row of the top 3 clubs. Fewer than 3 entries show only those. The
// parent hides the whole section when there is no history or the winners
// failed to load (see hooks/useSeasonWinners.js), so this just renders.
//   winners  GET /v1/season/{n}/winners payload
//   onOpenPlayer(entry)   tap a player -> existing player profile
//   onSeeAll()            "See full ranking"

// Initial-letter avatar colours (same palette the leaderboard rows use).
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

const PLACE = { 1: '1st', 2: '2nd', 3: '3rd' }
const AVATAR = { 1: 72, 2: 56, 3: 56 }
// Visual order 2 · 1 · 3.
const ORDER = [2, 1, 3]

function PlayerSpot({ entry, onOpen }) {
  const place = Math.min(3, Math.max(1, Number(entry.rank)))
  const name = playerNameOf(entry) || entry.nickname || 'Runner'
  return (
    <button
      type="button"
      className={`sw-spot sw-place-${place}`}
      data-testid={`sw-player-${entry.rank}`}
      onClick={() => onOpen?.(entry)}
    >
      <AvatarWithBorder
        player={entry}
        name={name}
        src={resolveFileUrl(entry.profilePictureUrl)}
        size={AVATAR[place]}
        initials={2}
        fallbackColor={colorFor(name)}
        animated={false}
        className="sw-avatar"
      />
      <span className="sw-place">{PLACE[place]}</span>
      <span className="sw-name">{name}</span>
      {entry.runnerLabel && (
        <span className="sw-label" data-testid="sw-runner-label">
          {entry.runnerLabel}
        </span>
      )}
      <span className="sw-stat">
        <IconFlag />
        <AreaText value={entry.areaSqMeters} />
      </span>
    </button>
  )
}

// The same card with nothing to list: no season has ended yet (or the winners
// could not be read right now). Always says something instead of vanishing.
export function SeasonWinnersEmpty({ failed = false }) {
  return (
    <section
      className="game-card game-card-dark sw-section"
      data-testid="season-winners-empty"
      aria-label="Last season's winners"
    >
      <h3 className="sw-title">Last season&apos;s winners</h3>
      <p className="sw-empty">
        {failed
          ? "Couldn't load the winners right now. Check back in a moment."
          : 'No season has ended yet. The top players and clubs will show up here when the first season is over.'}
      </p>
    </section>
  )
}

export default function SeasonWinnersSection({
  seasonNumber,
  winners,
  onOpenPlayer,
  onSeeAll,
}) {
  const players = topThree(winners?.topPlayers)
  const clubs = topThree(winners?.topClubs)
  if (players.length === 0 && clubs.length === 0) {
    return <SeasonWinnersEmpty />
  }
  const byRank = new Map(players.map((p) => [Number(p.rank), p]))

  return (
    <section
      className="game-card game-card-dark sw-section"
      data-testid="season-winners"
      aria-label={`Season ${seasonNumber} winners`}
    >
      <h3 className="sw-title">Season {seasonNumber} winners</h3>

      {players.length > 0 && (
        <div className="sw-podium">
          {ORDER.filter((r) => byRank.has(r)).map((r) => (
            <PlayerSpot key={r} entry={byRank.get(r)} onOpen={onOpenPlayer} />
          ))}
        </div>
      )}

      {clubs.length > 0 && (
        <ul className="sw-clubs" aria-label="Top clubs">
          {clubs.map((c) => (
            <li
              key={c.clubId ?? c.rank}
              className={`sw-club sw-place-${Math.min(3, Number(c.rank))}`}
              data-testid={`sw-club-${c.rank}`}
            >
              <span className="sw-club-rank">{PLACE[c.rank] ?? c.rank}</span>
              <ClubBadge
                name={c.clubName}
                clubId={c.clubId}
                emblemUrl={c.emblemUrl}
                size={36}
              />
              <span className="sw-club-name">{c.clubName}</span>
              <span className="sw-stat">
                <ClubTrophyIcon size={20} />
                {formatCoins(c.trophies ?? 0)}
              </span>
              {c.memberCount != null && (
                <span className="sw-club-members">{c.memberCount} members</span>
              )}
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        className="sw-see-all"
        data-testid="sw-see-all"
        onClick={onSeeAll}
      >
        See full ranking
      </button>
    </section>
  )
}
