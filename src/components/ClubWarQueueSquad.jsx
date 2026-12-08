/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useState } from 'react'
import { AvatarWithBorder } from '../avatarBorders'
import { resolveFileUrl } from '../api/client'
import { getClubWarQueuePlayers } from '../api/clubWar'
import { IconCheck } from './GameIcons'
import { playerNameOf } from '../utils/playerName'
import { timeAgo } from './clubWarRoster.utils'
import './GameCards.css'
import './ClubWarRedesign.css'

// "Your squad" under the Searching-for-opponent card: the players locked in
// when the leader queued, visible to every club member. Re-fetches whenever
// refreshKey changes (the panel's poll); once the war matches or the queue is
// cancelled the panel stops rendering this.
export default function ClubWarQueueSquad({
  userId,
  leaderId,
  joinedAt,
  squadSize,
  refreshKey = 0,
  now = Date.now(),
}) {
  const [players, setPlayers] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    getClubWarQueuePlayers()
      .then((list) => {
        if (!alive) return
        setPlayers(Array.isArray(list) ? list : [])
        setError(null)
      })
      .catch(() => alive && setError('Could not load your squad.'))
    return () => {
      alive = false
    }
  }, [refreshKey])

  const total = squadSize ?? players?.length ?? 0
  const inSquad = players?.some((p) => p.userId === userId)
  const ago = timeAgo(joinedAt, now)

  return (
    <section className="game-card cwq-squad" aria-label="Your squad">
      <div className="cwq-head">
        <h3 className="cwq-title">Your squad</h3>
        {players && (
          <span className="cwq-count">
            {players.length} / {total}
          </span>
        )}
      </div>
      {ago && <p className="cwq-ago">queued {ago}</p>}
      {players && players.length > 0 && !inSquad && (
        <p className="cwq-notice" role="status">
          You&apos;re not in this war squad
        </p>
      )}
      {!players && !error && (
        <ul
          className="cwq-grid"
          aria-hidden="true"
          data-testid="squad-skeleton"
        >
          {Array.from({ length: 4 }, (_, i) => (
            <li key={i} className="cwq-card">
              <span className="g-skeleton cwr-sk-avatar" />
              <span className="g-skeleton cwr-sk-name" />
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p className="game-controls-hint game-controls-hint-error cwq-error">
          {error}
        </p>
      )}
      {players && players.length > 0 && (
        <ul className="cwq-grid">
          {players.map((p) => {
            const isMe = p.userId === userId
            const name = isMe ? 'You' : playerNameOf(p)
            return (
              <li key={p.userId} className={`cwq-card ${isMe ? 'is-me' : ''}`}>
                <span className="cwq-wrap">
                  <AvatarWithBorder
                    player={p}
                    src={resolveFileUrl(p.profilePictureUrl)}
                    name={playerNameOf(p)}
                    size={36}
                  />
                  <span className="cwq-check" role="img" aria-label="ready">
                    <IconCheck aria-hidden="true" />
                  </span>
                </span>
                <span className="cwq-info">
                  <span className="cwq-name">{name}</span>
                  <span className="cwq-sub">
                    {p.userId === leaderId ? 'Leader' : 'Ready'}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {players && players.length === 0 && (
        <p className="cwq-note">No squad to show yet.</p>
      )}
      <p className="cwq-note">
        Locked when the leader queued. You pick your hero once a match is found.
      </p>
    </section>
  )
}
