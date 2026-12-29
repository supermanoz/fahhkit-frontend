/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  IconCheck,
  IconClock,
  IconRunning,
  IconSwords,
  IconTrophy,
} from './GameIcons'
import ClubTrophyIcon from './ClubTrophyIcon'
import ClubBadge from './ClubBadge'
import {
  ClubWarRosterSkeleton,
  ClubWarSquadList,
  ClubWarStatSheet,
} from './ClubWarRoster'
import ClubWarHistory from './ClubWarHistory'
import ClubWarHeroPicker from './ClubWarHeroPicker'
import ClubWarQueueSquad from './ClubWarQueueSquad'
import { ClubError } from './ClubStates'
import { ApiError } from '../api/client'
import { getRunScore } from '../api/runs'
import {
  CLUB_WAR_BATTLE_HOURS,
  CLUB_WAR_ENTRY_FEE,
  CLUB_WAR_PREP_HOURS,
  CLUB_WAR_REWARDS,
  CLUB_WAR_SQUAD_SIZES,
  cancelClubWarQueue,
  getActiveClubWar,
  getClubWar,
  getClubWarHistoryDetail,
  getClubWarQueueStatus,
  getClubWarRoster,
  lockInClubWarHero,
  queueClubWar,
} from '../api/clubWar'
import { isPlaceholderHero, resolveHeroAssetOrDefault } from '../utils/hero'
import './GameCards.css'
import './ClubPanel.css'
import { playerNameOf } from '../utils/playerName'
import { formatNumber } from '../utils/format'
import { visibleInterval } from '../utils/visibleInterval'
import GameButton from './ui/GameButton'
import { GameActions, GameModal } from '../game/ui/GameModal'

// While queued or at war, re-check this often - matching and the phase
// changes happen server-side on a schedule, with no push event for them.
const POLL_MS = 20000
const FAST_POLL_MS = 5000
// Loading-skeleton row count per roster column - squads run 10-50 real
// members, but 6 placeholder rows reads as "a roster" without needing to
// guess the real squad size before any data has loaded.
const SKELETON_ROSTER_ROWS = [0, 1, 2, 3, 4, 5]
const NEAR_FLIP_WINDOW_MS = 60 * 1000

// The backend only exposes the *current* war, so the last war seen is
// remembered here (per club) to show its result once it's over.
function lastWarKey(clubId) {
  return `fahhkit_club_war_last_${clubId}`
}

function loadLastWarId(clubId) {
  try {
    return localStorage.getItem(lastWarKey(clubId))
  } catch {
    return null
  }
}

function saveLastWarId(clubId, warId) {
  try {
    if (warId) localStorage.setItem(lastWarKey(clubId), warId)
    else localStorage.removeItem(lastWarKey(clubId))
  } catch {
    // Storage blocked - the result card just won't show after the war.
  }
}

function errorText(err, fallback) {
  return err instanceof ApiError ? err.message : fallback
}

// Mirrors ClubWarErrorCode.ALREADY_HAS_ACTIVE_WAR_PROCESS server-side. Hit
// when the client's view of the club's war state is stale (e.g. a
// co-leader queued moments earlier) - rather than surface the raw error
// on the now-wrong squad-picker screen, refresh() so the already-built
// queued/war screen takes over instead.
const ALREADY_AT_WAR_MESSAGE =
  'Your club already has a queued, in-preparation, or in-battle war!'

function formatCountdown(until, now) {
  const ms = new Date(until).getTime() - now
  if (Number.isNaN(ms)) return ''
  if (ms <= 0) return 'any moment now'
  const totalMins = Math.ceil(ms / 60000)
  const hours = Math.floor(totalMins / 60)
  const mins = totalMins % 60
  return hours > 0 ? `${hours}h ${mins}m` : `${mins}m`
}

function formatScore(score) {
  return score == null ? '—' : formatNumber(score)
}

// Club Wars tab inside the Club tab. Covers the whole backend flow (see
// api/clubWar.js): the leader picks a squad and queues (fee from the
// treasury) or cancels; squad members lock in a hero while PREPARING and run
// once during BATTLE; everyone sees both squads' progress, and the result
// once the war is resolved.
// What this war did to a club's trophies, signed. null/undefined (not loaded,
// or an old war without it) draws a dash - never the pre-war total.
function TrophyChange({ value }) {
  if (value == null) return <span className="club-war-trophy-change">–</span>
  const [tone, sign] =
    value > 0
      ? ['is-gain', '+']
      : value < 0
        ? ['is-loss', '−']
        : ['is-even', '']
  return (
    <span className={`club-war-trophy-change ${tone}`}>
      {sign}
      {formatNumber(Math.abs(value))}
    </span>
  )
}

