/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useRaidRank } from '../../hooks/useRaidRank'
import { formatShareOfBoss } from '../../utils/raidState'
import './raid.css'

// Under the damage line of the fight's result card: where this run put the
// player among everyone who fought, and what share of the boss it was. The
// damage itself comes from the run's own score (the card); this block only
// adds the rank, which the leaderboard takes a moment to know.
export default function RaidResultBlock({ eventId, damage = null }) {
  const { status, me } = useRaidRank(eventId, { expectedDamage: damage })
  const share = formatShareOfBoss(me?.shareOfTarget)
  return (
    <div className="raid-result" data-testid="raid-result" data-status={status}>
      {status === 'loading' && (
        <p className="raid-result-note">Working out your rank…</p>
      )}
      {status === 'unavailable' && (
        <p className="raid-result-note">
          Your rank will show on the raid screen soon.
        </p>
      )}
      {status === 'ready' && (
        <>
          <p className="raid-result-rank">
            Rank <strong>#{me.rank}</strong>
            {me.totalParticipants ? ` of ${me.totalParticipants}` : ''}
          </p>
          {share && (
            <p className="raid-result-note">That&apos;s {share} of the boss</p>
          )}
        </>
      )}
    </div>
  )
}
