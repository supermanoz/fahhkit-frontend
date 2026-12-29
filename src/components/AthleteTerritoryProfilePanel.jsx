/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { IconClose, IconFlag } from './GameIcons'
import { motion } from 'framer-motion'
import HeroSprite from './HeroSprite'
import HeroPodium from './HeroPodium'
import EmoteGlyph from './EmoteGlyph'
import ProfileAvatar from './ProfileAvatar'
import LevelBar from './LevelBar'
import StreakBadge from './StreakBadge'
import RunnerLabelBadge from './RunnerLabelBadge'
import ProfileHeader from './ProfileHeader'
import ProfileStatsRow from './ProfileStatsRow'
import { playerName } from '../utils/playerName'
import { getTerritoryProfileByUserId } from '../api/territory'
import { getJson, resolveFileUrl } from '../api/client'
import { describeLoadError, logLoadFailure } from '../utils/loadError'
import { normalizeProfile } from '../utils/normalizeProfile'
import { PARCELS_PER_FLAG } from '../utils/territoryGame'
import { DEFAULT_HERO_NAME, isPlaceholderHero } from '../utils/hero'
import { resolveAthleteProfileHero } from '../utils/athleteProfileHero'
import defaultAvatarImage from '../assets/avatars/blaze.png'
import './AthleteTerritoryProfilePanel.css'
import GameButton from './ui/GameButton'
import TerritoryHistory from './TerritoryHistory'
import MedalShelf from '../medals/MedalShelf'
import { LoadFailed } from './ScreenSkeletons'
import { canInviteToMyClub } from '../utils/clubPermissions'
import { BlockDialog, ReportDialog } from './ReportBlock'
import { unblockPlayer } from '../utils/syncBlocks'
import { REPORT_TARGETS } from '../api/ugc'
import { useIsBlocked } from '../utils/blockedUsers'
import { useClubEmblemByName } from '../hooks/useClubEmblemByName'

// Club action tones (from ClubPanel's memberActions) -> shared button variants.
const TONE_VARIANT = { green: 'primary', red: 'danger', wood: 'neutral' }

// TEMP: the territory flag tally and the Medals section are hidden on other
// players' profiles for now. Flip to true to bring both back.
const SHOW_FLAGS_AND_MEDALS = false

