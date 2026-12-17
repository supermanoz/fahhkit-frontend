/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useState } from 'react'
import { GameActions, GameModal } from '../../game/ui/GameModal'
import GameButton from '../ui/GameButton'
import RaidRewardIcon from './RaidRewardIcon'
import { chooseRaidReward } from '../../api/raid'
import { useRaidRewards } from '../../hooks/useRaidRewards'
import { useRaidClock } from '../../hooks/useRaid'
import {
  autoGrantedOptions,
  buildPickerGroups,
  chooseErrorInfo,
  claimWindow,
  togglePick,
  validPicks,
} from '../../utils/raidRewards'
import { formatTimeLeft } from '../../utils/raidState'
import './raid.css'

// Choose your boss-raid reward. One card per group: pick 1..maxPicks of its
// options, then Claim. Options I have not earned are shown locked with the
// damage they need. After the group's deadline the server has already given
// its default reward. `onClaimed` lets the page refresh coins / XP / heroes and
// the raid.
export default function RaidRewardPicker({ raid, onClose, onClaimed }) {
  const data = useRaidRewards(raid.eventId)
  const now = useRaidClock(true)
  const groups =
    data.status === 'ready'
      ? buildPickerGroups(data.choices, data.all, raid.myDamage)
      : []
  return (
    <GameModal
      open
      onClose={onClose}
      tone="info"
      title="Choose your reward"
      className="raid-picker-dialog"
    >
      <div className="raid-picker" data-testid="raid-picker">
        {data.status === 'loading' && (
          <p className="raid-result-note">Loading your rewards…</p>
        )}
        {data.status === 'error' && (
          <>
            <p className="raid-result-note" data-testid="raid-picker-error">
              Couldn&apos;t load your rewards.
            </p>
            <GameButton variant="neutral" onClick={data.reload}>
              Try again
            </GameButton>
          </>
        )}
        {data.status === 'ready' && groups.length === 0 && (
          <p className="raid-result-note" data-testid="raid-picker-empty">
            Nothing to choose right now.
          </p>
        )}
        {groups.map((g) => (
          <RewardGroup
            key={g.groupId}
            group={g}
            eventId={raid.eventId}
            now={now}
            onClaimed={onClaimed}
          />
        ))}
      </div>
      <GameActions>
        <GameButton
          variant="neutral"
          fullWidth
          data-testid="raid-picker-close"
          onClick={onClose}
        >
          Close
        </GameButton>
      </GameActions>
    </GameModal>
  )
}

function RewardGroup({ group, eventId, now, onClaimed }) {
  const [picked, setPicked] = useState([])
  // 'idle' | 'claiming' | 'claimed' | 'resolved' | 'closed' | 'missing'
  const [phase, setPhase] = useState('idle')
  const [error, setError] = useState(null)
  const win = claimWindow(group, now)
  const closed =
    phase === 'closed' || (phase === 'idle' && win.state === 'closed')
  const done = phase === 'claimed' || phase === 'resolved'
  const open = !closed && !done && phase !== 'missing'

  async function claim() {
    if (phase === 'claiming' || !validPicks(group, picked)) return
    setPhase('claiming')
    setError(null)
    try {
      await chooseRaidReward(eventId, {
        groupId: group.groupId,
        rewardIds: picked,
      })
      setPhase('claimed')
      onClaimed?.(group)
    } catch (err) {
      const info = chooseErrorInfo(err)
      setError(info)
      if (info.kind === 'resolved') {
        setPhase('resolved')
        onClaimed?.(group)
      } else if (info.kind === 'closed') setPhase('closed')
      else if (info.kind === 'missing') setPhase('missing')
      else setPhase('idle')
    }
  }

  return (
    <section className="raid-group" data-testid="raid-group" data-phase={phase}>
      <header className="raid-group-head">
        <h2 className="raid-group-label">{group.label}</h2>
        <span className="raid-group-meta">
          Pick {group.maxPicks === 1 ? '1' : `up to ${group.maxPicks}`}
          {open && win.msLeft != null && (
            <span data-testid="raid-group-timer">
              {' '}
              · {formatTimeLeft(win.msLeft)} left
            </span>
          )}
        </span>
      </header>

      <ul className="raid-options">
        {group.options.map((o) => {
          const on = picked.includes(o.id)
          return (
            <li key={o.id}>
              <button
                type="button"
                className={`raid-option${on ? ' is-picked' : ''}${o.locked ? ' is-locked' : ''}`}
                data-testid="raid-option"
                aria-pressed={on}
                disabled={o.locked || !open || phase === 'claiming'}
                onClick={() => setPicked((p) => togglePick(group, p, o.id))}
              >
                <RaidRewardIcon kind={o.icon} />
                <span className="raid-option-name">{o.name}</span>
                {o.locked && (
                  <span
                    className="raid-option-lock"
                    data-testid="raid-option-lock"
                  >
                    {o.neededText || 'Locked'}
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>

      {closed && (
        <p className="raid-group-note" data-testid="raid-group-auto">
          Time is up. The default reward was granted automatically
          {autoGrantedOptions(group).length > 0 &&
            `: ${autoGrantedOptions(group)
              .map((o) => o.name)
              .join(', ')}`}
          .
        </p>
      )}
      {done && (
        <p className="raid-group-note is-ok" data-testid="raid-group-done">
          {phase === 'claimed'
            ? 'Reward claimed!'
            : 'You already claimed this reward.'}
        </p>
      )}
      {phase === 'missing' && (
        <p className="raid-group-note" data-testid="raid-group-error">
          {error?.text}
        </p>
      )}
      {error && phase === 'idle' && (
        <p className="raid-group-note is-error" data-testid="raid-group-error">
          {error.text}
        </p>
      )}
      {open && (
        <GameActions>
          <GameButton
            variant="gold"
            fullWidth
            loading={phase === 'claiming'}
            disabled={!validPicks(group, picked)}
            data-testid="raid-claim"
            onClick={claim}
          >
            {error?.retry ? 'Try again' : 'Claim'}
          </GameButton>
        </GameActions>
      )}
    </section>
  )
}