export default function ClubWarPanel({
  club,
  roster,
  userId,
  myRole,
  treasuryBalance,
  ownedItems = [],
  storeCatalog = [],
  level,
  onEquipHero,
  onStartWarRun,
  racing,
  onTreasuryChanged,
  onViewProfile,
}) {
  const isLeader = myRole === 'LEADER'
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [queueEntry, setQueueEntry] = useState(null)
  const [war, setWar] = useState(null)
  const [warRoster, setWarRoster] = useState([])
  const [busy, setBusy] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [now, setNow] = useState(() => Date.now())
  // Confirm popup before the one-shot war run starts. The ref blocks a
  // double tap from starting twice before the popup has finished closing.
  const [confirmStart, setConfirmStart] = useState(false)
  const startingRef = useRef(false)
  // Bumped on every refresh so the queued-squad list re-fetches with the poll.
  const [refreshTick, setRefreshTick] = useState(0)
  // Set when the server rejects a queue attempt as a duplicate (see
  // ALREADY_AT_WAR_MESSAGE below) but a refresh still can't find that war
  // or queue entry to show instead - a stuck/orphaned state the leader
  // can't act past, so it gets its own screen rather than silently
  // dumping them back on the (still-queueable-looking) squad picker.
  const [warConflict, setWarConflict] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  // My own war score while the battle is live. The roster carries no scores
  // until the war completes, but the run's own score endpoint does answer for
  // the runner, so my row can show it right away.
  const [myLiveScore, setMyLiveScore] = useState(null)
  const myLiveScoreRef = useRef(null)
  // Roster row whose stat sheet is open: { member, masked }.
  const [sheet, setSheet] = useState(null)

  // Squad picker (leader, before queueing).
  const eligibleSizes = CLUB_WAR_SQUAD_SIZES.filter((n) => n <= roster.length)
  const [squadSize, setSquadSize] = useState(null)
  const [selected, setSelected] = useState([])
  const size = squadSize ?? eligibleSizes[0] ?? null

  const refresh = useCallback(async () => {
    setLoadError(null)
    try {
      const [activeWar, queued] = await Promise.all([
        getActiveClubWar(),
        getClubWarQueueStatus(),
      ])
      let shownWar = activeWar
      if (activeWar) {
        saveLastWarId(club.id, activeWar.id)
      } else if (!queued) {
        // No war on - show the last one's result if we saw it running.
        const lastId = loadLastWarId(club.id)
        if (lastId) {
          try {
            const last = await getClubWar(lastId)
            if (last?.status === 'COMPLETED') shownWar = last
            else if (!last) saveLastWarId(club.id, null)
          } catch {
            saveLastWarId(club.id, null)
          }
        }
      }
      setQueueEntry(queued)
      setRefreshTick((t) => t + 1)
      setWar(shownWar)
      setWarRoster(shownWar ? (await getClubWarRoster(shownWar.id)) || [] : [])
      return { war: shownWar, queueEntry: queued }
    } catch (err) {
      setLoadError(errorText(err, 'Could not load club wars.'))
      return { war: null, queueEntry: null }
    } finally {
      setLoading(false)
    }
  }, [club.id])

  useEffect(() => {
    refresh()
  }, [refresh])

  // Poll while something's in motion; tick the countdowns every 30s. No
  // socket push exists for wars and the server flips phases once a minute,
  // so from a minute before the prep/battle deadline until the flip lands,
  // poll (and tick) every 5s - the result shows up within seconds.
  const inMotion = Boolean(queueEntry) || (war && war.status !== 'COMPLETED')
  const phaseDeadline =
    war && war.status !== 'COMPLETED'
      ? new Date(
          war.status === 'PREPARING' ? war.prepEndsAt : war.battleEndsAt
        ).getTime()
      : null
  const nearFlip =
    phaseDeadline != null && now > phaseDeadline - NEAR_FLIP_WINDOW_MS
  useEffect(() => {
    if (!inMotion) return undefined
    return visibleInterval(
      refresh,
      nearFlip ? FAST_POLL_MS : POLL_MS,
      'clubwar-poll'
    )
  }, [inMotion, nearFlip, refresh])
  useEffect(() => {
    return visibleInterval(
      () => setNow(Date.now()),
      nearFlip ? FAST_POLL_MS : 30000,
      'clubwar-clock'
    )
  }, [nearFlip])

  // The war response only has the pre-war trophy snapshots; the change lives
  // on the war's history entry.
  const completedWarId = war?.status === 'COMPLETED' ? war.id : null
  const [trophyChange, setTrophyChange] = useState(null)
  useEffect(() => {
    if (!completedWarId) return undefined
    let cancelled = false
    getClubWarHistoryDetail(completedWarId)
      .then((res) => {
        if (cancelled) return
        setTrophyChange({
          warId: completedWarId,
          ours: res?.myTrophyChange,
          theirs: res?.opponentTrophyChange,
        })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [completedWarId])

  const myRunId = warRoster.find((p) => p.userId === userId)?.runId ?? null
  const liveBattle = war?.status === 'BATTLE'
  useEffect(() => {
    if (!myRunId || !liveBattle) {
      myLiveScoreRef.current = null
      setMyLiveScore(null)
      return undefined
    }
    if (myLiveScoreRef.current != null) return undefined
    let cancelled = false
    getRunScore(myRunId)
      .then((res) => {
        const total = res?.status === 'READY' ? res.breakdown?.totalScore : null
        if (!cancelled && total != null) {
          myLiveScoreRef.current = total
          setMyLiveScore(total)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [myRunId, liveBattle, now])

  async function runAction(key, action, fallback) {
    setBusy(key)
    setActionError(null)
    setWarConflict(false)
    try {
      await action()
      await refresh()
      return true
    } catch (err) {
      if (err instanceof ApiError && err.message === ALREADY_AT_WAR_MESSAGE) {
        const found = await refresh()
        setWarConflict(!found.war && !found.queueEntry)
        return false
      }
      setActionError(errorText(err, fallback))
      return false
    } finally {
      setBusy(null)
    }
  }

  // Same checks for opening the popup and for confirming it, so a window
  // that closes (or a hero swap) while the popup is open still errors out.
  function warRunBlocker(war, lockedHeroEquipped) {
    if (war.status !== 'BATTLE' || Date.now() >= Date.parse(war.battleEndsAt)) {
      return 'The battle window has ended.'
    }
    if (!lockedHeroEquipped) {
      return 'Equip your locked-in hero before starting your war run.'
    }
    return null
  }

  function toggleMember(memberId) {
    setSelected((prev) =>
      prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : prev.length < size
          ? [...prev, memberId]
          : prev
    )
  }

  async function handleQueue() {
    const ok = await runAction(
      'queue',
      () => queueClubWar(selected),
      'Could not start the war search.'
    )
    if (ok) {
      setSelected([])
      onTreasuryChanged?.()
    }
  }

  async function handleCancelQueue() {
    const ok = await runAction(
      'cancel',
      cancelClubWarQueue,
      'Could not cancel the search.'
    )
    if (ok) onTreasuryChanged?.()
  }

  if (loading) {
    // Mirrors the "war in progress" screen exactly (war-banner header +
    // two-column roster + the bottom Lock In/War History button - see the
    // real `if (war)` return further down, same section/class names
    // throughout) rather than a generic placeholder - this used to skip
    // the header and bottom button entirely and only show 4 rows, which
    // read as unrecognizable (stray badges/bars with nothing tying them
    // together) rather than a preview of the actual layout.
    return (
      <div className="game-cards" aria-hidden="true">
        <section className="game-card game-card-dark club-war-banner">
          <span className="g-skeleton club-war-skeleton-phase" />
          <div className="club-war-vs">
            <div className="club-war-side">
              <span className="g-skeleton club-war-skeleton-crest" />
              <span className="g-skeleton club-war-skeleton-side-name" />
              <span className="g-skeleton club-war-skeleton-side-meta" />
            </div>
            <span className="g-skeleton club-war-skeleton-vs-badge" />
            <div className="club-war-side">
              <span className="g-skeleton club-war-skeleton-crest" />
              <span className="g-skeleton club-war-skeleton-side-name" />
              <span className="g-skeleton club-war-skeleton-side-meta" />
            </div>
          </div>
          <span className="g-skeleton club-war-skeleton-sub" />
        </section>

        <section className="game-card game-card-dark club-war-matchup">
          <div className="club-war-matchup-grid">
            <div className="club-war-matchup-col">
              <div className="club-war-matchup-col-head">
                <span className="g-skeleton club-war-skeleton-badge" />
                <span className="g-skeleton club-war-skeleton-name" />
              </div>
              <ClubWarRosterSkeleton rows={SKELETON_ROSTER_ROWS.length} />
            </div>

            <div className="club-war-matchup-col">
              <div className="club-war-matchup-col-head">
                <span className="g-skeleton club-war-skeleton-badge" />
                <span className="g-skeleton club-war-skeleton-name" />
              </div>
              <ClubWarRosterSkeleton rows={SKELETON_ROSTER_ROWS.length} />
            </div>
          </div>
        </section>

        <span className="g-skeleton club-war-skeleton-history-btn" />
      </div>
    )
  }
  if (loadError) {
    return <ClubError message={loadError} onRetry={refresh} />
  }
  if (historyOpen) {
    return (
      <ClubWarHistory
        userId={userId}
        onClose={() => setHistoryOpen(false)}
        onViewProfile={onViewProfile}
      />
    )
  }

  // resolveHeroAssetOrDefault, not resolveHeroAsset directly - every member
  // row needs to show *a* hero (the real pick, or Comet's if there isn't
  // one/it's missing), never a blank state or the backend's literal
  // "Default Hero" placeholder name (see that function's own comment).
  const heroName = (storeItemId) =>
    resolveHeroAssetOrDefault(storeItemId, storeCatalog, ownedItems).name

  const rules = (
    <section className="game-card game-card-dark">
      <h3 className="game-card-title game-card-title-sm">How Club Wars Work</h3>
      <ul className="club-perks">
        <li>
          <span className="club-perk-icon tone-red">
            <IconSwords />
          </span>
          Captain sends a squad of 10-50 members (steps of 10). Entry fee
          500-2,500 coins by squad size, paid from the club treasury.
        </li>
        <li>
          <span className="club-perk-icon tone-stone">
            <IconCheck />
          </span>
          {CLUB_WAR_PREP_HOURS}h prep: every squad member locks in a hero. You
          must run with that hero equipped.
        </li>
        <li>
          <span className="club-perk-icon tone-green">
            <IconRunning />
          </span>
          {CLUB_WAR_BATTLE_HOURS}h battle: one run each. Your score is mostly
          distance, counted up to 10 km (pace only needs to be between 4:00 and
          12:00 min/km). Cheated runs score 0.
        </li>
        <li>
          <span className="club-perk-icon tone-stone">
            <IconClock />
          </span>
          The club with the higher total score wins. A tie goes to the club that
          finished first.
        </li>
        <li>
          <span className="club-perk-icon tone-gold club-perk-icon-trophy">
            <ClubTrophyIcon size={26} />
          </span>
          Winners earn trophies (more for beating a stronger club) and{' '}
          {formatNumber(CLUB_WAR_REWARDS.winXp)} XP +{' '}
          {formatNumber(CLUB_WAR_REWARDS.winCoins)} Fahhcoin for each member who
          ran. A draw changes nothing.
        </li>
      </ul>
    </section>
  )

  // Bottom-of-page link into War History - every state below renders this
  // last (after the roster/war content), so it's reachable no matter what
  // the club's war is doing, not just from the no-war/completed screens.
  // historyOpen is a plain boolean on *this* component, not a route or a
  // remount, so opening it never tears down the war/queue polling above -
  // the live war keeps ticking in the background and is exactly where it
  // was when the player comes back (see the historyOpen branch up top).
  const historyButton = (
    <>
      <GameButton
        variant="neutral"
        fullWidth
        className="club-war-history-btn"
        icon={<IconClock aria-hidden="true" />}
        onClick={() => setHistoryOpen(true)}
      >
        War History
      </GameButton>
    </>
  )

  // --- A war is on (or just finished) ---
  if (war) {
    const weAreA = war.clubAId === club.id
    const ours = {
      id: club.id,
      emblemUrl: club.emblemUrl,
      name: weAreA ? war.clubAName : war.clubBName,
      trophies: weAreA ? war.clubATrophiesSnapshot : war.clubBTrophiesSnapshot,
      score: weAreA ? war.clubAScore : war.clubBScore,
    }
    const theirs = {
      id: weAreA ? war.clubBId : war.clubAId,
      name: weAreA ? war.clubBName : war.clubAName,
      trophies: weAreA ? war.clubBTrophiesSnapshot : war.clubATrophiesSnapshot,
      score: weAreA ? war.clubBScore : war.clubAScore,
    }
    const ourSquad = warRoster.filter((p) => p.clubId === club.id)
    const theirSquad = warRoster.filter((p) => p.clubId === theirs.id)
    const me = ourSquad.find((p) => p.userId === userId)
    const completed = war.status === 'COMPLETED'
    const change = trophyChange?.warId === war.id ? trophyChange : null
    const won = completed && war.winnerClubId === club.id
    const lost = completed && war.winnerClubId && !won

    // Every real hero in the shop, not just owned ones (see render below) -
    // this used to filter ownedItems straight to HERO rows, which meant an
    // account that only owns one hero only ever saw that one hero here
    // instead of the full roster with the rest shown locked. Owned heroes
    // sort first so the picker opens on something you can actually select,
    // not a random locked one; .sort is stable, so order within each group
    // (owned / locked) stays whatever the catalog gave us.
    const ownedHeroIds = new Set(
      ownedItems
        .filter((o) => o.storeItem.category === 'HERO')
        .map((o) => o.storeItem.id)
    )
    const allHeroItems = storeCatalog
      .filter((i) => i.category === 'HERO' && !isPlaceholderHero(i.name))
      .sort(
        (a, b) =>
          Number(ownedHeroIds.has(b.id)) - Number(ownedHeroIds.has(a.id))
      )
    const equippedHero = ownedItems.find(
      (o) => o.equipped && o.storeItem.category === 'HERO'
    )
    const lockedHeroOwned = me?.lockedHeroStoreItemId
      ? ownedItems.find((o) => o.storeItem.id === me.lockedHeroStoreItemId)
      : null
    const lockedHeroEquipped =
      equippedHero?.storeItem.id === me?.lockedHeroStoreItemId

    const squadList = (squad, masked, winner = false) => (
      <ClubWarSquadList
        squad={squad}
        masked={masked}
        userId={userId}
        status={war.status}
        winner={winner}
        ownScore={myLiveScore}
        heroLabel={heroName}
        onSelect={(member) => setSheet({ member, masked })}
      />
    )

    return (
      <div className="game-cards">
        <section className="game-card game-card-dark club-war-banner">
          {completed ? (
            <span
              className={`club-war-result-banner ${won ? 'is-won' : lost ? 'is-lost' : 'is-draw'}`}
            >
              {won ? 'Victory!' : lost ? 'Defeat' : 'Draw'}
            </span>
          ) : (
            <span
              className={`club-war-phase phase-${war.status.toLowerCase()} ${completed ? (won ? 'is-won' : lost ? 'is-lost' : 'is-draw') : ''}`}
            >
              {completed
                ? won
                  ? 'Victory!'
                  : lost
                    ? 'Defeat'
                    : 'Draw'
                : war.status === 'PREPARING'
                  ? `Prep · battle in ${formatCountdown(war.prepEndsAt, now)}`
                  : `Battle · ends in ${formatCountdown(war.battleEndsAt, now)}`}
            </span>
          )}
          <div className="club-war-vs">
            <div className={`club-war-side ${won ? 'is-winner' : ''}`}>
              <ClubBadge
                name={ours.name}
                clubId={ours.id}
                war
                emblemUrl={ours.emblemUrl}
                size={56}
              />
              <span className="game-row-name club-name">{ours.name}</span>
              <span className="game-row-meta">
                <IconTrophy />{' '}
                {completed ? (
                  <TrophyChange value={change?.ours} />
                ) : (
                  (ours.trophies ?? 0)
                )}
              </span>
              {completed && (
                <span className="club-war-score">
                  {formatScore(ours.score)}
                </span>
              )}
            </div>
            <span className="club-war-vs-badge" aria-hidden="true">
              <IconSwords />
            </span>
            <div className={`club-war-side ${lost ? 'is-winner' : ''}`}>
              <ClubBadge name={theirs.name} clubId={theirs.id} war size={56} />
              <span className="game-row-name club-name">{theirs.name}</span>
              <span className="game-row-meta">
                <IconTrophy />{' '}
                {completed ? (
                  <TrophyChange value={change?.theirs} />
                ) : (
                  (theirs.trophies ?? 0)
                )}
              </span>
              {completed && (
                <span className="club-war-score">
                  {formatScore(theirs.score)}
                </span>
              )}
            </div>
          </div>
          {completed && (ours.score > 0 || theirs.score > 0) && (
            <div className="club-war-score-bar" aria-hidden="true">
              <div
                className="club-war-score-bar-fill"
                style={{
                  width: `${(ours.score / (ours.score + theirs.score || 1)) * 100}%`,
                }}
              />
            </div>
          )}
          <p className="game-row-meta club-war-sub">
            {war.squadSize} vs {war.squadSize}
            {completed && won
              ? ` · system-assigned trophies, and ${formatNumber(CLUB_WAR_REWARDS.winXp)} XP + ${formatNumber(CLUB_WAR_REWARDS.winCoins)} Fahhcoin to every runner`
              : ''}
          </p>
          {completed && (
            <div className="club-war-result-actions">
              <GameButton
                variant="neutral"
                onClick={() => {
                  saveLastWarId(club.id, null)
                  setWar(null)
                  setWarRoster([])
                }}
              >
                Back to War Room
              </GameButton>
              <GameButton
                variant="neutral"
                onClick={() => setHistoryOpen(true)}
              >
                War History
              </GameButton>
            </div>
          )}
        </section>

        {!completed && me && (
          <section className="game-card game-card-light club-war-mine">
            {war.status === 'PREPARING' ? (
              <>
                <div className="club-war-mine-head">
                  <h3 className="game-card-title game-card-title-sm club-war-mine-title">
                    Lock In Your Hero
                  </h3>
                  <span className="club-war-prep-progress">
                    {ourSquad.filter((p) => p.lockedHeroStoreItemId).length}/
                    {ourSquad.length} ready
                  </span>
                </div>
                <p className="club-blurb">
                  {me.lockedHeroStoreItemId
                    ? `${heroName(me.lockedHeroStoreItemId)} is locked in. You can switch until the battle starts.`
                    : "Pick the hero you'll run with - you'll need it equipped for your war run."}
                </p>
                {allHeroItems.length === 0 ? (
                  <p className="club-blurb">No heroes in the shop yet.</p>
                ) : (
                  <ClubWarHeroPicker
                    heroItems={allHeroItems}
                    ownedItems={ownedItems}
                    level={level}
                    lockedHeroStoreItemId={me.lockedHeroStoreItemId}
                    busy={busy === 'lock'}
                    onLockIn={(item) =>
                      runAction(
                        'lock',
                        () => lockInClubWarHero(war.id, item.id),
                        'Could not lock in that hero.'
                      )
                    }
                  />
                )}
              </>
            ) : me.runId ? (
              <>
                <h3 className="game-card-title game-card-title-sm club-war-mine-title">
                  Run In <IconCheck />
                </h3>
                <p className="club-blurb">
                  Your war run is logged. Rally the rest of the squad!
                </p>
              </>
            ) : !me.lockedHeroStoreItemId ? (
              <>
                <h3 className="game-card-title game-card-title-sm club-war-mine-title">
                  No Hero Locked In
                </h3>
                <p className="club-blurb">
                  Heroes had to be locked in during prep, so this war can&apos;t
                  take a run from you. Cheer the squad on!
                </p>
              </>
            ) : (
              <>
                <h3 className="game-card-title game-card-title-sm club-war-mine-title">
                  Your War Run
                </h3>
                <p className="club-blurb">
                  One run, any distance - pace and effort both score. You ride
                  with {heroName(me.lockedHeroStoreItemId)}.
                </p>
                {!lockedHeroEquipped ? (
                  <GameButton
                    variant="neutral"
                    size="lg"
                    fullWidth
                    disabled={!lockedHeroOwned || busy === 'equip'}
                    onClick={() =>
                      runAction(
                        'equip',
                        () => onEquipHero(lockedHeroOwned.storeItem),
                        'Could not equip that hero.'
                      )
                    }
                  >
                    Equip {heroName(me.lockedHeroStoreItemId)} First
                  </GameButton>
                ) : (
                  <GameButton
                    size="lg"
                    fullWidth
                    disabled={racing}
                    onClick={() => {
                      const blocked = warRunBlocker(war, lockedHeroEquipped)
                      if (blocked) {
                        setActionError(blocked)
                        return
                      }
                      setActionError(null)
                      setConfirmStart(true)
                    }}
                  >
                    {racing ? 'Finish your current run first' : 'Start War Run'}
                  </GameButton>
                )}
              </>
            )}
            {actionError && (
              <p className="game-controls-hint game-controls-hint-error">
                {actionError}
              </p>
            )}
            <GameModal
              open={confirmStart}
              onClose={() => setConfirmStart(false)}
              tone="info"
              title="Ready to start your war run?"
              overlayClassName="club-war-confirm-overlay"
            >
              <p>
                You only get one run in this war, and the hero you locked in
                must be equipped. Once it starts, it can&apos;t be redone. Make
                sure you&apos;re ready and in a good spot to run.
              </p>
              <GameActions stacked>
                <GameButton
                  size="lg"
                  fullWidth
                  onClick={() => {
                    if (startingRef.current) return
                    startingRef.current = true
                    setConfirmStart(false)
                    const blocked = warRunBlocker(war, lockedHeroEquipped)
                    if (blocked) {
                      setActionError(blocked)
                    } else {
                      onStartWarRun(war, {
                        ourName: ours.name,
                        theirName: theirs.name,
                      })
                    }
                    // Released after the close animation; the start itself
                    // swaps this panel for the live run view.
                    setTimeout(() => {
                      startingRef.current = false
                    }, 600)
                  }}
                >
                  Start run
                </GameButton>
                <GameButton
                  variant="neutral"
                  size="lg"
                  fullWidth
                  onClick={() => setConfirmStart(false)}
                >
                  Not yet
                </GameButton>
              </GameActions>
            </GameModal>
          </section>
        )}

        <section className="game-card game-card-dark club-war-matchup">
          <div className="club-war-matchup-grid">
            <div className="club-war-matchup-col">
              <div className="club-war-matchup-col-head">
                <ClubBadge
                  name={ours.name}
                  clubId={ours.id}
                  war
                  emblemUrl={ours.emblemUrl}
                  size={32}
                />
                <span className="club-war-matchup-col-name club-name">
                  {ours.name}
                </span>
              </div>
              {squadList(ourSquad, false, won)}
            </div>

            <div className="club-war-matchup-col">
              <div className="club-war-matchup-col-head">
                <ClubBadge
                  name={theirs.name || '?'}
                  clubId={theirs.id}
                  war
                  size={32}
                />
                <span className="club-war-matchup-col-name club-name">
                  {theirs.name || 'Unknown club'}
                </span>
              </div>
              {!theirs.name ? (
                <p className="game-card-empty club-war-matchup-empty">
                  Opponent details aren&apos;t in yet - check back shortly.
                </p>
              ) : (
                squadList(theirSquad, war.status === 'PREPARING', lost)
              )}
            </div>
          </div>
        </section>
        {/* Completed already has its own War History button in the result
            banner above (see club-war-result-actions) - not duplicating it
            here, same view. PREPARING/BATTLE never had one at all until
            now, which was the actual bug. */}
        {!completed && historyButton}
        <ClubWarStatSheet
          member={sheet?.member}
          masked={Boolean(sheet?.masked)}
          isMe={sheet?.member?.userId === userId}
          ownScore={sheet?.member?.userId === userId ? myLiveScore : null}
          completed={completed}
          preparing={war.status === 'PREPARING'}
          heroLabel={heroName}
          now={now}
          onViewProfile={onViewProfile}
          onClose={() => setSheet(null)}
        />
      </div>
    )
  }

  // --- Queued, waiting for an opponent ---
  if (queueEntry) {
    return (
      <div className="game-cards">
        <section className="game-card game-card-dark club-war-banner">
          <span className="club-war-phase phase-searching">
            Searching for an opponent…
          </span>
          <ClubBadge
            name={club.name}
            clubId={club.id}
            emblemUrl={club.emblemUrl}
            war
            size={84}
            className="club-war-searching"
          />
          <p className="game-row-meta club-war-sub">
            {queueEntry.squadSize}-member squad
          </p>
          {isLeader && (
            <GameButton
              variant="neutral"
              onClick={handleCancelQueue}
              disabled={busy === 'cancel'}
            >
              {busy === 'cancel' ? 'Cancelling…' : 'Cancel & Refund'}
            </GameButton>
          )}
          {actionError && (
            <p className="game-controls-hint game-controls-hint-error">
              {actionError}
            </p>
          )}
        </section>
        <ClubWarQueueSquad
          userId={userId}
          leaderId={roster.find((m) => m.role === 'LEADER')?.userId}
          joinedAt={queueEntry.joinedAt}
          squadSize={queueEntry.squadSize}
          refreshKey={refreshTick}
          now={now}
        />
        {rules}
        {historyButton}
      </div>
    )
  }

  // --- Server says a war is already queued/active, but neither endpoint
  // shows us which one (a stuck queue entry, most likely) - don't leave
  // the leader back on the squad picker looking like nothing happened. ---
  if (warConflict) {
    return (
      <div className="game-cards">
        <section className="game-card game-card-dark club-war-banner">
          <ClubBadge
            name={club.name}
            clubId={club.id}
            emblemUrl={club.emblemUrl}
            war
            size={84}
          />
          <h3 className="game-card-title">War Already Underway</h3>
          <p className="game-row-meta club-war-sub">
            The server says {club.name} already has a war queued, in prep, or in
            battle - it just isn&apos;t showing up here yet. Try refreshing in a
            moment; if it still won&apos;t show, contact support.
          </p>
          <GameButton
            variant="neutral"
            onClick={async () => {
              setBusy('recheck')
              const found = await refresh()
              setWarConflict(!found.war && !found.queueEntry)
              setBusy(null)
            }}
            disabled={busy === 'recheck'}
          >
            {busy === 'recheck' ? 'Checking…' : 'Refresh'}
          </GameButton>
        </section>
        {rules}
        {historyButton}
      </div>
    )
  }

  // --- No war: the leader sets one up ---
  const fee = size ? CLUB_WAR_ENTRY_FEE[size] : null
  const canAfford = fee != null && treasuryBalance >= fee
  return (
    <div className="game-cards">
      {!isLeader ? (
        <section className="game-card game-card-dark club-war-banner">
          <ClubBadge
            name={club.name}
            clubId={club.id}
            emblemUrl={club.emblemUrl}
            war
            size={84}
          />
          <h3 className="game-card-title">No War Right Now</h3>
          <p className="game-row-meta club-war-sub">
            Your club captain picks the squad and starts the search. If
            you&apos;re picked, lock in a hero during prep and get your run in
            during battle!
          </p>
        </section>
      ) : eligibleSizes.length === 0 ? (
        <section className="game-card game-card-dark club-war-banner">
          <ClubBadge
            name={club.name}
            clubId={club.id}
            emblemUrl={club.emblemUrl}
            war
            size={84}
          />
          <h3 className="game-card-title">Recruit to Go to War</h3>
          <p className="game-row-meta club-war-sub">
            Wars need a squad of at least {CLUB_WAR_SQUAD_SIZES[0]}. You have{' '}
            {roster.length} member{roster.length === 1 ? '' : 's'} - invite a
            few more runners from My Club.
          </p>
        </section>
      ) : (
        <section className="game-card game-card-dark">
          <h3 className="game-card-title">Start a Club War</h3>
          <p className="game-menu-section-title">Squad Size</p>
          <div
            className="club-size-tabs"
            role="tablist"
            aria-label="Squad size"
          >
            {eligibleSizes.map((n) => (
              <GameButton
                key={n}
                variant="tab"
                size="sm"
                selected={size === n}
                onClick={() => {
                  setSquadSize(n)
                  setSelected((prev) => prev.slice(0, n))
                }}
              >
                {n}
              </GameButton>
            ))}
          </div>
          <p className="game-row-meta">
            Entry fee {fee} Fahhcoin from the treasury (it has{' '}
            {treasuryBalance ?? 0}).
          </p>

          <div className="club-war-picker-head">
            <p className="game-menu-section-title">
              Pick the Squad ({selected.length}/{size})
            </p>
            <GameButton
              variant="neutral"
              size="sm"
              className="club-war-autopick"
              onClick={() =>
                setSelected(roster.slice(0, size).map((m) => m.userId))
              }
            >
              Auto-pick
            </GameButton>
          </div>
          <ul className="game-rows">
            {roster.map((m) => {
              const picked = selected.includes(m.userId)
              return (
                <li key={m.userId}>
                  <div
                    className={`game-row game-row-clickable ${picked ? 'is-me' : ''}`}
                    role="checkbox"
                    aria-checked={picked}
                    tabIndex={0}
                    onClick={() => toggleMember(m.userId)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        toggleMember(m.userId)
                      }
                    }}
                  >
                    <span className={`club-war-check ${picked ? 'is-on' : ''}`}>
                      {picked && <IconCheck />}
                    </span>
                    <span className="game-row-name">
                      {m.userId === userId ? 'You' : playerNameOf(m)}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>

          <GameButton
            size="lg"
            fullWidth
            onClick={handleQueue}
            disabled={
              busy === 'queue' || selected.length !== size || !canAfford
            }
          >
            {busy === 'queue'
              ? 'Sending the squad…'
              : !canAfford
                ? `Treasury needs ${fee} Fahhcoin`
                : selected.length !== size
                  ? `Pick ${size - selected.length} more`
                  : `Find Opponent · ${fee} Fahhcoin`}
          </GameButton>
          {actionError && (
            <p className="game-controls-hint game-controls-hint-error">
              {actionError}
            </p>
          )}
        </section>
      )}
      {rules}
      {historyButton}
    </div>
  )
}
