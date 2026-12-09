/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { AvatarWithBorder } from '../avatarBorders'
import { resolveFileUrl } from '../api/client'
import { GameSheet } from '../game/ui/GameModal'
import GameButton from './ui/GameButton'
import StreakBadge from './StreakBadge'
import { IconCheck, IconClock, IconClose, IconCrown } from './GameIcons'
import { playerNameOf } from '../utils/playerName'
import { rankBadgeClass } from '../utils/rankBadge'
import './RankBadge.css'
import {
  runStatus,
  sortByScore,
  staggerStyle,
  timeAgo,
  topScorerId,
} from './clubWarRoster.utils'
import './ClubWarRedesign.css'

// Shared "game card" pieces for the Club War squad rosters: the live war
// (ClubWarPanel's squad lists) and the past-war breakdown (ClubWarHistory).
// All styling lives in ClubWarRedesign.css.

export function StatusPill({ status }) {
  if (!status) return null
  return <span className={`cwr-pill is-${status.toLowerCase()}`}>{status}</span>
}

export function HeroChip({ name, dim = false }) {
  if (!name) return null
  return <span className={`cwr-hero-text ${dim ? 'is-dim' : ''}`}>{name}</span>
}

// The member's own profile picture (initials when there's none) with their
// avatar border, same as the leaderboard, plus a small status badge on the
// top-right corner.
const STATUS_ICON = { RAN: IconCheck, WAITING: IconClock, MISSED: IconClose }

// Small round status badge (green check / amber clock / red x). Text lives in
// the tap sheet only.
export function StatusBadge({ status }) {
  const Icon = STATUS_ICON[status]
  if (!Icon) return null
  return (
    <span
      className={`cwr-status-badge is-${status.toLowerCase()}`}
      role="img"
      aria-label={status.toLowerCase()}
    >
      <Icon aria-hidden="true" />
    </span>
  )
}

export function MemberAvatar({
  player,
  size = 36,
  status = null,
  crown = null,
}) {
  const name = playerNameOf(player)
  return (
    <span className="cwr-avatar" style={{ '--cwr-size': `${size}px` }}>
      <AvatarWithBorder
        player={player}
        src={resolveFileUrl(player.profilePictureUrl)}
        name={name}
        size={size}
      />
      {crown && (
        <span
          className={`cwr-corner is-top-left cwr-crown ${crown === 'mvp' ? 'is-mvp' : ''}`}
          title={crown === 'mvp' ? 'MVP' : 'Top scorer'}
        >
          <IconCrown aria-hidden="true" />
        </span>
      )}
      {status && (
        <span className="cwr-corner is-top-right">
          <StatusBadge status={status} />
        </span>
      )}
    </span>
  )
}

