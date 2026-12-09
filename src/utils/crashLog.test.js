// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  CRASH_LOG_KEY,
  CRASH_LOG_MAX,
  logEvent,
  readCrashLog,
  scrub,
} from './crashLog'

describe('crashLog', () => {
  beforeEach(() => localStorage.clear())

  it('keeps only the last 100 lines and persists them', () => {
    for (let i = 0; i < 150; i++) logEvent('t', `line ${i}`)
    const lines = readCrashLog()
    expect(lines).toHaveLength(CRASH_LOG_MAX)
    expect(lines.at(-1)).toContain('line 149')
    expect(JSON.parse(localStorage.getItem(CRASH_LOG_KEY))).toHaveLength(
      CRASH_LOG_MAX
    )
  })

  it('never stores tokens or query strings', () => {
    expect(scrub('Bearer abc.def https://x.io/a?token=1')).toBe(
      'Bearer <redacted> https://x.io/a'
    )
    expect(scrub('eyJhbGciOi.eyJzdWIi.sig')).toBe('<jwt>')
  })
})
