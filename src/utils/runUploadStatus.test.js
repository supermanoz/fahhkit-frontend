import { describe, expect, it } from 'vitest'
import { uploadReasonLine, uploadStatusLabel } from './runUploadStatus'

const w = (error, attempts = 1) => ({ status: 'waiting', attempts, error })

describe('uploadStatusLabel', () => {
  it('says "Uploading…" while trying, "Waiting for internet" only when offline', () => {
    expect(uploadStatusLabel(w(null, 0))).toBe('Uploading…')
    expect(uploadStatusLabel(w(null, 0), { online: false })).toBe(
      'Waiting for internet'
    )
    expect(uploadStatusLabel(w({ status: 0, kind: 'offline' }, 0))).toBe(
      'Waiting for internet'
    )
    expect(uploadStatusLabel(w({ status: 0, kind: 'timeout' }))).toBe(
      'Uploading…'
    )
    expect(uploadStatusLabel(w({ status: 503 }, 3))).toBe('Not uploaded yet')
    expect(uploadStatusLabel(w({ status: 401 }))).toBe('Waiting for sign-in')
    expect(uploadStatusLabel({ status: 'failed', error: {} })).toBe(
      "Couldn't upload"
    )
  })
})

describe('uploadReasonLine', () => {
  it.each([
    [{ status: 503, bytes: 3_800_000 }, 'Server error 503 · 3.6 MB · 1 try'],
    [{ status: 413 }, 'Server error 413 (too large) · 1 try'],
    [
      { status: 0, kind: 'timeout', timeoutMs: 120_000 },
      'Timeout after 120 s · 1 try',
    ],
    [
      { status: 0, kind: 'network', bytes: 2048 },
      'Connection failed · 2 KB · 1 try',
    ],
  ])('%j -> %s', (error, line) => {
    expect(uploadReasonLine(w(error))).toBe(line)
  })
  it('nothing for a plain offline wait', () => {
    expect(uploadReasonLine(w({ status: 0, kind: 'offline' }, 0))).toBeNull()
    expect(uploadReasonLine(w(null, 0))).toBeNull()
  })
  it('a rejection shows status, code and message', () => {
    expect(
      uploadReasonLine({
        status: 'failed',
        error: { status: 400, errorCode: 'RUN_TOO_OLD', message: 'Too old' },
      })
    ).toBe('Rejected (400 RUN_TOO_OLD): Too old')
  })
})
