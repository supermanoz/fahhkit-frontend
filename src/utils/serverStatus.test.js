// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  FAILURES_TO_DOWN,
  RECOVERED_EVENT,
  RETRY_FIRST_MS,
  RETRY_MAX_MS,
  __resetForTests,
  __setFetchForTests,
  getServerStatus,
  reportApiFailure,
  reportApiResponse,
  retryDelayMs,
  setHealthUrlProvider,
  setRunActive,
  start,
} from './serverStatus'

const res = (status) => Promise.resolve({ status })
const health = (data, status = 200) =>
  Promise.resolve({
    status,
    ok: status < 300,
    json: async () => ({ status, data }),
  })
const netFail = () => Promise.reject(new TypeError('Failed to fetch'))
const flush = () => vi.advanceTimersByTimeAsync(0)

function setOnLine(value) {
  Object.defineProperty(navigator, 'onLine', { value, configurable: true })
}

beforeEach(() => {
  vi.useFakeTimers()
  __resetForTests()
  setOnLine(true)
  setHealthUrlProvider(() => 'https://api.test/v1/season/current')
  // Health check that says "up" unless a test overrides it.
  __setFetchForTests(() => res(200))
})
afterEach(() => {
  vi.useRealTimers()
  setOnLine(true)
})

describe('server status', () => {
  it('starts up', () => {
    expect(getServerStatus().down).toBe(false)
  })

  it.each([502, 503, 504, 520, 521, 522, 523, 524])(
    'HTTP %i x3 in a row = down (health check also failing)',
    async (status) => {
      __setFetchForTests(() => res(status))
      for (let i = 0; i < FAILURES_TO_DOWN; i++) reportApiResponse(status)
      await flush()
      expect(getServerStatus().down).toBe(true)
    }
  )

  it('3 failures in a row mark it down even if the health check is fine', () => {
    for (let i = 0; i < FAILURES_TO_DOWN; i++) reportApiFailure()
    expect(getServerStatus().down).toBe(true)
  })

  it('a failed health check marks it down right away', async () => {
    __setFetchForTests(() => res(522))
    reportApiFailure()
    await flush()
    expect(getServerStatus().down).toBe(true)
  })

  it('a network error / timeout on the health check marks it down', async () => {
    __setFetchForTests(netFail)
    reportApiFailure()
    await flush()
    expect(getServerStatus().down).toBe(true)
  })

  it('one failure with a healthy server is not downtime', async () => {
    reportApiFailure()
    await flush()
    expect(getServerStatus().down).toBe(false)
  })

  it.each([400, 401, 403, 404, 429, 500])(
    '4xx / plain %i is never downtime and resets the count',
    async (status) => {
      __setFetchForTests(() => res(status))
      reportApiResponse(503)
      reportApiResponse(503)
      reportApiResponse(status) // an answer from a live server
      reportApiResponse(503)
      reportApiResponse(503)
      await flush()
      expect(getServerStatus().down).toBe(false)
    }
  )

  it('a 404 / 401 health answer means up', async () => {
    __setFetchForTests(() => res(404))
    reportApiFailure()
    await flush()
    expect(getServerStatus().down).toBe(false)
  })

  it('airplane mode (device offline) is NOT server-down', async () => {
    setOnLine(false)
    __setFetchForTests(netFail)
    for (let i = 0; i < 5; i++) reportApiFailure()
    await flush()
    expect(getServerStatus().down).toBe(false)
  })

  it('checks the server at game start and shows down immediately', async () => {
    __setFetchForTests(() => res(522))
    start()
    await flush()
    expect(getServerStatus().down).toBe(true)
  })

  it('start while offline does not mark the server down', async () => {
    setOnLine(false)
    __setFetchForTests(netFail)
    start()
    await flush()
    expect(getServerStatus().down).toBe(false)
  })

  it('start with a healthy server stays up', async () => {
    start()
    await flush()
    expect(getServerStatus().down).toBe(false)
  })

  it('going offline while down hands over to the offline path', () => {
    start()
    for (let i = 0; i < FAILURES_TO_DOWN; i++) reportApiFailure()
    expect(getServerStatus().down).toBe(true)
    setOnLine(false)
    window.dispatchEvent(new Event('offline'))
    expect(getServerStatus().down).toBe(false)
  })

  it('retries in the background with backoff, then recovers and fires the event', async () => {
    let healthy = false
    __setFetchForTests(() => (healthy ? res(200) : res(522)))
    const recovered = vi.fn()
    window.addEventListener(RECOVERED_EVENT, recovered)
    for (let i = 0; i < FAILURES_TO_DOWN; i++) reportApiFailure()
    expect(getServerStatus().down).toBe(true)

    await vi.advanceTimersByTimeAsync(RETRY_FIRST_MS)
    expect(getServerStatus().down).toBe(true) // still 522, still down
    await vi.advanceTimersByTimeAsync(RETRY_MAX_MS)
    expect(getServerStatus().down).toBe(true)
    expect(recovered).not.toHaveBeenCalled()

    healthy = true
    await vi.advanceTimersByTimeAsync(RETRY_MAX_MS)
    expect(getServerStatus().down).toBe(false)
    expect(recovered).toHaveBeenCalledTimes(1)
    window.removeEventListener(RECOVERED_EVENT, recovered)
  })

  it('a normal API answer while down also ends it', () => {
    for (let i = 0; i < FAILURES_TO_DOWN; i++) reportApiFailure()
    expect(getServerStatus().down).toBe(true)
    reportApiResponse(200)
    expect(getServerStatus().down).toBe(false)
  })

  it('retry delay grows from 10 s and is capped at 15 s', () => {
    expect(retryDelayMs(0)).toBe(RETRY_FIRST_MS)
    expect(retryDelayMs(1)).toBeGreaterThan(RETRY_FIRST_MS)
    expect(retryDelayMs(10)).toBe(RETRY_MAX_MS)
  })

  it('tracks whether a run is in progress', () => {
    setRunActive(true)
    expect(getServerStatus().runActive).toBe(true)
    setRunActive(false)
    expect(getServerStatus().runActive).toBe(false)
  })

  it('never touches the saved session', () => {
    localStorage.setItem('fahhkit_token', 'keep-me')
    __setFetchForTests(() => res(522))
    for (let i = 0; i < 6; i++) reportApiResponse(522)
    expect(localStorage.getItem('fahhkit_token')).toBe('keep-me')
    localStorage.removeItem('fahhkit_token')
  })
})

