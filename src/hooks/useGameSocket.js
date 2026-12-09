import { useEffect, useRef } from 'react'
import { Client } from '@stomp/stompjs'
import { getActiveApiBaseUrl } from '../api/client'
import { isAppActive, onAppActivityChange } from '../utils/appActivity'

const RECONNECT_BASE_MS = 2000
const RECONNECT_MAX_MS = 30000

// Live pushes from the backend's STOMP broker (WebSocketBrokerConfig: raw
// WebSocket endpoint at /ws, simple broker on /all and /specific). There's no
// REST way to ask "how did my run get processed" or "did anything land in my
// inbox", so this is the only source for those - everything else in the game
// still works if the socket never connects, it just won't update live.
//
// /specific/{userId} carries three differently-shaped payloads on the one
// destination, told apart by their fields:
//   - RunScoreBreakdownResponse  → has `outcome` (+ runId)
//   - MailResponse               → has `recipientId` + `type`
//   - TerritoryEventResponse     → has `eventType`
// PvP events and club chat each get their own sub-destination instead
// (club chat: {type:'MESSAGE', message} | {type:'DELETED', messageId}).
const PVP_EVENTS = [
  'pvp-match-found',
  'pvp-queue-expired',
  'pvp-challenge-received',
  'pvp-challenge-reviewed',
  'pvp-challenge-resolved',
]

function toWebSocketUrl(apiBaseUrl) {
  return `${apiBaseUrl.replace(/\/+$/, '').replace(/^http/i, 'ws')}/ws`
}

function parse(message) {
  try {
    return JSON.parse(message.body)
  } catch {
    return null
  }
}

// A background longer than this forces a fresh socket on return.
const STALE_AFTER_BACKGROUND_MS = 60_000

// handlers: { onRunProcessed, onMail, onBroadcastMail, onTerritoryEvent,
// onPvp(eventName, challengeOrQueueEntry), onClubChat(event), onConnect() -
// fires on every (re)connect, so a screen can refetch what it missed } - all
// optional. Read through a
// ref so passing fresh inline functions each render doesn't reconnect.
export function useGameSocket(userId, handlers) {
  const handlersRef = useRef(handlers)
  handlersRef.current = handlers

  useEffect(() => {
    if (!userId) return
    const client = new Client({
      brokerURL: toWebSocketUrl(getActiveApiBaseUrl()),
      reconnectDelay: RECONNECT_BASE_MS,
      heartbeatIncoming: 10000,
      heartbeatOutgoing: 10000,
      debug: () => {},
    })

    client.onConnect = () => {
      client.subscribe(`/specific/${userId}`, (message) => {
        const payload = parse(message)
        if (!payload) return
        const h = handlersRef.current
        if ('outcome' in payload && payload.runId) {
          h?.onRunProcessed?.(payload)
        } else if (payload.recipientId && payload.type) {
          h?.onMail?.(payload)
        } else if (payload.eventType) {
          h?.onTerritoryEvent?.(payload)
        }
      })
      client.subscribe('/all/mail', (message) => {
        const payload = parse(message)
        if (payload) handlersRef.current?.onBroadcastMail?.(payload)
      })
      PVP_EVENTS.forEach((eventName) => {
        client.subscribe(`/specific/${userId}/${eventName}`, (message) => {
          const payload = parse(message)
          if (payload) handlersRef.current?.onPvp?.(eventName, payload)
        })
      })
      client.subscribe(`/specific/${userId}/club-chat`, (message) => {
        const payload = parse(message)
        if (payload) handlersRef.current?.onClubChat?.(payload)
      })
      client.reconnectDelay = RECONNECT_BASE_MS
      handlersRef.current?.onConnect?.()
    }

    // Exponential backoff between reconnect attempts (reset on connect).
    client.onWebSocketClose = () => {
      client.reconnectDelay = Math.min(
        (client.reconnectDelay || RECONNECT_BASE_MS) * 2,
        RECONNECT_MAX_MS
      )
    }

    client.activate()
    // A phone suspends the socket in the background; on return, don't wait out
    // a long backoff - reconnect (and so resubscribe) straight away.
    // After a LONG background the socket can still claim to be connected while
    // the OS has silently dropped it (heartbeats only notice ~10-20 s later),
    // so a long absence forces a fresh connection even if `connected` is true.
    let backgroundedAt = null
    const reconnectNow = () => {
      client.reconnectDelay = RECONNECT_BASE_MS
      client.deactivate().then(() => {
        if (isAppActive()) client.activate()
      })
    }
    const offActivity = onAppActivityChange((active) => {
      if (!active) {
        backgroundedAt = Date.now()
        return
      }
      const away = backgroundedAt ? Date.now() - backgroundedAt : 0
      backgroundedAt = null
      if (client.connected && away < STALE_AFTER_BACKGROUND_MS) return
      reconnectNow()
    })
    // Network came back (airplane mode off, wifi <-> cellular): don't wait out
    // a backoff.
    const onOnline = () => {
      if (!client.connected && isAppActive()) reconnectNow()
    }
    window.addEventListener('online', onOnline)
    return () => {
      offActivity()
      window.removeEventListener('online', onOnline)
      client.deactivate()
    }
  }, [userId])
}
