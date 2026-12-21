/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import MapDebugToggles from './MapDebugToggles'
import { withBackendLabel } from '../config/backend'
import { useRef, useState, useEffect } from 'react'
import { App as CapacitorApp } from '@capacitor/app'
import { GameActions, GameModal } from '../game/ui/GameModal'
import { useToast } from '../game/ui/Toast'
import VolumeSlider from '../game/ui/VolumeSlider'
import { TOUR_ACTIONS } from '../constants/tourCopy'
import { GAME_CONTACT_EMAIL } from '../constants/gameLegal'
import { ApiError, clearSession, isNetworkError } from '../api/client'
import { deleteMyAccount, linkApple } from '../api/user'
import AppleSignInButton from './AppleSignInButton'
import {
  APPLE_LINK_COPY,
  isAppleLinkedLocally,
  isAppleSignInAvailable,
  markAppleLinkedLocally,
} from '../utils/appleSignIn'
import { DELETE_ACCOUNT_COPY } from '../utils/deleteAccount'
import { resolveAppleDeleteCode } from '../utils/appleAuthCode'
import { googleSignOut } from '../utils/googleSession'
import { isNative } from '../utils/geo'
import { getStoredPushToken } from '../utils/push'
import { readCrashLog } from '../utils/crashLog'
import {
  disableDataMeter,
  enableDataMeter,
  isDataMeterOn,
  shareUsageReport,
} from '../utils/usageReport'
import { useBlockedMap } from '../utils/blockedUsers'
import { unblockPlayer } from '../utils/syncBlocks'
import { DEBUG_INFO } from '../config/debugInfo'
import { toggleMapDebug } from '../utils/mapDebug'
import {
  formatRolloutCheck,
  isRolloutDebugEnabled,
  useRolloutChecks,
} from '../utils/rolloutDebug'
import { API_BASE_URL, BACKEND_TARGET } from '../config/backend'
import { MAP_ROTATION_ENABLED } from '../config/features'
import { copyText, openExternal, openMailto } from '../utils/externalLink'
import { playSfx } from '../utils/gameSound'
import {
  IconBook,
  IconChevronRight,
  IconApple,
  IconCheck,
  IconCompassNeedle,
  IconCopy,
  IconCrosshairs,
  IconEnvelope,
  IconInfo,
  IconInstagram,
  IconLock,
  IconLogout,
  IconUser,
} from './GameIcons'
import MapStylePicker from './MapStylePicker'
import ProfilePhotoCard from './ProfilePhotoCard'
import NotificationsSection from './NotificationsSection'
import { mapConfig } from '../config/mapProvider'
import {
  setRotateWhileRunning,
  useRotateWhileRunning,
} from '../utils/mapRotationSetting'
import { RowLabel, SettingsCard, SwitchRow } from './SettingsParts'
import './GameSettings.css'
import GameButton from './ui/GameButton'

const INSTAGRAM_URL = 'https://www.instagram.com/runconquest.game/'
const INSTAGRAM_HANDLE = '@runconquest.game'
const TICK_GAP_MS = 140

// A row that opens something (chevron on the right).
function NavRow({ Icon, title, sub, onClick, testId }) {
  return (
    <button
      type="button"
      className="game-settings-row"
      data-testid={testId}
      onClick={onClick}
    >
      <RowLabel Icon={Icon} title={title} sub={sub} />
      <IconChevronRight
        className="game-settings-row-chevron"
        aria-hidden="true"
      />
    </button>
  )
}

function SliderRow({ title, sub, children }) {
  return (
    <div className="set-slider-row">
      <div className="game-settings-row-text">
        {title}
        <span className="game-settings-row-sub">{sub}</span>
      </div>
      {children}
    </div>
  )
}

