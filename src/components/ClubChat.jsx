/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { AvatarWithBorder } from '../avatarBorders'
import { GameActions, GameModal } from '../game/ui/GameModal'
import { CLUB_CHAT_MAX_LENGTH } from '../api/clubChat'
import { ApiError, resolveFileUrl } from '../api/client'
import {
  canDeleteChatMessage,
  chatRelativeTime,
  withDayDividers,
} from '../utils/clubChat'
import { getDisplayName } from '../utils/playerName'
import { ClubError } from './ClubStates'
import GameButton from './ui/GameButton'
import { IconTrash } from './GameIcons'
import { BlockDialog, ReportDialog } from './ReportBlock'
import { REPORT_TARGETS } from '../api/ugc'
import { useBlockedMap, withoutBlocked } from '../utils/blockedUsers'
import './ClubChat.css'

const COUNTER_FROM = 450
const LONG_PRESS_MS = 450
// Within this many px of the bottom still counts as "at the bottom".
const BOTTOM_SLACK = 48
// Only the newest INITIAL_WINDOW messages are in the DOM; scrolling to the top
// reveals PAGE_STEP more. (The backend has no paging: it keeps and returns the
// newest 50 per club, so this is a client-side window over that.)
const INITIAL_WINDOW = 30
const PAGE_STEP = 30
const TOP_SLACK = 80

