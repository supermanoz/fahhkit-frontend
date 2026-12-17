// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

const stomp = vi.hoisted(() => ({ clients: [] }))
vi.mock('@stomp/stompjs', () => ({
  Client: class {
    constructor() {
      this.connected = false
      this.subs = []
      stomp.clients.push(this)
    }
    activate() {}
    deactivate() {
      return Promise.resolve()
    }
    subscribe(dest, cb) {
      const sub = { dest, cb, unsubscribe: vi.fn() }
      this.subs.push(sub)
      return sub
    }
    connect() {
      this.connected = true
      this.onConnect()
    }
  },
}))
vi.mock('../api/client', () => ({ getActiveApiBaseUrl: () => 'http://x' }))

import { useGameSocket } from './useGameSocket'

const client = () => stomp.clients[stomp.clients.length - 1]
const raidSubs = (c) => c.subs.filter((s) => s.dest.startsWith('/all/raid/'))

beforeEach(() => {
  stomp.clients.length = 0
})

describe('useGameSocket raid topic', () => {
  it('no raid id: no raid subscription at all', () => {
    renderHook(() => useGameSocket('u1', {}))
    client().connect()
    expect(raidSubs(client())).toHaveLength(0)
  })

  it('subscribes once connected and hands pushes to onRaid with the event id', () => {
    const onRaid = vi.fn()
    renderHook(() => useGameSocket('u1', { onRaid, raidEventId: 'e1' }))
    client().connect()
    const [sub] = raidSubs(client())
    expect(sub.dest).toBe('/all/raid/e1')
    sub.cb({ body: JSON.stringify({ currentScore: 10, targetScore: 50 }) })
    expect(onRaid).toHaveBeenCalledWith({
      currentScore: 10,
      targetScore: 50,
      eventId: 'e1',
    })
  })

  it('an id that arrives later subscribes without reconnecting', () => {
    const { rerender } = renderHook(
      ({ id }) => useGameSocket('u1', { raidEventId: id }),
      {
        initialProps: { id: null },
      }
    )
    client().connect()
    expect(raidSubs(client())).toHaveLength(0)
    rerender({ id: 'e1' })
    expect(stomp.clients).toHaveLength(1)
    expect(raidSubs(client()).map((s) => s.dest)).toEqual(['/all/raid/e1'])
  })

  it('swapping the raid swaps only that subscription', () => {
    const { rerender } = renderHook(
      ({ id }) => useGameSocket('u1', { raidEventId: id }),
      {
        initialProps: { id: 'e1' },
      }
    )
    client().connect()
    const first = raidSubs(client())[0]
    rerender({ id: 'e2' })
    expect(first.unsubscribe).toHaveBeenCalled()
    expect(raidSubs(client()).map((s) => s.dest)).toEqual([
      '/all/raid/e1',
      '/all/raid/e2',
    ])
    expect(stomp.clients).toHaveLength(1)
  })

  it('dropping the id unsubscribes; a malformed push is ignored', () => {
    const onRaid = vi.fn()
    const { rerender } = renderHook(
      ({ id }) => useGameSocket('u1', { onRaid, raidEventId: id }),
      { initialProps: { id: 'e1' } }
    )
    client().connect()
    const sub = raidSubs(client())[0]
    sub.cb({ body: 'not json' })
    expect(onRaid).not.toHaveBeenCalled()
    rerender({ id: null })
    expect(sub.unsubscribe).toHaveBeenCalled()
  })

  it('a reconnect subscribes the raid again', () => {
    renderHook(() => useGameSocket('u1', { raidEventId: 'e1' }))
    client().connect()
    client().connect() // the broker dropped us and the client reconnected
    expect(raidSubs(client())).toHaveLength(2)
  })
})