describe('maintenance from GET /v1/health', () => {
  it('maintenance:true goes down at launch with the server message', async () => {
    __setFetchForTests(() =>
      health({ status: 'UP', maintenance: true, message: 'Back at 6 pm' })
    )
    start()
    await flush()
    expect(getServerStatus()).toMatchObject({
      down: true,
      message: 'Back at 6 pm',
    })
  })

  it('maintenance:true with no message is still down (default text)', async () => {
    __setFetchForTests(() =>
      health({ status: 'UP', maintenance: true, message: null })
    )
    start()
    await flush()
    expect(getServerStatus()).toMatchObject({ down: true, message: null })
  })

  it('maintenance:false is up; a bare non-JSON 200 is up', async () => {
    __setFetchForTests(() =>
      health({ status: 'UP', maintenance: false, message: null })
    )
    start()
    await flush()
    expect(getServerStatus().down).toBe(false)
    __resetForTests()
    setHealthUrlProvider(() => 'https://api.test/v1/health')
    __setFetchForTests(() => res(200))
    start()
    await flush()
    expect(getServerStatus().down).toBe(false)
  })

  it('a network error also asks /v1/health and shows maintenance', async () => {
    __setFetchForTests(() =>
      health({ status: 'UP', maintenance: true, message: 'Upgrading' })
    )
    reportApiFailure()
    await flush()
    expect(getServerStatus()).toMatchObject({
      down: true,
      message: 'Upgrading',
    })
  })

  it('keeps re-checking, updates the message, and lifts when it ends', async () => {
    let body = { maintenance: true, message: 'one' }
    __setFetchForTests(() => health(body))
    start()
    await flush()
    expect(getServerStatus().message).toBe('one')
    body = { maintenance: true, message: 'two' }
    await vi.advanceTimersByTimeAsync(RETRY_FIRST_MS)
    expect(getServerStatus().message).toBe('two')
    body = { maintenance: false, message: null }
    await vi.advanceTimersByTimeAsync(RETRY_MAX_MS)
    expect(getServerStatus()).toMatchObject({ down: false, message: null })
  })
})