// The whole Settings tab. Every setting, storage key, API call and behaviour
// is the one that already existed - this only lays them out in grouped cards.
// The pieces that own behaviour stay where they were and arrive as props:
// audio (hooks/useAudioVolumes), push, map style, PvP visibility, and the
// handlers for edit-profile / how-to-play / legal pages / log out.
// Debug builds only (DEBUG_INFO): what the territory-availability
// check last sent and decided - see utils/rolloutDebug.js.
// Web build: the package version (injected by vite.config.js). Native builds
// replace this with the real "version (build)" from the app itself.
function webVersion() {
  return typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : ''
}

function RolloutDebugLines() {
  const checks = useRolloutChecks()
  if (!isRolloutDebugEnabled()) return null
  const last = checks[0]
  return (
    <div className="game-settings-credits" data-testid="rollout-debug">
      <div>
        API: {BACKEND_TARGET} · {API_BASE_URL}
      </div>
      <div>
        Rollout check:{' '}
        {last ? formatRolloutCheck(last) : 'not run yet (no usable GPS fix?)'}
      </div>
    </div>
  )
}

// Secret switch on the version text: hold ~1.5 s OR tap it 7 times quickly.
// Mobile browsers start text selection / a context menu on a long press and
// cancel the pointer events, so: no selection (user-select none), the context
// menu is swallowed (and counts as the hold finishing), pointercancel does not
// abort it, and the tap count is a second way in. Module-level state, because
// the props below are rebuilt on every render.
const secret = { timer: null, taps: 0, lastTap: 0, fired: false }
function secretSwitchProps(fn, ms = 1500) {
  const fire = () => {
    if (secret.fired) return
    secret.fired = true
    clearTimeout(secret.timer)
    fn()
  }
  return {
    style: {
      userSelect: 'none',
      WebkitUserSelect: 'none',
      WebkitTouchCallout: 'none',
      touchAction: 'manipulation',
    },
    onPointerDown: () => {
      secret.fired = false
      clearTimeout(secret.timer)
      secret.timer = setTimeout(fire, ms)
    },
    onPointerUp: () => {
      clearTimeout(secret.timer)
      const now = Date.now()
      secret.taps = now - secret.lastTap < 800 ? secret.taps + 1 : 1
      secret.lastTap = now
      if (secret.taps >= 7) {
        secret.taps = 0
        secret.fired = false
        fire()
      }
    },
    onPointerLeave: () => clearTimeout(secret.timer),
    onContextMenu: (e) => {
      e.preventDefault()
      fire()
    },
  }
}