// One squad as a stack of game cards.
//   squad       roster participants (already in display order)
//   ownScore    viewer's own live score (the roster has none until completed)
//   winner      this squad won the war (its top scorer is the MVP)
//   masked      hide the hero (opponent during PREPARING)
//   userId      the viewer, highlighted as "You"
//   heroLabel   (storeItemId) -> hero name
//   onSelect    (participant) => void, called when a row is tapped
export function ClubWarSquadList({
  squad,
  masked,
  userId,
  status,
  winner = false,
  ownScore = null,
  heroLabel,
  onSelect,
}) {
  const completed = status === 'COMPLETED'
  const preparing = status === 'PREPARING'
  const topId = topScorerId(squad)
  // Roster order isn't a ranking while the war is live; once completed, rows
  // are sorted by score and numbered.
  const rows = completed ? sortByScore(squad) : squad
  return (
    <ul className="cwr-list">
      {rows.map((p, i) => {
        const isMe = p.userId === userId
        const locked = Boolean(p.lockedHeroStoreItemId)
        const pill = runStatus({ ran: Boolean(p.runId), completed, preparing })
        const name = isMe ? 'You' : playerNameOf(p)
        return (
          <li key={p.userId} style={staggerStyle(i)} className="cwr-item">
            <button
              type="button"
              className={`cwr-row ${isMe ? 'is-me' : ''} ${completed && !p.runId ? 'is-no-run' : ''}`}
              aria-label={`${name}${completed ? `, rank ${i + 1}` : ''}${pill ? `, ${pill.toLowerCase()}` : ''}`}
              onClick={() => onSelect?.(p)}
            >
              {completed && (
                <span className={rankBadgeClass(i + 1)}>{i + 1}</span>
              )}
              <MemberAvatar
                player={p}
                status={pill}
                crown={p.userId === topId ? (winner ? 'mvp' : 'top') : null}
              />
              <span className="cwr-info">
                <span className="cwr-name">
                  <span className="cwr-name-text">{name}</span>
                  <StreakBadge count={p.streakCount} size="sm" />
                </span>
                <span className="cwr-sub">
                  {!masked && (
                    <HeroChip
                      name={locked ? heroLabel(p.lockedHeroStoreItemId) : null}
                    />
                  )}
                  {!masked && !locked && <HeroChip name="Not locked" dim />}
                  {masked && <HeroChip name="Hero hidden" dim />}
                  {completed && (
                    <span className="cwr-score">
                      {p.runId ? Math.round(p.contributedScore || 0) : 0}
                    </span>
                  )}
                  {!completed && isMe && ownScore != null && p.runId && (
                    <span className="cwr-score" title="Your war points">
                      {Math.round(ownScore)}
                    </span>
                  )}
                </span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

// Placeholder rows shaped like the cards above.
export function ClubWarRosterSkeleton({ rows = 6 }) {
  return (
    <ul className="cwr-list" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="cwr-item cwr-sk-item">
          <div className="cwr-row cwr-sk-row">
            <span className="g-skeleton cwr-sk-rank" />
            <span className="g-skeleton cwr-sk-avatar" />
            <span className="cwr-info">
              <span className="g-skeleton cwr-sk-name" />
              <span className="g-skeleton cwr-sk-chip" />
            </span>
            <span className="g-skeleton cwr-sk-pill" />
          </div>
        </li>
      ))}
    </ul>
  )
}

// Tap-a-row sheet. While the war is live the backend sends no distance, pace
// or score, so only identity, hero and run status show; once completed the
// score (the one thing the roster does carry) is added.
export function ClubWarStatSheet({
  member,
  masked,
  isMe,
  ownScore = null,
  completed,
  preparing,
  heroLabel,
  now,
  onViewProfile,
  onClose,
}) {
  const p = member
  const ran = Boolean(p?.runId)
  const pill = p ? runStatus({ ran, completed, preparing }) : null
  const locked = Boolean(p?.lockedHeroStoreItemId)
  const ago = ran ? timeAgo(p.runSubmittedAt, now) : null
  return (
    <GameSheet
      open={Boolean(p)}
      onClose={onClose}
      tone="info"
      title={p ? (isMe ? 'You' : playerNameOf(p)) : ''}
      className="cwr-sheet"
    >
      {p && (
        <div className="cwr-sheet-body">
          <MemberAvatar player={p} size={72} />
          {!masked && locked && (
            <HeroChip name={heroLabel(p.lockedHeroStoreItemId)} />
          )}
          {masked && <HeroChip name="Hero hidden" dim />}
          <div className="cwr-sheet-status">
            <StatusPill status={pill} />
            {ran && ago && <span className="cwr-sheet-ago">ran {ago}</span>}
            {!ran && pill === 'WAITING' && (
              <span className="cwr-sheet-ago">no run yet</span>
            )}
          </div>
          {!completed && ran && isMe && ownScore != null && (
            <div className="cwr-sheet-score">
              <strong>{Math.round(ownScore)}</strong> pts so far
            </div>
          )}
          {completed && ran && p.contributedScore != null && (
            <div className="cwr-sheet-score">
              <strong>{Math.round(p.contributedScore)}</strong> pts
            </div>
          )}
          <GameButton
            fullWidth
            onClick={() => {
              onClose()
              onViewProfile?.({
                userId: p.userId,
                fullName: p.fullName,
                nickname: p.nickname,
                profilePictureUrl: p.profilePictureUrl,
              })
            }}
          >
            View Profile
          </GameButton>
        </div>
      )}
    </GameSheet>
  )
}
