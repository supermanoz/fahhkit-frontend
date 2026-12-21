import { useEffect, useRef } from 'react'
import { Client } from '@stomp/stompjs'
import { getActiveApiBaseUrl } from '../api/client'
import { raidTopic } from '../api/raid'
import { isAppActive, onAppActivityChange } from '../utils/appActivity'

const RECONNECT_BASE_MS = 2000
const RECONNECT_MAX_MS = 30000
// A connection must last this long before the backoff resets.
const STABLE_AFTER_MS = 30_000
// Catch-up refetches (handlers.onConnect) at most this often.
const ONCONNECT_MIN_GAP_MS = 30_000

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
// onPvp(eventName, challengeOrQueueEntry), onClubChat(event), onRaid(live) -
// { currentScore, targetScore, defeated, defeatedAt } of the raid named by
// `handlers.raidEventId`, onConnect() - fires on every (re)connect, so a screen can
// refetch what it missed } - all optional. Read through a
// ref so passing fresh inline functions each render doesn't reconnect.
//
// `handlers.raidEventId` (optional, not a callback): the boss raid to follow on
// /all/raid/{eventId}. Null = no raid topic at all. Changing it only swaps that
// one subscription: the socket and every other topic stay up.
export function useGameSocket(userId, handlers) {
  const handlersRef = useRef(handlers)
  handlersRef.current = handlers
  const raidEventId = handlers?.raidEventId ?? null
  const raidEventIdRef = useRef(raidEventId)
  raidEventIdRef.current = raidEventId
  const syncRaidRef = useRef(() => {})

  useEffect(() => {
    if (!userId) return
    const client = new Client({
      brokerURL: toWebSocketUrl(getActiveApiBaseUrl()),
      reconnectDelay: RECONNECT_BASE_MS,
      heartbeatIncoming: 10000,
      heartbeatOutgoing: 10000,
      debug: () => {},
    })

    // The raid topic: at most one, kept in step with raidEventIdRef.
    let raidSub = null
    const syncRaid = () => {
      const id = raidEventIdRef.current
      if (raidSub && raidSub.id === id) return
      raidSub?.sub.unsubscribe()
      raidSub = null
      if (!id || !client.connected) return
      raidSub = {
        id,
        sub: client.subscribe(raidTopic(id), (message) => {
          const payload = parse(message)
          if (payload)
            handlersRef.current?.onRaid?.({ ...payload, eventId: id })
        }),
      }
    }
    syncRaidRef.current = syncRaid

    let stableTimer = null
    let lastOnConnectAt = 0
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
      raidSub = null // a new connection starts with no subscriptions
      syncRaid()
      // Reset the backoff only once the connection has proven stable: a socket
      // that connects and drops again at once must keep backing off (and not
      // refetch everything on every flap).
      clearTimeout(stableTimer)
      stableTimer = setTimeout(() => {
        client.reconnectDelay = RECONNECT_BASE_MS
      }, STABLE_AFTER_MS)
      const now = Date.now()
      const refetch = now - lastOnConnectAt >= ONCONNECT_MIN_GAP_MS
      if (refetch) lastOnConnectAt = now
      if (refetch) handlersRef.current?.onConnect?.()
    }

    // Exponential backoff between reconnect attempts (reset on connect).
    client.onWebSocketClose = () => {
      clearTimeout(stableTimer)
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
      clearTimeout(stableTimer)
      offActivity()
      window.removeEventListener('online', onOnline)
      syncRaidRef.current = () => {}
      client.deactivate()
    }
  }, [userId])

  useEffect(() => {
    syncRaidRef.current()
  }, [raidEventId])
}
