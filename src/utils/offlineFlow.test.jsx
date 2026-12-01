// @vitest-environment jsdom
// The whole offline story, end to end, with the real pieces (API client,
// outbox, payload builder) and only the network faked.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

vi.mock('./googleSession', () => ({ googleSignOut: vi.fn() }))

const b64 = (o) =>
  btoa(JSON.stringify(o))
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
// A token that expired 10 days ago: past the 7-day refresh grace window.
const OLD_TOKEN = `${b64({ alg: 'HS256' })}.${b64({ exp: Math.floor((Date.now() - 10 * 86400_000) / 1000) })}.sig`

let calls
beforeEach(() => {
  vi.resetModules()
  vi.stubEnv('VITE_APP_SHELL', 'true')
  vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:8080')
  vi.stubEnv('VITE_API_FALLBACK_URL', '')
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'info').mockImplementation(() => {})
  localStorage.clear()
  sessionStorage.clear()
  calls = []
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

const airplaneMode = () =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) => {
      calls.push(String(url))
      throw new TypeError('Failed to fetch')
    })
  )

describe('cold start in airplane mode', () => {
  it('opens signed in with the last cached user; token and data survive', async () => {
    airplaneMode()
    const client = await import('../api/client')
    localStorage.setItem(client.TOKEN_KEY ?? 'fahhkit_token', OLD_TOKEN)
    client.setUser({ id: 42, nickname: 'runner' })
    // The cached game data the HUD paints from.
    const { saveCachedProfile, loadCachedProfile } =
      await import('./profileCache')
    saveCachedProfile(42, { level: 7, xp: 300, fahhcoinBalance: 120 })

    const { useCurrentUser } = await import('../hooks/useCurrentUser')
    const { result } = renderHook(() => useCurrentUser())
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.isAuthed).toBe(true)
    expect(result.current.user).toMatchObject({ id: 42, nickname: 'runner' })
    expect(client.getToken()).toBe(OLD_TOKEN) // expired-offline: NOT logged out
    expect(loadCachedProfile(42).profile.level).toBe(7)
    expect(localStorage.getItem('fahhkit_last_auth_end')).toBeNull()
  })
})

describe('finish a run offline, kill the app, reconnect', () => {
  it('uploads exactly once, with the same clientRunId and the real times', async () => {
    const { __setDbForTests, createMemoryDb } = await import('./offlineDb')
    const db = createMemoryDb() // survives the "kill": it is the disk
    __setDbForTests(db)
    const { buildRunPayload, buildRunSummary } = await import('./runPayload')
    const { enqueueRun } = await import('./runOutbox')
    const startedAt = new Date('2026-03-10T08:00:00Z')
    const endedAt = new Date('2026-03-10T08:20:00Z')
    const run = {
      clientRunId: 'run-fixed-1',
      points: [
        { lat: 1, lng: 1, timestamp: startedAt.getTime() },
        { lat: 1.01, lng: 1.01, timestamp: endedAt.getTime() },
      ],
      distance: 3000,
      duration: 1200,
      startedAt,
      endedAt,
      isTraining: false,
    }
    // Finished with no connection: saved, not sent.
    await enqueueRun({
      clientRunId: 'run-fixed-1',
      userId: 42,
      payload: buildRunPayload(run, { offline: true }),
      summary: buildRunSummary(run),
    })

    // App killed and reopened: fresh modules, same disk.
    vi.resetModules()
    const disk = await import('./offlineDb')
    disk.__setDbForTests(db)
    const { flushOutbox } = await import('./runSync')
    const { listOutbox } = await import('./runOutbox')
    const sent = []
    const send = vi.fn(async (payload, id) => {
      sent.push({ payload, id })
      return { id: 900, avgPace: 6.6 }
    })

    // Still offline at first: nothing lost, nothing sent twice.
    const offlineSend = vi.fn(async () => {
      throw Object.assign(new Error('down'), { status: 0 })
    })
    await flushOutbox({ userId: 42, send: offlineSend })
    expect((await listOutbox(42))[0].status).toBe('waiting')

    // Reconnect, and hammer the sync trigger (connectivity + foreground + timer).
    await Promise.all([
      flushOutbox({ userId: 42, send }),
      flushOutbox({ userId: 42, send }),
    ])
    await flushOutbox({ userId: 42, send })

    expect(sent).toHaveLength(1)
    expect(sent[0].id).toBe('run-fixed-1')
    expect(sent[0].payload).toMatchObject({
      clientRunId: 'run-fixed-1',
      offline: true,
      startedAtEpochMs: startedAt.getTime(),
      endedAtEpochMs: endedAt.getTime(),
    })
    expect((await listOutbox(42))[0].status).toBe('done')
  })
})
