import { describe, expect, it } from 'vitest'
import { uploadReasonLine, uploadStatusLabel } from './runUploadStatus'

const w = (error, attempts = 1) => ({ status: 'waiting', attempts, error })

describe('uploadStatusLabel', () => {
  it('says "Waiting for internet" only when offline or never tried', () => {
    expect(uploadStatusLabel(w(null, 0))).toBe('Waiting for internet')
    expect(uploadStatusLabel(w({ status: 0, kind: 'offline' }, 0))).toBe(
      'Waiting for internet'
    )
    expect(uploadStatusLabel(w({ status: 0, kind: 'timeout' }))).toBe(
      'Retrying'
    )
    expect(uploadStatusLabel(w({ status: 0, kind: 'network' }))).toBe(
      'Retrying'
    )
    expect(uploadStatusLabel(w({ status: 503 }))).toBe('Retrying')
    expect(uploadStatusLabel(w({ status: 401 }))).toBe('Waiting for sign-in')
    expect(
      uploadStatusLabel({ status: 'failed', error: { stuck: true } })
    ).toBe('Upload stopped')
  })
})

describe('uploadReasonLine', () => {
  it.each([
    [{ status: 503, bytes: 3_800_000 }, 'Server error 503 · 3.6 MB · try 1/3'],
    [{ status: 413 }, 'Server error 413 (too large) · try 1/3'],
    [
      { status: 0, kind: 'timeout', timeoutMs: 120_000 },
      'Timeout after 120 s · try 1/3',
    ],
    [
      { status: 0, kind: 'network', bytes: 2048 },
      'Connection failed · 2 KB · try 1/3',
    ],
  ])('%j -> %s', (error, line) => {
    expect(uploadReasonLine(w(error))).toBe(line)
  })
  it('nothing for a plain offline wait', () => {
    expect(uploadReasonLine(w({ status: 0, kind: 'offline' }, 0))).toBeNull()
    expect(uploadReasonLine(w(null, 0))).toBeNull()
  })
  it('a rejection shows status, code and message; a stuck run says it gave up', () => {
    expect(
      uploadReasonLine({
        status: 'failed',
        error: { status: 400, errorCode: 'RUN_TOO_OLD', message: 'Too old' },
      })
    ).toBe('Rejected (400 RUN_TOO_OLD): Too old')
    expect(
      uploadReasonLine({
        status: 'failed',
        attempts: 3,
        error: { status: 502, stuck: true },
      })
    ).toBe('Server error 502 · gave up after 3 tries')
  })
})