// The club's group chat: bubbles (mine right-aligned, in the accent colour),
// day dividers, a composer, tap / long-press a bubble to delete it. All the
// state lives in useClubChat (GamePage) - this only renders it.
//   chat    the useClubChat() result; falsy = not in a club -> renders nothing
//   myRole  'LEADER' | 'CO_LEADER' | 'MEMBER' - leaders may delete anyone's
//   onViewProfile  optional; tapping a sender's avatar / name opens their
//                  player profile (same shape ClubPanel's member rows pass)
export default function ClubChat({
  chat,
  myRole,
  className = '',
  onViewProfile,
}) {
  const { attach, setAtBottom } = chat || {}
  useEffect(() => (attach ? attach() : undefined), [attach])

  const listRef = useRef(null)
  const stickRef = useRef(true)
  const prevLastId = useRef(null)
  const [pending, setPending] = useState(0) // new messages while scrolled up
  const [windowSize, setWindowSize] = useState(INITIAL_WINDOW)
  const restoreRef = useRef(null) // scrollHeight before older messages render
  const [now, setNow] = useState(() => Date.now())
  const [draft, setDraft] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [confirm, setConfirm] = useState(null) // the message to delete
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState(null)
  const pressTimer = useRef(null)
  const longPressed = useRef(false)

  const blockedMap = useBlockedMap()
  // Messages from players I blocked are never shown.
  const messages = useMemo(
    () => withoutBlocked(chat?.messages ?? [], blockedMap),
    [chat?.messages, blockedMap]
  )
  const [reportTarget, setReportTarget] = useState(null)
  const [blockTarget, setBlockTarget] = useState(null)
  const shown = useMemo(
    () => messages.slice(-windowSize),
    [messages, windowSize]
  )
  const hasOlder = messages.length > shown.length
  const items = useMemo(() => withDayDividers(shown), [shown])
  const userId = chat?.userId
  const status = chat?.status

  // Keep the relative times fresh.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(id)
  }, [])

  const scrollToBottom = useCallback(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
    stickRef.current = true
    setPending(0)
    setAtBottom?.(true)
  }, [setAtBottom])

  // Follow new messages unless the reader scrolled up (my own always follow).
  const lastMessage = messages.at(-1)
  const lastId = lastMessage?.id ?? null
  useLayoutEffect(() => {
    if (lastId == null) {
      prevLastId.current = null
      return
    }
    const first = prevLastId.current == null
    const mine = String(lastMessage.senderId) === String(userId)
    if (first || mine || stickRef.current) {
      scrollToBottom()
    } else if (prevLastId.current !== lastId) {
      setPending((n) => n + 1)
    }
    prevLastId.current = lastId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastId])

  // First paint of a loaded list (the list element only exists once ready).
  useLayoutEffect(() => {
    if (status === 'ready') scrollToBottom()
  }, [status, scrollToBottom])

  function onScroll() {
    const el = listRef.current
    if (!el) return
    const atBottom =
      el.scrollHeight - el.scrollTop - el.clientHeight <= BOTTOM_SLACK
    stickRef.current = atBottom
    setAtBottom?.(atBottom)
    if (atBottom) setPending(0)
    if (el.scrollTop <= TOP_SLACK && hasOlder && !restoreRef.current) {
      restoreRef.current = el.scrollHeight - el.scrollTop
      setWindowSize((n) => n + PAGE_STEP)
    }
  }

  // On-screen keyboard: size the chat sheet to the VISIBLE viewport so the
  // composer rides above the keyboard, keep the newest message in view, and
  // restore everything when the keyboard closes. (Android's WebView resizes
  // itself; iOS only shrinks visualViewport.)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return undefined
    const root = document.documentElement
    let lastH = vv.height
    const sync = () => {
      root.style.setProperty('--cchat-vh', `${Math.round(vv.height)}px`)
      root.style.setProperty('--cchat-top', `${Math.round(vv.offsetTop)}px`)
      root.classList.toggle(
        'cchat-kb-open',
        window.innerHeight - vv.height > 120
      )
      if (vv.height !== lastH) {
        lastH = vv.height
        if (stickRef.current) requestAnimationFrame(scrollToBottom)
      }
    }
    sync()
    vv.addEventListener('resize', sync)
    vv.addEventListener('scroll', sync)
    return () => {
      vv.removeEventListener('resize', sync)
      vv.removeEventListener('scroll', sync)
      root.style.removeProperty('--cchat-vh')
      root.style.removeProperty('--cchat-top')
      root.classList.remove('cchat-kb-open')
    }
  }, [scrollToBottom])

  // Older messages were prepended: keep the reader on the same message.
  useLayoutEffect(() => {
    const el = listRef.current
    const before = restoreRef.current
    if (el && before != null) el.scrollTop = el.scrollHeight - before
    restoreRef.current = null
  }, [windowSize])

  if (!chat || status === 'no-club') return null

  const text = draft
  const empty = text.trim().length === 0
  const canSend = !empty && !chat.sending && text.length <= CLUB_CHAT_MAX_LENGTH

  async function submit() {
    if (!canSend) return
    const ok = await chat.send(text)
    if (ok) {
      setDraft('')
      stickRef.current = true
    }
  }

  function onKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }

  function pressStart(message) {
    longPressed.current = false
    clearTimeout(pressTimer.current)
    pressTimer.current = setTimeout(() => {
      longPressed.current = true
      setSelectedId(message.id)
    }, LONG_PRESS_MS)
  }
  function pressEnd() {
    clearTimeout(pressTimer.current)
  }
  function tap(message) {
    if (longPressed.current) {
      longPressed.current = false
      return
    }
    setSelectedId((id) =>
      String(id) === String(message.id) ? null : message.id
    )
  }

  async function confirmDelete() {
    if (!confirm) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await chat.remove(confirm.id)
      setConfirm(null)
      setSelectedId(null)
    } catch (err) {
      setDeleteError(
        err instanceof ApiError ? err.message : 'Could not delete the message.'
      )
    } finally {
      setDeleting(false)
    }
  }

  let body
  if (status === 'error') {
    body = <ClubError message={chat.error} onRetry={chat.reload} />
  } else if (status !== 'ready') {
    body = (
      <div className="cchat-skeletons" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className={`g-skeleton cchat-sk${i % 2 ? ' is-mine' : ''}`}
          />
        ))}
      </div>
    )
  } else if (messages.length === 0) {
    body = (
      <div className="cchat-empty">
        <p className="club-state-text">
          No messages yet - say hi to your squad
        </p>
      </div>
    )
  } else {
    body = (
      <div
        className="cchat-list"
        ref={listRef}
        onScroll={onScroll}
        role="log"
        aria-live="polite"
        aria-label="Squad chat messages"
      >
        {items.map((item) => {
          if (item.divider) {
            return (
              <div key={item.key} className="cchat-day" role="separator">
                <span>{item.label}</span>
              </div>
            )
          }
          const m = item.message
          const mine = String(m.senderId) === String(userId)
          const name = getDisplayName({ nickname: m.senderNickname })
          const selected = String(selectedId) === String(m.id)
          const deletable = canDeleteChatMessage(m, userId, myRole)
          // Someone else's message can always be reported / their sender
          // blocked (App Store guideline 1.2), so it is always selectable.
          const actionable = deletable || !mine
          // A message with no sender (deleted account) has no profile to open.
          const canOpenProfile = Boolean(onViewProfile) && m.senderId != null
          const openProfile = () =>
            onViewProfile?.({
              userId: m.senderId,
              nickname: m.senderNickname,
              profilePictureUrl: m.senderProfilePictureUrl,
            })
          const avatar = (
            <AvatarWithBorder
              userId={m.senderId}
              src={resolveFileUrl(m.senderProfilePictureUrl) || undefined}
              name={name || '?'}
              size={34}
            />
          )
          return (
            <div
              key={item.key}
              className={`cchat-msg${mine ? ' is-mine' : ''}`}
              data-testid="club-chat-message"
            >
              {!mine &&
                (canOpenProfile ? (
                  <button
                    type="button"
                    className="cchat-avatar-btn"
                    aria-label={`View ${name || 'runner'}'s profile`}
                    onClick={openProfile}
                  >
                    {avatar}
                  </button>
                ) : (
                  avatar
                ))}
              <div className="cchat-col">
                {!mine &&
                  (canOpenProfile ? (
                    <button
                      type="button"
                      className="cchat-name cchat-name-btn"
                      onClick={openProfile}
                    >
                      {name || 'Runner'}
                    </button>
                  ) : (
                    <span className="cchat-name">{name || 'Runner'}</span>
                  ))}
                <button
                  type="button"
                  className={`cchat-bubble${selected ? ' is-selected' : ''}`}
                  aria-label={`${mine ? 'Your' : `${name}'s`} message`}
                  onPointerDown={() => actionable && pressStart(m)}
                  onPointerUp={pressEnd}
                  onPointerLeave={pressEnd}
                  onPointerCancel={pressEnd}
                  onContextMenu={(e) => actionable && e.preventDefault()}
                  onClick={() => actionable && tap(m)}
                >
                  {m.content}
                </button>
                <span className="cchat-time">
                  {chatRelativeTime(m.sentAt, now)}
                </span>
                {selected && !mine && (
                  <div className="cchat-safety">
                    <GameButton
                      variant="neutral"
                      size="sm"
                      onClick={() =>
                        setReportTarget({
                          type: REPORT_TARGETS.CHAT_MESSAGE,
                          id: m.id,
                          userId: m.senderId,
                          name,
                          preview: m.content,
                        })
                      }
                    >
                      Report
                    </GameButton>
                    <GameButton
                      variant="neutral"
                      size="sm"
                      onClick={() =>
                        setBlockTarget({ userId: m.senderId, name })
                      }
                    >
                      Block
                    </GameButton>
                  </div>
                )}
                {selected && deletable && (
                  <GameButton
                    variant="danger"
                    size="sm"
                    className="cchat-delete"
                    icon={<IconTrash aria-hidden="true" />}
                    onClick={() => {
                      setDeleteError(null)
                      setConfirm(m)
                    }}
                  >
                    Delete
                  </GameButton>
                )}
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <section className={`cchat ${className}`} aria-label="Squad chat">
      <div className="cchat-body">
        {body}
        {pending > 0 && (
          <button type="button" className="cchat-pill" onClick={scrollToBottom}>
            {pending === 1 ? 'New message' : `${pending} new messages`} ↓
          </button>
        )}
      </div>

      <div className="cchat-composer">
        <div className="cchat-input-wrap">
          <textarea
            className="cchat-input"
            rows={1}
            value={text}
            maxLength={CLUB_CHAT_MAX_LENGTH}
            placeholder="Message your squad"
            aria-label="Message your squad"
            enterKeyHint="send"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
          />
          {text.length >= COUNTER_FROM && (
            <span
              className={`cchat-counter${text.length >= CLUB_CHAT_MAX_LENGTH ? ' is-max' : ''}`}
              aria-live="polite"
            >
              {text.length}/{CLUB_CHAT_MAX_LENGTH}
            </span>
          )}
        </div>
        <GameButton
          variant="primary"
          size="sm"
          className="cchat-send"
          disabled={!canSend}
          loading={chat.sending}
          onClick={submit}
        >
          Send
        </GameButton>
      </div>
      {chat.sendError && (
        <p className="game-controls-hint game-controls-hint-error" role="alert">
          {chat.sendError}
        </p>
      )}

      <ReportDialog
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onDone={() => setSelectedId(null)}
      />
      <BlockDialog
        target={blockTarget}
        onClose={() => setBlockTarget(null)}
        onBlocked={() => setSelectedId(null)}
      />

      <GameModal
        open={Boolean(confirm)}
        onClose={() => !deleting && setConfirm(null)}
        tone="danger"
        title="Delete message?"
      >
        <p className="club-confirm-text">
          This removes it for everyone in the squad.
        </p>
        {confirm && <p className="cchat-confirm-quote">{confirm.content}</p>}
        {deleteError && (
          <p className="game-controls-hint game-controls-hint-error">
            {deleteError}
          </p>
        )}
        <GameActions>
          <GameButton
            variant="neutral"
            disabled={deleting}
            onClick={() => setConfirm(null)}
          >
            Keep
          </GameButton>
          <GameButton
            variant="danger"
            loading={deleting}
            onClick={confirmDelete}
          >
            Delete
          </GameButton>
        </GameActions>
      </GameModal>
    </section>
  )
}
