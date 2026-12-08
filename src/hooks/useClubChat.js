import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import {
  deleteClubChatMessage,
  getClubChatMessages,
  sendClubChatMessage,
} from '../api/clubChat'
import { ApiError } from '../api/client'
import { clubChatReducer, initialChatState } from '../utils/clubChat'

// Club chat state, owned high up (GamePage) so socket messages are kept - and
// counted as unread - while no chat is on screen. Any number of <ClubChat>
// views can be mounted: each calls `attach()`, and the chat counts as "open"
// while at least one is attached.
//
// status: 'idle' (never loaded) | 'loading' | 'ready' | 'error' | 'no-club'
export function useClubChat(userId, enabled) {
  const [state, dispatch] = useReducer(clubChatReducer, initialChatState)
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState(null)
  const [unread, setUnread] = useState(0)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState(null)
  const openCount = useRef(0)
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
    setUnread(0)
    return undefined
  }, [enabled, userId])

  // A chat view appeared: it's read, and (re)load the latest page.
  const attach = useCallback(() => {
    openCount.current += 1
    setUnread(0)
    load()
    return () => {
      openCount.current -= 1
    }
  }, [load])

  // useGameSocket onClubChat
  const handleSocketEvent = useCallback(
    (event) => {
      if (!enabled || !event) return
      if (event.type === 'MESSAGE' && event.message) {
        dispatch({ type: 'added', message: event.message })
        const mine = String(event.message.senderId) === String(userId)
        if (!mine && openCount.current === 0) setUnread((n) => n + 1)
      } else if (event.type === 'DELETED' && event.messageId != null) {
        dispatch({ type: 'deleted', id: event.messageId })
      }
    },
    [enabled, userId]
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
    reload: load,
    send,
    remove,
    handleSocketEvent,
    handleReconnect,
  }
}
