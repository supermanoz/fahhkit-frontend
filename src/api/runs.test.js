// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const postJsonBody = vi.hoisted(() => vi.fn(async () => ({ id: 'r1' })))
const probe = vi.hoisted(() => vi.fn(async () => true))
const logEvent = vi.hoisted(() => vi.fn())
vi.mock('./client', () => {
  class FakeApiError extends Error {
    constructor(message, status, errorCode = null, kind = null) {
      super(message)
      this.status = status
      this.errorCode = errorCode
      this.kind = kind ?? (status > 0 ? 'http' : null)
    }
  }
  return {
    ApiError: FakeApiError,
    postJson: vi.fn(),
    postJsonBody,
    getJson: vi.fn(),
    deleteJson: vi.fn(),
  }
})
vi.mock('../utils/connectivity', () => ({ probe }))
vi.mock('../utils/crashLog', () => ({ logEvent }))
import { ApiError } from './client'
import {
  RUN_UPLOAD_MAX_TIMEOUT_MS,
  RUN_UPLOAD_MIN_TIMEOUT_MS,
  createRun,
  runUploadTimeoutMs,
} from './runs'

const sentBody = (i = 0) => JSON.parse(postJsonBody.mock.calls[i][1])

beforeEach(() => {
  postJsonBody.mockReset()
  postJsonBody.mockResolvedValue({ id: 'r1' })
  probe.mockReset()
  probe.mockResolvedValue(true)
  logEvent.mockClear()
})

describe('createRun', () => {
  it('stamps clientSentAtEpochMs on every attempt, keeping the same clientRunId', async () => {
    vi.useFakeTimers()
    const data = { clientRunId: 'run-1', distance: 1 }
    vi.setSystemTime(1_000)
    await createRun(data)
    vi.setSystemTime(9_000)
    await createRun(data)
    const [a, b] = [sentBody(0), sentBody(1)]
    expect(a.clientSentAtEpochMs).toBe(1_000)
    expect(b.clientSentAtEpochMs).toBe(9_000)
    expect(a.clientRunId).toBe(b.clientRunId)
    // The stored (outbox) payload is not mutated.
    expect(data).not.toHaveProperty('clientSentAtEpochMs')
    vi.useRealTimers()
  })

  it('sends compacted points (same field names) and never touches the stored payload', async () => {
    const p = {
      lat: 27.71724531,
      lng: 85.32396059,
      accuracy: 4.98799991607666,
      timestamp: 1000,
      speed: null,
      elevation: 1340.199951171875,
      heading: 123.4,
    }
    const data = { clientRunId: 'r', points: [p, { ...p, timestamp: 2000 }] }
    await createRun(data)
    expect(sentBody().points[0]).toEqual({
      lat: 27.717245,
      lng: 85.323961,
      accuracy: 5,
      timestamp: 1000,
      elevation: 1340.2,
    })
    expect(data.points[0]).toBe(p)
    expect(p.heading).toBe(123.4)
  })

  it('uses a size-based 60-180 s timeout and no fallback resend after a timeout', async () => {
    await createRun({ clientRunId: 'r' })
    const opts = postJsonBody.mock.calls[0][3]
    expect(opts.noFallbackOnTimeout).toBe(true)
    expect(opts.timeoutMs).toBeGreaterThanOrEqual(RUN_UPLOAD_MIN_TIMEOUT_MS)
    expect(runUploadTimeoutMs(0)).toBe(RUN_UPLOAD_MIN_TIMEOUT_MS)
    expect(runUploadTimeoutMs(600_000)).toBe(160_000)
    expect(runUploadTimeoutMs(1_000_000)).toBe(RUN_UPLOAD_MAX_TIMEOUT_MS)
    expect(runUploadTimeoutMs(50_000_000)).toBe(RUN_UPLOAD_MAX_TIMEOUT_MS)
  })

  it('logs each attempt with status, kind and bytes', async () => {
    await createRun({ clientRunId: 'r' })
    postJsonBody.mockRejectedValueOnce(new ApiError('down', 503))
    await expect(createRun({ clientRunId: 'r' })).rejects.toMatchObject({
      status: 503,
      bytes: expect.any(Number),
    })
    const lines = logEvent.mock.calls.map((c) => `${c[0]} ${c[1]}`)
    expect(lines[0]).toMatch(/^upload #\d+ OK 200 \d+KB/)
    expect(lines[1]).toMatch(/^upload #\d+ FAIL status=503 kind=http \d+KB/)
  })

  it('a failure while online stays "network"; a failed probe makes it "offline"', async () => {
    postJsonBody.mockRejectedValueOnce(new ApiError('x', 0, null, 'network'))
    await expect(createRun({ clientRunId: 'r' })).rejects.toMatchObject({
      kind: 'network',
    })
    probe.mockResolvedValueOnce(false)
    postJsonBody.mockRejectedValueOnce(new ApiError('x', 0, null, 'network'))
    await expect(createRun({ clientRunId: 'r' })).rejects.toMatchObject({
      kind: 'offline',
    })
  })
})
