import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import { describeLoadError, logLoadFailure } from './loadError'

describe('describeLoadError', () => {
  it('offline / timeout (status 0): connection text, retryable', () => {
    const e = describeLoadError(new ApiError('x', 0))
    expect(e.message).toBe('Check your connection and try again.')
    expect(e.retryable).toBe(true)
  })
  it.each([403, 404])('%i: not available, no retry', (s) => {
    const e = describeLoadError(new ApiError('x', s))
    expect(e.message).toBe("This profile isn't available.")
    expect(e.retryable).toBe(false)
  })
  it.each([500, 502, 503])('%i: server error, retryable', (s) => {
    const e = describeLoadError(new ApiError('x', s))
    expect(e.message).toBe('Something went wrong. Try again.')
    expect(e.retryable).toBe(true)
  })
})

describe('logLoadFailure', () => {
  afterEach(() => vi.restoreAllMocks())
  it('logs method, url and status (debug on in tests via DEV)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    logLoadFailure('GET', '/v1/territory/profile/u1', new ApiError('x', 403))
    expect(warn.mock.calls[0][0]).toContain('GET /v1/territory/profile/u1')
    expect(warn.mock.calls[0][0]).toContain('status=403')
  })
})
