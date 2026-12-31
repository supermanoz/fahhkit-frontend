// @vitest-environment jsdom
// A 30 km run (~11k points) through the real payload builder, compaction and
// upload, with only the network faked.
import { Blob as NodeBlob, Buffer } from 'node:buffer'
import { gunzipSync } from 'node:zlib'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const postJsonBody = vi.hoisted(() => vi.fn())
vi.mock('./client', async (importOriginal) => ({
  ...(await importOriginal()),
  postJsonBody,
}))
vi.mock('../utils/crashLog', () => ({ logEvent: vi.fn() }))
import { ApiError } from './client'
import { __resetGzipForTests, createRun, runUploadTimeoutMs } from './runs'
import { buildRunPayload } from '../utils/runPayload'
import { COMPACT_BUDGET_BYTES, pathLengthM } from '../utils/runPayloadCompact'

const T0 = Date.parse('2026-01-01T06:00:00Z')
const POINTS = 11_000
// 30 km with a few metres of GPS wobble, so thinning costs distance.
const points = Array.from({ length: POINTS }, (_, i) => ({
  lat: 27.7 + (i * 2.73) / 110_574,
  lng: 85.3 + ((i % 2 ? 1.6 : -1.6) + 40 * Math.sin(i / 90)) / 98_500,
  accuracy: 6.123456,
  speed: 2.87654,
  heading: 12.3456,
  elevation: 1340.123456,
  timestamp: T0 + i * 1000,
}))
const run = buildRunPayload({
  points,
  distance: 30_000,
  duration: POINTS,
  startedAt: new Date(T0),
  endedAt: new Date(T0 + POINTS * 1000),
  clientRunId: 'run-30k',
})

const bodyOf = async (call) => {
  const [, body, headers] = postJsonBody.mock.calls[call]
  if (!headers['Content-Encoding']) return JSON.parse(body)
  const bytes = Buffer.from(await body.arrayBuffer())
  return JSON.parse(gunzipSync(bytes).toString())
}

beforeEach(() => {
  __resetGzipForTests()
  postJsonBody.mockReset().mockResolvedValue({ id: 'r1' })
  // jsdom's Blob has no stream(); the browser's (and Node's) does.
  vi.stubGlobal('Blob', NodeBlob)
})

describe('30 km upload', () => {
  it('keeps every point locally and sends a gzip body within budget', async () => {
    expect(run.points).toHaveLength(POINTS)
    await createRun(run)
    const [, gz, headers, opts] = postJsonBody.mock.calls[0]
    expect(headers['Content-Encoding']).toBe('gzip')
    expect(gz.size).toBeLessThan(COMPACT_BUDGET_BYTES / 2)
    expect(opts.timeoutMs).toBe(runUploadTimeoutMs(gz.size))
    const sent = await bodyOf(0)
    expect(JSON.stringify(sent.points).length).toBeLessThanOrEqual(
      COMPACT_BUDGET_BYTES
    )
    expect(sent.points[0].timestamp).toBe(T0)
    expect(sent.points.at(-1).timestamp).toBe(points.at(-1).timestamp)
    expect(sent.distance).toBe(30_000)
    expect(run.points).toHaveLength(POINTS)
  })

  it.each([415, 400, 413])(
    'a %i for the gzip body is retried once as plain JSON',
    async (status) => {
      postJsonBody.mockRejectedValueOnce(new ApiError('no', status))
      await createRun(run)
      expect(postJsonBody).toHaveBeenCalledTimes(2)
      expect(postJsonBody.mock.calls[1][2]).not.toHaveProperty(
        'Content-Encoding'
      )
      // Remembered: the next run goes straight to plain JSON.
      await createRun(run)
      expect(postJsonBody.mock.calls[2][2]).not.toHaveProperty(
        'Content-Encoding'
      )
    }
  )

  it('a 413 is retried with about half the points', async () => {
    const tooLarge = () => new ApiError('too large', 413)
    postJsonBody
      .mockRejectedValueOnce(tooLarge()) // gzip
      .mockRejectedValueOnce(tooLarge()) // plain
    await createRun(run)
    expect(postJsonBody).toHaveBeenCalledTimes(3)
    const full = await bodyOf(1)
    const thinned = await bodyOf(2)
    expect(thinned.points.length).toBeLessThan(full.points.length * 0.6)
    expect(pathLengthM(thinned.points)).toBeGreaterThan(20_000)
  })

  it('gives up after the retries and reports the 413', async () => {
    postJsonBody.mockRejectedValue(new ApiError('too large', 413))
    await expect(createRun(run)).rejects.toMatchObject({
      status: 413,
      bytes: expect.any(Number),
    })
    expect(postJsonBody.mock.calls.length).toBeLessThanOrEqual(6)
  })

  it.each([
    ['timeout', new ApiError('x', 0, null, 'timeout')],
    ['http', new ApiError('x', 503)],
  ])('%s is not retried here', async (kind, error) => {
    postJsonBody.mockRejectedValueOnce(error)
    await expect(createRun(run)).rejects.toMatchObject({ kind })
    expect(postJsonBody).toHaveBeenCalledTimes(1)
  })
})
