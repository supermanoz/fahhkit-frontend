import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import {
  deleteClubChatMessage,
  getClubChatMessages,
  sendClubChatMessage,
} from '../api/clubChat'
import { ApiError } from '../api/client'
import { clubChatReducer, initialChatState } from '../utils/clubChat'
import {
  countUnread,
  newestMessageId,
  readLastSeen,
  writeLastSeen,
} from '../utils/clubChatUnread'
import { useAppActive } from './useAppActive'

// Club chat state, owned high up (GamePage) so socket messages are kept - and
// counted as unread - while no chat is on screen. Any number of <ClubChat>
// views can be mounted: each calls `attach()`, and the chat counts as "open"
// while at least one is attached.
//
// status: 'idle' (never loaded) | 'loading' | 'ready' | 'error' | 'no-club'
// clubKey: a stable id for the player's club (its lastSeen is stored under it).
export function useClubChat(userId, enabled, clubKey = null) {
  const [state, dispatch] = useReducer(clubChatReducer, initialChatState)
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState(null)
  const [lastSeen, setLastSeen] = useState(null)
  const [openViews, setOpenViews] = useState(0)
  // Whether the open chat is scrolled to the newest message. Messages only
  // count as read while the reader can actually see them.
  const [atBottom, setAtBottom] = useState(true)
  const appActive = useAppActive()
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState(null)
  const loadedRef = useRef(false)
  const reqRef = useRef(0)

  const load = useCallback(async () => {
    const req = ++reqRef.current
    if (!loadedRef.current) setStatus('loading')
    setError(null)
    try {
      const page = await getClubChatMessages()
      if (req !== reqRef.current) return
      dispatch({ type: 'loaded', messages: Array.isArray(page) ? page : [] })
      loadedRef.current = true
      setStatus('ready')
    } catch (err) {
      if (req !== reqRef.current) return
      // The backend answers 403/404 when the caller isn't in a club.
      if (
        err instanceof ApiError &&
        (err.status === 403 || err.status === 404)
      ) {
        setStatus('no-club')
        return
      }
      if (!loadedRef.current) setStatus('error')
      setError(
        err instanceof ApiError ? err.message : 'Could not load the chat.'
      )
    }
  }, [])

  // Left the club / signed out: forget everything.
  useEffect(() => {
    if (enabled && userId) return undefined
    reqRef.current++
    loadedRef.current = false
    dispatch({ type: 'reset' })
    setStatus('idle')
    setError(null)
    setLastSeen(null)
    return undefined
  }, [enabled, userId])

  // The stored "last seen" follows the club.
  useEffect(() => {
    setLastSeen(enabled && userId ? readLastSeen(clubKey) : null)
  }, [enabled, userId, clubKey])

  // Fetch the history once on app / club load so the badge is right before the
  // chat is ever opened.
  useEffect(() => {
    if (enabled && userId && !loadedRef.current) load()
  }, [enabled, userId, clubKey, load])

  // Back from background: the socket may have been suspended, so refetch the
  // latest page to fill any gap (merged by id, so nothing duplicates).
  const wasActiveRef = useRef(appActive)
  useEffect(() => {
    const returned = appActive && !wasActiveRef.current
    wasActiveRef.current = appActive
    if (returned && enabled && userId && loadedRef.current) load()
  }, [appActive, enabled, userId, load])

  const chatOpen = openViews > 0 && appActive
  const visible = chatOpen && atBottom

  // Safety net under the socket (which can be blocked by origin rules or
  // suspended by the OS): poll while the chat is on screen, and slowly for the
  // badge otherwise. Paused in the background; merged by id so nothing doubles.
  useEffect(() => {
    if (!enabled || !userId || !appActive || status !== 'ready')
      return undefined
    const id = setInterval(load, chatOpen ? 4000 : 30000)
    return () => clearInterval(id)
  }, [enabled, userId, appActive, status, chatOpen, load])
  const newestId = newestMessageId(state.messages)

  // Mark seen: while the chat is open and visible, everything is read, and a
  // message arriving meanwhile is marked at once. With no stored baseline
  // (first run for this club) the existing history counts as already seen.
  useEffect(() => {
    if (status !== 'ready') return
    if (newestId == null) {
      // Empty chat: anything that arrives later is new.
      if (lastSeen == null) setLastSeen(0)
      return
    }
    if (!visible && lastSeen != null) return
    if (lastSeen != null && newestId <= lastSeen) return
    setLastSeen(newestId)
    writeLastSeen(clubKey, newestId)
  }, [status, visible, newestId, lastSeen, clubKey])

  const unread = visible ? 0 : countUnread(state.messages, lastSeen, userId)

  // A chat view appeared: it's read, and (re)load the latest page.
  const attach = useCallback(() => {
    setOpenViews((n) => n + 1)
    setAtBottom(true)
    load()
    return () => setOpenViews((n) => n - 1)
  }, [load])

  // useGameSocket onClubChat
  const handleSocketEvent = useCallback(
    (event) => {
      if (!enabled || !event) return
      if (event.type === 'MESSAGE' && event.message) {
        dispatch({ type: 'added', message: event.message })
      } else if (event.type === 'DELETED' && event.messageId != null) {
        dispatch({ type: 'deleted', id: event.messageId })
      }
    },
    [enabled]
  )

  // useGameSocket onConnect: after a drop, whatever was missed is refetched.
  // Only once something has been loaded - the first connect has nothing to
  // catch up on, and a never-opened chat loads when it opens.
  const handleReconnect = useCallback(() => {
    if (enabled && loadedRef.current) load()
  }, [enabled, load])

  const send = useCallback(async (content) => {
    const text = content.trim()
    if (!text) return false
    setSending(true)
    setSendError(null)
    try {
      const saved = await sendClubChatMessage(text)
      if (saved?.id != null) dispatch({ type: 'added', message: saved })
      return true
    } catch (err) {
      setSendError(
        err instanceof ApiError ? err.message : 'Could not send. Try again.'
      )
      return false
    } finally {
      setSending(false)
    }
  }, [])

  // Throws on failure so the confirm dialog can show the reason.
  const remove = useCallback(async (id) => {
    await deleteClubChatMessage(id)
    dispatch({ type: 'deleted', id })
  }, [])

  return {
    messages: state.messages,
    status,
    error,
    unread,
    sending,
    sendError,
    userId,
    attach,
    setAtBottom,
    reload: load,
    send,
    remove,
    handleSocketEvent,
    handleReconnect,
  }
}