export default function GameSettings({
  audio,
  push,
  mapStyles,
  mapStyleId,
  onSelectMapStyle,
  pvp,
  user,
  onUserUpdated,
  onEditProfile,
  onHowToPlay,
  onOpenLegal,
  onLogout,
  onAccountDeleted,
}) {
  const toast = useToast()
  const rotateMap = useRotateWhileRunning()
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [blockedOpen, setBlockedOpen] = useState(false)
  const blockedMap = useBlockedMap()
  const blockedIds = Object.keys(blockedMap)
  // Hidden push debug: 7 quick taps on the version text show this phone's FCM
  // token (read from local storage; nothing is sent anywhere).
  const [pushDebugOpen, setPushDebugOpen] = useState(false)
  const [meterOn, setMeterOn] = useState(() => isDataMeterOn())
  const [sharingReport, setSharingReport] = useState(false)
  const pushTapsRef = useRef({ n: 0, last: 0 })
  function handleVersionTap() {
    const now = Date.now()
    const t = pushTapsRef.current
    t.n = now - t.last < 800 ? t.n + 1 : 1
    t.last = now
    if (t.n >= 7) {
      t.n = 0
      setPushDebugOpen(true)
      // The same hidden switch turns the data meter on (it stays on across
      // restarts until switched off in the Diagnostics sheet).
      if (!isDataMeterOn()) {
        enableDataMeter().then(() => {
          setMeterOn(true)
          toast.push('Data meter ON')
        })
      }
    }
  }
  const pushDebugToken = pushDebugOpen ? getStoredPushToken() : null
  // Hidden diagnostics: the persistent auth/app log (last 100 lines).
  const diagLog = pushDebugOpen ? readCrashLog().join('\n') : ''
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  // The link flag is read from this device's record for the signed-in user.
  // null = not known yet (no user loaded): show a loading row, never a guess.
  const [appleLinked, setAppleLinked] = useState(() =>
    user?.id == null ? null : isAppleLinkedLocally(user.id)
  )
  useEffect(() => {
    if (user?.id == null) return
    setAppleLinked((cur) => cur || isAppleLinkedLocally(user.id))
  }, [user?.id])
  const [appleLinkError, setAppleLinkError] = useState('')
  // Link (not sign in): the session and tokens are left untouched.
  async function handleAppleCredential(identityToken, fullName, extra = {}) {
    setAppleLinkError('')
    try {
      await linkApple({ identityToken, fullName, ...extra })
    } catch (err) {
      const code = err instanceof ApiError ? err.errorCode : null
      setAppleLinkError(APPLE_LINK_COPY[code] ?? APPLE_LINK_COPY.failed)
      return
    }
    markAppleLinkedLocally(user?.id)
    setAppleLinked(true)
    toast.push(APPLE_LINK_COPY.linked)
  }
  const [version, setVersion] = useState(null)
  const lastTick = useRef(0)

  function closeDelete() {
    setConfirmDelete(false)
    setDeleteError('')
  }
  // DELETE /v1/user/me, then wipe the session and go back to sign-in. On any
  // failure the account is untouched and the dialog stays open to retry.
  async function confirmDeleteAccount() {
    setDeleting(true)
    setDeleteError('')
    try {
      // Apple accounts: the code lets the backend revoke the Apple token. Any
      // problem getting one just means a plain delete.
      const authorizationCode = await resolveAppleDeleteCode(user?.id)
      await deleteMyAccount({ authorizationCode })
    } catch (err) {
      setDeleting(false)
      setDeleteError(
        isNetworkError(err)
          ? 'No connection. Check your internet and try again.'
          : DELETE_ACCOUNT_COPY.failed
      )
      return
    }
    // Forget the Google account the plugin remembers too, so the next sign-in
    // (a clean new account) starts from the account chooser.
    await googleSignOut()
    clearSession('account deleted')
    onAccountDeleted?.()
  }

  useEffect(() => {
    if (!isNative) return undefined
    let cancelled = false
    CapacitorApp.getInfo()
      .then((info) => {
        if (!cancelled) setVersion(`${info.version} (${info.build})`)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  // The Sound slider plays one short tick on release so the player hears the
  // level they picked (throttled; playSfx itself is silent at 0).
  function previewSfx() {
    const now = performance.now()
    if (now - lastTick.current < TICK_GAP_MS) return
    lastTick.current = now
    playSfx('tick')
  }

  async function copyEmail() {
    const ok = await copyText(GAME_CONTACT_EMAIL)
    toast.push(ok ? 'Copied' : "Couldn't copy - long-press the address", {
      type: ok ? 'success' : 'error',
      duration: 2000,
    })
  }

  function toggleVisibility() {
    const next = !pvp.discoverable
    // Turning Visibility on = open to challenges, so ask (once) to notify
    // them while the app is in the background.
    if (
      next &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'default'
    ) {
      Notification.requestPermission().catch(() => {})
    }
    pvp.toggleDiscoverable(next)
  }

  return (
    <div className="game-menu-panel game-menu-settings game-cards set-page">
      <ProfilePhotoCard
        user={user}
        onUserUpdated={onUserUpdated}
        toast={toast}
      />

      <SettingsCard id="sound" title="Sound">
        <SliderRow
          title="Music"
          sub={audio.musicMuted ? 'Muted' : 'Background music'}
        >
          <VolumeSlider
            label="Music"
            testId="slider-music"
            value={audio.musicVolume}
            onChange={audio.changeMusic}
            onToggleMute={audio.toggleMusicMute}
          />
        </SliderRow>
        <SliderRow
          title="Sound effects"
          sub={audio.sfxMuted ? 'Muted' : 'Taps, popups and alerts'}
        >
          <VolumeSlider
            label="Sound effects"
            testId="slider-sfx"
            value={audio.sfxVolume}
            onChange={audio.changeSfx}
            onCommit={previewSfx}
            onToggleMute={audio.toggleSfxMute}
          />
        </SliderRow>
      </SettingsCard>

      <SettingsCard id="notifications" title="Notifications">
        {/* Every notification control (permission, game alerts) lives in
            this one collapsible section. */}
        <NotificationsSection push={push} />
      </SettingsCard>

      <SettingsCard id="map" title="Map">
        <MapStylePicker
          styles={mapStyles}
          selectedId={mapStyleId}
          onSelect={onSelectMapStyle}
        />
        {MAP_ROTATION_ENABLED && (
          <SwitchRow
            Icon={IconCompassNeedle}
            title="Rotate map while running"
            sub={
              rotateMap
                ? 'The map turns to face the way you run'
                : 'The map always keeps north up'
            }
            checked={rotateMap}
            onToggle={() => setRotateWhileRunning(!rotateMap)}
            testId="rotate-map-switch"
          />
        )}
      </SettingsCard>

      <SettingsCard id="privacy" title="Privacy">
        <SwitchRow
          Icon={IconCrosshairs}
          title="Visibility"
          sub={
            pvp.discoverable
              ? 'Nearby runners can find and challenge you'
              : 'Hidden from nearby runners'
          }
          checked={pvp.discoverable}
          disabled={pvp.busy === 'discoverable'}
          onToggle={toggleVisibility}
          testId="visibility-switch"
        />
        {pvp.error && (
          <p className="game-controls-hint game-controls-hint-error set-error">
            {pvp.error}
          </p>
        )}
        <NavRow
          Icon={IconUser}
          title="Blocked players"
          sub={
            blockedIds.length === 0
              ? 'No one blocked'
              : `${blockedIds.length} blocked`
          }
          testId="blocked-players-row"
          onClick={() => setBlockedOpen(true)}
        />
      </SettingsCard>

      <SettingsCard id="account" title="Account">
        <NavRow
          Icon={IconUser}
          title="Edit profile"
          sub="Opens your FahhKit account"
          onClick={onEditProfile}
        />
        {isAppleSignInAvailable() && (
          <div
            className="game-settings-row set-apple-row"
            data-testid="apple-link-row"
          >
            <div className="set-apple-head">
              <RowLabel
                Icon={IconApple}
                title="Apple ID"
                sub={
                  appleLinked === false ? APPLE_LINK_COPY.explain : undefined
                }
              />
              {appleLinked === true && (
                <span className="set-apple-linked" data-testid="apple-linked">
                  <IconCheck aria-hidden="true" />
                  Linked
                </span>
              )}
              {appleLinked === null && (
                <span
                  className="set-apple-loading"
                  data-testid="apple-loading"
                  role="status"
                  aria-label="Checking Apple ID link"
                />
              )}
            </div>
            {appleLinked === false && (
              <AppleSignInButton
                variant="outline"
                label="Link Apple ID"
                onCredential={handleAppleCredential}
                onError={(msg) => setAppleLinkError(msg)}
              />
            )}
            {appleLinkError && (
              <p className="game-controls-hint game-controls-hint-error set-error">
                {appleLinkError}
              </p>
            )}
          </div>
        )}
        <div className="set-logout-wrap">
          <button
            type="button"
            className="set-logout-btn"
            data-testid="logout-btn"
            onClick={() => setConfirmLogout(true)}
          >
            <IconLogout aria-hidden="true" />
            Log out
          </button>
          <button
            type="button"
            className="set-delete-btn"
            data-testid="delete-account-btn"
            onClick={() => {
              setDeleteError('')
              setConfirmDelete(true)
            }}
          >
            Delete account
          </button>
        </div>
      </SettingsCard>

      <SettingsCard id="help" title="Help">
        <NavRow
          Icon={IconBook}
          title={TOUR_ACTIONS.howToPlay}
          sub={TOUR_ACTIONS.howToPlaySub}
          onClick={onHowToPlay}
          testId="how-to-play"
        />
        {/* Contact us: Instagram + the support email (with a copy button). */}
        <div className="game-settings-contact">
          <a
            className="game-settings-row"
            href={INSTAGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => openExternal(INSTAGRAM_URL, e, { app: true })}
          >
            <RowLabel
              Icon={IconInstagram}
              title="Contact us on Instagram"
              sub={INSTAGRAM_HANDLE}
            />
            <IconChevronRight
              className="game-settings-row-chevron"
              aria-hidden="true"
            />
          </a>
          <div className="game-settings-row set-email-row">
            <RowLabel
              Icon={IconEnvelope}
              title="Email us"
              sub={
                <a
                  className="set-email-link"
                  href={`mailto:${GAME_CONTACT_EMAIL}`}
                  onClick={(e) => openMailto(GAME_CONTACT_EMAIL, e)}
                >
                  {GAME_CONTACT_EMAIL.split('@')[0]}
                  <wbr />@{GAME_CONTACT_EMAIL.split('@')[1]}
                </a>
              }
            />
            <button
              type="button"
              className="game-settings-contact-copy"
              aria-label="Copy email address"
              onClick={copyEmail}
            >
              <IconCopy />
            </button>
          </div>
        </div>
        <NavRow
          Icon={IconLock}
          title="Terms of Use"
          sub="The rules of Run Conquest"
          onClick={() => onOpenLegal('terms')}
        />
        <NavRow
          Icon={IconLock}
          title="Privacy Policy"
          sub="What we collect and why"
          onClick={() => onOpenLegal('privacy')}
        />
      </SettingsCard>

      <SettingsCard id="about" title="About">
        <div className="game-settings-row set-static-row">
          <RowLabel Icon={IconInfo} title="Version" />
          <span
            className="set-static-value"
            data-testid="app-version"
            {...(MAP_ROTATION_ENABLED && DEBUG_INFO
              ? secretSwitchProps(() => {
                  const on = toggleMapDebug()
                  toast.push(on ? 'Map debug panel ON' : 'Map debug panel off')
                })
              : {})}
            onClick={handleVersionTap}
          >
            {withBackendLabel(version || webVersion())}
          </span>
        </div>
        {/* No dedicated About page exists in this app - this is the closest
            real equivalent to the "Settings/About page" the map tile credits
            need to show up on. */}
        <p className="game-settings-credits">{mapConfig.creditText}</p>
        <RolloutDebugLines />
      </SettingsCard>

      <GameModal
        open={confirmDelete}
        onClose={() => !deleting && closeDelete()}
        tone="danger"
        title={DELETE_ACCOUNT_COPY.title}
      >
        <p className="set-confirm-text set-delete-intro">
          {DELETE_ACCOUNT_COPY.intro}
        </p>
        <ul className="set-delete-list" data-testid="delete-account-list">
          {DELETE_ACCOUNT_COPY.deletes.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="set-confirm-note">{DELETE_ACCOUNT_COPY.note}</p>
        {deleteError && (
          <p
            className="set-confirm-text set-delete-error"
            role="alert"
            data-testid="delete-account-error"
          >
            {deleteError}
          </p>
        )}
        <GameActions>
          <GameButton
            variant="neutral"
            disabled={deleting}
            onClick={closeDelete}
          >
            {DELETE_ACCOUNT_COPY.keep}
          </GameButton>
          <GameButton
            variant="danger"
            disabled={deleting}
            data-testid="delete-account-confirm"
            onClick={confirmDeleteAccount}
          >
            {deleting
              ? DELETE_ACCOUNT_COPY.working
              : DELETE_ACCOUNT_COPY.action}
          </GameButton>
        </GameActions>
      </GameModal>

      <GameModal
        open={pushDebugOpen}
        onClose={() => setPushDebugOpen(false)}
        title="Diagnostics"
      >
        <MapDebugToggles />
        <p className="set-confirm-text">
          Data meter:{' '}
          {meterOn ? 'ON (counts per hour, kept across restarts)' : 'off'}
        </p>
        {push?.supported && (
          <>
            <p className="set-confirm-text">
              Permission: {push?.permission || 'unknown'}
            </p>
            <p
              className="set-confirm-text"
              data-testid="push-debug-token"
              style={{ wordBreak: 'break-all', userSelect: 'text' }}
            >
              {pushDebugToken ||
                'No FCM token yet (allow notifications first).'}
            </p>
          </>
        )}
        <pre
          className="set-confirm-text"
          data-testid="diag-log"
          style={{
            maxHeight: '40vh',
            overflow: 'auto',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-all',
            userSelect: 'text',
            fontSize: 11,
            textAlign: 'left',
          }}
        >
          {diagLog || 'Log is empty.'}
        </pre>
        <GameActions>
          {meterOn && (
            <GameButton
              disabled={sharingReport}
              onClick={async () => {
                setSharingReport(true)
                const r = await shareUsageReport()
                setSharingReport(false)
                if (r === 'failed') toast.push('Could not create the report')
                else if (r === 'downloaded') toast.push('Report saved')
              }}
            >
              Share usage report
            </GameButton>
          )}
          {meterOn ? (
            <GameButton
              onClick={async () => {
                await disableDataMeter()
                setMeterOn(false)
                toast.push('Data meter off')
              }}
            >
              Meter off
            </GameButton>
          ) : (
            <GameButton
              onClick={async () => {
                await enableDataMeter()
                setMeterOn(true)
                toast.push('Data meter ON')
              }}
            >
              Meter on
            </GameButton>
          )}
          <GameButton
            onClick={async () => {
              const ok = await copyText(diagLog)
              toast.push(ok ? 'Log copied' : 'Could not copy')
            }}
          >
            Copy log
          </GameButton>
          {push?.supported && pushDebugToken && (
            <GameButton
              onClick={async () => {
                const ok = await copyText(pushDebugToken)
                toast.push(ok ? 'Token copied' : 'Could not copy')
              }}
            >
              Copy
            </GameButton>
          )}
          <GameButton onClick={() => setPushDebugOpen(false)}>Close</GameButton>
        </GameActions>
      </GameModal>

      <GameModal
        open={blockedOpen}
        onClose={() => setBlockedOpen(false)}
        tone="info"
        title="Blocked players"
      >
        {blockedIds.length === 0 ? (
          <p className="set-confirm-text">You have not blocked anyone.</p>
        ) : (
          <ul className="set-blocked-list">
            {blockedIds.map((id) => (
              <li key={id} className="set-blocked-item">
                <span>{blockedMap[id]?.name || 'Player'}</span>
                <GameButton
                  size="sm"
                  variant="neutral"
                  onClick={async () => {
                    if (!(await unblockPlayer(id))) {
                      toast.push("Couldn't unblock - check your connection")
                    }
                  }}
                >
                  Unblock
                </GameButton>
              </li>
            ))}
          </ul>
        )}
        <GameActions>
          <GameButton onClick={() => setBlockedOpen(false)}>Close</GameButton>
        </GameActions>
      </GameModal>

      <GameModal
        open={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        tone="danger"
        title="Log out?"
      >
        <p className="set-confirm-text">
          You&apos;ll return to the sign-in screen.
        </p>
        <GameActions>
          <GameButton variant="neutral" onClick={() => setConfirmLogout(false)}>
            Stay
          </GameButton>
          <GameButton
            variant="danger"
            data-testid="logout-confirm"
            onClick={() => {
              setConfirmLogout(false)
              onLogout()
            }}
          >
            Log out
          </GameButton>
        </GameActions>
      </GameModal>
    </div>
  )
}