// A player's public game profile, opened full-screen from a leaderboard row.
// Laid out like the player's own "Me" tab (same GamePage.css classes) -
// their equipped hero over their equipped profile background, phrase, level
// bar and territory flags - so every profile in the game reads the same.
// Deliberately separate from map-highlight ("view their territory") - a
// player can own more than one parcel, so highlighting one on the map isn't
// a meaningful destination the way it is for a single tapped parcel.
export default function AthleteTerritoryProfilePanel({
  userId,
  fullName,
  // Shown instead of the full name when set (else the first name).
  nickname,
  // Raw (relative or absolute) picture path from whichever list the player was
  // tapped in (leaderboard row, club member, ...); falls back to the profile
  // response's own field if the backend ever adds one there.
  profilePictureUrl = null,
  onClose,
  // Optional: called (instead of showing an error card) when the player no
  // longer exists (404/410) - e.g. a deleted account tapped in club chat.
  onMissing,
  // Navigates to the Club tab for this profile's club (GamePage resolves
  // the name to a clubId - this panel never sees one).
  onViewClub,
  canInvite = false,
  // The viewed player's role in MY club when the profile was opened from the
  // club roster (they are a clubmate), else null.
  memberClubRole = null,
  // Facts the opening list already had (roster level, leaderboard area), shown
  // when the profile request itself fails.
  knownLevel = null,
  knownAreaSqMeters = null,
  onInvite,
  // Club management buttons for a clubmate ({ id, label, tone, confirm?,
  // run }) - built by ClubPanel's memberActions. Ones with `confirm` need a
  // second tap. The panel closes after one succeeds.
  actions = [],
  // True when this profile is the logged-in player's own. The territory
  // profile fetch below (getTerritoryProfileByUserId) has no concept of a
  // local (non-StoreItem) avatar pick, which used to leave this panel's
  // hero/emote area blank for a player who hadn't bought/equipped a real
  // HERO item yet - GamePage already resolves all of this reliably for
  // the Me tab, so viewing your own profile reuses those same selectors
  // (selfHeroName/selfEmoteName/selfShowsTurntable) instead of trusting
  // this fetch's equippedCosmetics for hero/emote specifically.
  isSelf = false,
  selfHeroName = null,
  selfEmoteName = null,
  selfShowsTurntable = true,
  // GamePage's Shop catalog - see resolveAthleteProfileHero's own comment
  // on why this profile fetch's equippedCosmetics alone can't reliably
  // pair an equipped emote to the right hero.
  storeCatalog = [],
  // Own profile only: opens the player's own run image (never for others).
  onOpenRun,
  // (row) => void: a history row's "Show on map" (GamePage closes this
  // panel, flies the map there and shows a back banner).
  onShowOnMap,
  mapBlocked = false,
}) {
  const [profile, setProfile] = useState(null)
  const [error, setError] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [inviteState, setInviteState] = useState(null)
  const [actionBusy, setActionBusy] = useState(null)
  const [actionConfirm, setActionConfirm] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [reportTarget, setReportTarget] = useState(null)
  const [blockTarget, setBlockTarget] = useState(null)
  const [blockError, setBlockError] = useState(false)
  const blocked = useIsBlocked(userId)
  const shownName = playerName(nickname, fullName === 'You' ? '' : fullName)

  async function handleAction(action) {
    if (action.confirm && actionConfirm !== action.id) {
      setActionConfirm(action.id)
      return
    }
    setActionBusy(action.id)
    setActionError(null)
    try {
      await action.run()
      onClose()
    } catch (err) {
      setActionError(err?.message || 'That did not work - try again.')
      setActionBusy(null)
      setActionConfirm(null)
    }
  }

  async function handleInvite() {
    setInviteState({ phase: 'sending' })
    try {
      await onInvite(userId)
      setInviteState({ phase: 'sent' })
    } catch (err) {
      setInviteState({
        phase: 'error',
        message: err?.message || 'Could not send that invite.',
      })
    }
  }

  useEffect(() => {
    let cancelled = false
    setProfile(null)
    setError(null)
    getTerritoryProfileByUserId(userId)
      .then((data) => {
        if (!cancelled) setProfile(data)
      })
      .catch((err) => {
        if (cancelled) return
        if (onMissing && (err?.status === 404 || err?.status === 410)) {
          onMissing()
          return
        }
        logLoadFailure('GET', `/v1/territory/profile/${userId}`, err)
        // The player is still a player: render them fully with the defaults
        // (level 1, 0 XP, no club, Comet) and offer a retry, instead of a
        // bare avatar + error line.
        setProfile(
          normalizeProfile({
            userId,
            fullName,
            nickname,
            level: knownLevel,
            totalAreaSqMeters: knownAreaSqMeters,
          })
        )
        setError(describeLoadError(err))
      })
    return () => {
      cancelled = true
    }
    // fullName/nickname only seed the fallback; refetch on userId / Retry
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, reloadKey])

  // Runner label lives on the public details endpoint, not the territory
  // profile. Best effort: a failure just means no pill (never an error).
  const [labelSource, setLabelSource] = useState(null)
  useEffect(() => {
    let cancelled = false
    setLabelSource(null)
    Promise.resolve(getJson(`/v1/user/${userId}/details`))
      .then((d) => {
        if (!cancelled) setLabelSource(d)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [userId])

  // The profile has only the club's name: fetch its emblem for the header.
  useClubEmblemByName(profile?.clubName)

  // Their equipped cosmetics, resolved the same way GamePage does for the
  // player's own: the placeholder "Default Hero" counts as none, and no
  // hero means Comet (the default for now) - Blaze, Comet and Bolt all
  // have a Me-tab turntable (see HeroSprite.jsx); any other hero falls
  // back to Blaze's.
  const cosmetics = profile?.equippedCosmetics || []
  const equippedOf = (category) =>
    cosmetics.find((c) => c.storeItem?.category === category)
  const cosmeticsHero = cosmetics.find(
    (c) =>
      c.storeItem?.category === 'HERO' && !isPlaceholderHero(c.storeItem.name)
  )
  const background = equippedOf('PROFILE_BACKGROUND')
  const phrase = equippedOf('PHRASE')
  // See isSelf above, and resolveAthleteProfileHero's own comment
  // (src/utils/athleteProfileHero.js) - pulled out as a pure function so
  // "your own profile is never blank" has a real unit test
  // (athleteProfileHero.test.js) without needing a DOM renderer.
  const { heroName, heroAssetUrl, showsTurntable, equippedEmoteName } =
    resolveAthleteProfileHero({
      isSelf,
      selfHeroName,
      selfEmoteName,
      selfShowsTurntable,
      cosmeticsHero,
      cosmetics,
      storeCatalog,
    })
  // Invite: only a leader/officer viewing a NON-member, and only once we know
  // for sure they have no club (a failed read tells us nothing). Kick (from
  // `actions`) exists only for my own clubmates, so the two never both show.
  const isClubmate = Boolean(memberClubRole) || actions.length > 0
  const showInvite =
    canInvite &&
    Boolean(onInvite) &&
    canInviteToMyClub({
      viewerRole: 'LEADER', // `canInvite` already means leader/officer
      isSelf,
      targetClubKnown: !error,
      targetInAnyClub: isClubmate || Boolean(profile?.clubName),
    })
  const parcelCount = profile?.parcelCount ?? 0
  const flagCount = Math.min(Math.ceil(parcelCount / PARCELS_PER_FLAG), 8)

  // Always open at the very top (never a restored/inherited scroll offset).
  const overlayRef = useRef(null)
  useLayoutEffect(() => {
    if (overlayRef.current) overlayRef.current.scrollTop = 0
  }, [])

  return (
    <motion.div
      ref={overlayRef}
      className="athlete-profile-overlay"
      onClick={onClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <button
        type="button"
        className="game-close-btn game-menu-close athlete-profile-close"
        onClick={onClose}
        aria-label="Close profile"
      >
        <IconClose />
      </button>

      <div
        className="athlete-profile-content game-menu-panel"
        onClick={(e) => e.stopPropagation()}
        style={
          background?.storeItem?.assetUrl
            ? {
                backgroundImage: `url(${resolveFileUrl(background.storeItem.assetUrl)})`,
              }
            : undefined
        }
      >
        <div className="pblock">
          <ProfileHeader
            avatar={
              <ProfileAvatar
                player={profile || { userId }}
                src={resolveFileUrl(
                  profilePictureUrl || profile?.profilePictureUrl
                )}
                name={playerName(nickname, fullName === 'You' ? '' : fullName)}
                badge={<RunnerLabelBadge player={labelSource} />}
                // Known photo (from the tapped row) shows at once.
                loading={
                  !profile && !(profilePictureUrl || profile?.profilePictureUrl)
                }
              />
            }
            name={fullName === 'You' ? 'You' : playerName(nickname, fullName)}
            aside={<StreakBadge count={profile?.streakCount} />}
            clubName={profile?.clubName}
            onViewClub={onViewClub}
            loadingName
            loadingClub={!profile}
          />

          <ProfileStatsRow
            loading={!profile}
            areaSqMeters={profile?.totalAreaSqMeters}
            totalKm={profile?.totalKm}
          />
        </div>

        {profile && (
          <div className="game-menu-hero has-podium">
            {showsTurntable ? (
              // Plays their equipped emote in place of the idle turntable,
              // same as the Me tab's own hero display (GamePage.jsx) -
              // equippedEmoteName is already validated against real local
              // art by resolveAthleteProfileHero, so a null here means
              // "show idle", not "something's missing".
              <HeroPodium hero={heroName || DEFAULT_HERO_NAME}>
                {(h) =>
                  equippedEmoteName ? (
                    <EmoteGlyph
                      heroName={heroName || DEFAULT_HERO_NAME}
                      emoteName={equippedEmoteName}
                      size={h}
                      active
                    />
                  ) : (
                    <HeroSprite size={h} hero={heroName || DEFAULT_HERO_NAME} />
                  )
                }
              </HeroPodium>
            ) : (
              <img
                loading="lazy"
                decoding="async"
                className="game-menu-hero-img"
                src={resolveFileUrl(heroAssetUrl)}
                alt=""
                onError={(e) => {
                  // Same broken-asset fallback as the Me tab.
                  e.currentTarget.onerror = null
                  e.currentTarget.src = defaultAvatarImage
                }}
              />
            )}
          </div>
        )}

        {/* Skeleton hero + XP bar: same sizes as the loaded ones. */}
        {!profile && (
          <>
            <div className="game-menu-hero has-podium" aria-hidden="true">
              <span className="g-skeleton hero-podium" />
            </div>
            <div className="game-level-hud" aria-hidden="true">
              <div className="game-hud-level-track">
                <span
                  className="g-skeleton"
                  style={{ display: 'block', height: 28 }}
                />
              </div>
            </div>
          </>
        )}

        {/* Header, stats, hero, then the XP bar. */}
        {profile?.level != null && (
          <div className="game-level-hud">
            <LevelBar level={profile.level} xp={profile.xp} showXp />
          </div>
        )}

        {profile && (
          <>
            {error && (
              <LoadFailed
                testId="profile-load-error"
                message={error.message}
                hint={null}
                onRetry={
                  error.retryable ? () => setReloadKey((k) => k + 1) : undefined
                }
              />
            )}
            {phrase && (
              <p className="game-menu-phrase">“{phrase.storeItem.name}”</p>
            )}

            {SHOW_FLAGS_AND_MEDALS && (
              <div className="game-menu-summary">
                <span
                  className="game-menu-parcel-flags"
                  aria-label={`${parcelCount} territor${parcelCount === 1 ? 'y' : 'ies'} held (each flag = ${PARCELS_PER_FLAG})`}
                  title={`Each flag = ${PARCELS_PER_FLAG} territories`}
                >
                  {Array.from({ length: flagCount }).map((_, i) => (
                    <IconFlag key={i} />
                  ))}
                  {parcelCount > 8 * PARCELS_PER_FLAG && (
                    <span className="game-menu-parcel-flags-more">
                      +{parcelCount - 8 * PARCELS_PER_FLAG}
                    </span>
                  )}
                </span>
              </div>
            )}

            {!error && <MedalShelf medals={profile.showcasedMedals} />}

            {/* Leaders/co-leaders only, and only for players not already in
                a club - the backend enforces both, this just hides a button
                that could never work. */}
            {showInvite && (
              <div className="athlete-profile-invite">
                <GameButton
                  onClick={handleInvite}
                  disabled={
                    inviteState?.phase === 'sending' ||
                    inviteState?.phase === 'sent'
                  }
                >
                  {inviteState?.phase === 'sent'
                    ? 'Invite sent 📬'
                    : inviteState?.phase === 'sending'
                      ? 'Sending…'
                      : 'Invite to my club'}
                </GameButton>
                {inviteState?.phase === 'error' && (
                  <p className="game-controls-hint game-controls-hint-error">
                    {inviteState.message}
                  </p>
                )}
              </div>
            )}

            {/* Own: your runs. Another player: derived from their parcels (the
                same profile response) - hidden if that response failed, the
                error card above already says so. */}
            {(isSelf || !error) && (
              <TerritoryHistory
                userId={userId}
                isOwn={isSelf}
                onOpenRun={isSelf ? onOpenRun : undefined}
                previewCount={2}
                flat
                onShowOnMap={onShowOnMap}
                mapBlocked={mapBlocked}
              />
            )}

            {actions.length > 0 && (
              <div className="athlete-profile-club-actions">
                <div
                  className="athlete-profile-club-actions-row"
                  role="group"
                  aria-label="Club actions"
                >
                  {actions.map((action) => (
                    <GameButton
                      key={action.id}
                      size="sm"
                      variant={TONE_VARIANT[action.tone] || 'neutral'}
                      disabled={actionBusy !== null}
                      onClick={() => handleAction(action)}
                    >
                      {actionBusy === action.id
                        ? '…'
                        : actionConfirm === action.id
                          ? action.confirm
                          : action.label}
                    </GameButton>
                  ))}
                </div>
                {actionError && (
                  <p className="game-controls-hint game-controls-hint-error">
                    {actionError}
                  </p>
                )}
              </div>
            )}

            {!isSelf && userId != null && (
              <div
                className="athlete-profile-safety"
                role="group"
                aria-label="Report or block"
              >
                <GameButton
                  size="sm"
                  variant="neutral"
                  onClick={() =>
                    setReportTarget({
                      type: REPORT_TARGETS.USER,
                      id: userId,
                      userId,
                      name: shownName,
                    })
                  }
                >
                  Report player
                </GameButton>
                <GameButton
                  size="sm"
                  variant="neutral"
                  onClick={async () => {
                    if (!blocked) {
                      setBlockTarget({ userId, name: shownName })
                      return
                    }
                    setBlockError(false)
                    if (!(await unblockPlayer(userId))) setBlockError(true)
                  }}
                >
                  {blocked ? 'Unblock' : 'Block'}
                </GameButton>
              </div>
            )}
            {!isSelf && blockError && (
              <p className="game-controls-hint game-controls-hint-error">
                Couldn&apos;t unblock - check your connection and try again.
              </p>
            )}
          </>
        )}
      </div>
      <ReportDialog
        target={reportTarget}
        onClose={() => setReportTarget(null)}
      />
      <BlockDialog
        target={blockTarget}
        onClose={() => setBlockTarget(null)}
        // Their messages are already hidden (useBlockedMap); leave the profile.
        onBlocked={() => onClose?.()}
      />
    </motion.div>
  )
}
