/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useMemo, useState } from 'react'
import { resolveFileUrl } from '../../api/client'
import {
  findSeasonClubLeaderboard,
  findSeasonIndividualLeaderboard,
} from '../../api/season'
import { useLeaderboardPages } from '../../hooks/useLeaderboardPages'
import { rangeLabel } from '../../utils/leaderboardPaging'
import { formatCoins } from '../../utils/format'
import { playerNameOf } from '../../utils/playerName'
import AreaText from '../AreaText'
import ClubBadge from '../ClubBadge'
import ClubTrophyIcon from '../ClubTrophyIcon'
import { IconChevronLeft, IconFlag } from '../GameIcons'
import LeaderboardPodium, { LeaderboardSkeleton } from '../LeaderboardPodium'
import GameButton from '../ui/GameButton'
import './season.css'

// "See full ranking": one ended season's Players / Clubs tabs on the paged
// season endpoints, rendered with the live leaderboard's own rows
// (LeaderboardPodium), plus a "Past seasons" picker from the history.
// `history` only ever holds ENDED seasons (state/seasonWinnersStore.js).
export default function SeasonRankingScreen({
  history,
  initialSeason,
  onOpenPlayer,
  onClose,
}) {
  const [season, setSeason] = useState(initialSeason)
  const [tab, setTab] = useState('players')
  const [pickerOpen, setPickerOpen] = useState(false)

  const source = useMemo(
    () =>
      tab === 'players'
        ? {
            key: `season:${season}:players`,
            kind: 'server',
            fetchPage: (page, size) =>
              findSeasonIndividualLeaderboard(season, page, size),
          }
        : {
            key: `season:${season}:clubs`,
            kind: 'server',
            fetchPage: (page, size) =>
              findSeasonClubLeaderboard(season, page, size),
          },
    [season, tab]
  )
  const lb = useLeaderboardPages(source, { active: true })
  const pager = {
    page: lb.page,
    hasPrev: lb.hasPrev,
    hasNext: lb.hasNext,
    loading: lb.loading,
    error: lb.error,
    range: rangeLabel(lb.rows, lb.page),
    onPrev: lb.prev,
    onNext: lb.next,
    onRetry: lb.retry,
  }

  // For one render after a tab switch the hook still holds the other tab's
  // rows: only map rows of the right kind.
  const rightKind = lb.rows.filter((e) =>
    tab === 'players' ? e.userId != null : e.clubId != null
  )
  const entries = rightKind.map((e) =>
    tab === 'players'
      ? {
          key: e.userId,
          rank: e.rank,
          player: e,
          name: playerNameOf(e) || e.nickname || 'Runner',
          area: (
            <span className="lb-trophy-stat">
              <IconFlag />
              <AreaText value={e.areaSqMeters} />
            </span>
          ),
          avatarSrc: resolveFileUrl(e.profilePictureUrl),
          onClick: () => onOpenPlayer?.(e),
        }
      : {
          key: e.clubId,
          rank: e.rank,
          name: e.clubName,
          badge: (
            <ClubBadge
              name={e.clubName}
              clubId={e.clubId}
              emblemUrl={e.emblemUrl}
              size={40}
            />
          ),
          area: (
            <span className="lb-trophy-stat">
              <ClubTrophyIcon size={26} />
              {formatCoins(e.trophies ?? 0)}
            </span>
          ),
        }
  )

  return (
    <div
      className="sw-screen"
      role="dialog"
      aria-label={`Season ${season} ranking`}
      data-testid="season-ranking"
    >
      <header className="sw-screen-head">
        <button
          type="button"
          className="sw-back"
          aria-label="Back"
          onClick={onClose}
        >
          <IconChevronLeft />
        </button>
        <h2 className="sw-screen-title">Season {season}</h2>
        {history.length > 1 && (
          <button
            type="button"
            className="sw-past-btn"
            aria-expanded={pickerOpen}
            data-testid="sw-past-seasons"
            onClick={() => setPickerOpen((o) => !o)}
          >
            Past seasons
          </button>
        )}
      </header>

      {pickerOpen && (
        <ul className="sw-picker" aria-label="Past seasons">
          {history.map((s) => (
            <li key={s.seasonNumber}>
              <button
                type="button"
                className={`sw-picker-item${Number(s.seasonNumber) === Number(season) ? ' is-on' : ''}`}
                onClick={() => {
                  setSeason(Number(s.seasonNumber))
                  setPickerOpen(false)
                }}
              >
                Season {s.seasonNumber}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="sw-tabs" role="tablist" aria-label="Ranking">
        {[
          ['players', 'Players'],
          ['clubs', 'Clubs'],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`sw-tab${tab === id ? ' is-on' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="sw-screen-body">
        {lb.error && lb.rows.length === 0 ? (
          <div className="game-menu-empty">
            <p>{lb.error.message}</p>
            <GameButton size="sm" variant="neutral" onClick={lb.retry}>
              Retry
            </GameButton>
          </div>
        ) : lb.initialLoading ? (
          <LeaderboardSkeleton />
        ) : entries.length === 0 ? (
          <p className="game-menu-empty">No ranking for this season.</p>
        ) : (
          <LeaderboardPodium
            nameLabel={tab === 'players' ? 'Runner' : 'Club'}
            statLabel={tab === 'players' ? 'Territory' : 'Trophies'}
            page={lb.page}
            pager={pager}
            entries={entries}
          />
        )}
      </div>
    </div>
  )
}
