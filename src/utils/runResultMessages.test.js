import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import {
  PERMANENT_UPLOAD_CODES,
  RUN_ACTION,
  describeBatchItem,
  describeFailed,
  describeOfflineQueued,
  describeProcessing,
  describeRetryLater,
  describeRunOutcome,
  describeUploadError,
} from './runResultMessages'

const BAD_WORDS = /check back|checking|later today|no message/i
const RAW_CODE = /\b[A-Z]{3,}_[A-Z_]{2,}\b/

// Every message: title + why + todo (or an explicit wait), no raw code outside
// `details`, no "check back later", a way out.
function expectFriendly(m, { terminal = true } = {}) {
  for (const f of [m.title, m.why, m.todo]) {
    expect(f, JSON.stringify(m)).toBeTruthy()
    expect(f).not.toMatch(RAW_CODE)
  }
  expect(`${m.title} ${m.why} ${m.todo}`).not.toMatch(BAD_WORDS)
  if (terminal) expect(m.actions.length).toBeGreaterThan(0)
}

describe('describeRunOutcome (scoring, READY)', () => {
  it('SUCCESS: territory claimed', () => {
    const m = describeRunOutcome({ outcome: 'SUCCESS' })
    expect(m.title).toBe('Territory claimed!')
    expect(m.tone).toBe('success')
    expectFriendly(m)
  })
  it('SUCCESS_NO_CAPTURE: held by a stronger score, run harder', () => {
    const m = describeRunOutcome({ outcome: 'SUCCESS_NO_CAPTURE' })
    expect(m.why).toMatch(/stronger score/)
    expect(m.todo).toMatch(/harder|bigger/)
    expectFriendly(m)
  })
  it.each([
    ['NOT_ENOUGH_POINTS', /Not enough points/, /GPS/],
    ['LOOP_NOT_CLOSED', /from the start/, /25 m/],
    ['AREA_TOO_SMALL', /0\.0020 km²/, /bigger loop/],
    ['INVALID_GEOMETRY_AFTER_REPAIR', /crossed itself/, /simple loop/],
  ])('LOOP_NOT_CLOSED / %s', (reason, why, todo) => {
    const m = describeRunOutcome({
      outcome: 'LOOP_NOT_CLOSED',
      rejectionReason: reason,
    })
    expect(m.why).toMatch(why)
    expect(m.todo).toMatch(todo)
    expect(m.details).toBe(reason) // the code lives only in Details
    expectFriendly(m)
  })
  it('shows the measured gap and area', () => {
    expect(
      describeRunOutcome({
        outcome: 'LOOP_NOT_CLOSED',
        rejectionReason: 'LOOP_NOT_CLOSED',
        loopClosureGapMeters: 63.4,
      }).why
    ).toMatch(/63 m/)
    expect(
      describeRunOutcome({
        outcome: 'LOOP_NOT_CLOSED',
        rejectionReason: 'AREA_TOO_SMALL',
        enclosedAreaSqMeters: 800,
      }).why
    ).toMatch(/0\.0008 km²/)
  })
  it('AREA_TOO_SMALL carries the real numbers for the meter', () => {
    const m = describeRunOutcome({
      outcome: 'LOOP_NOT_CLOSED',
      rejectionReason: 'AREA_TOO_SMALL',
      enclosedAreaSqMeters: 800,
    })
    expect(m.meter.gotSqMeters).toBe(800)
    expect(m.meter.neededSqMeters).toBeGreaterThan(800)
    // No measured area -> no meter (the card falls back to the sentence).
    expect(
      describeRunOutcome({
        outcome: 'LOOP_NOT_CLOSED',
        rejectionReason: 'AREA_TOO_SMALL',
      }).meter
    ).toBeNull()
  })
  it('CHEAT_DETECTED: not accusing', () => {
    const m = describeRunOutcome({ outcome: 'CHEAT_DETECTED' })
    expect(m.title).toBe("Run couldn't be counted")
    expect(m.why).toMatch(/vehicle|GPS/)
    expect(m.todo).toMatch(/open sky/)
    expect(`${m.title}${m.why}${m.todo}`).not.toMatch(/cheat/i)
    expectFriendly(m)
  })
  it.each([
    ['training', /Training/],
    ['raid', /Raid/],
    ['club_war', /Club war/],
  ])('NON_TERRITORY_SCORED by mode: %s', (mode, title) => {
    const m = describeRunOutcome({ outcome: 'NON_TERRITORY_SCORED' }, { mode })
    expect(m.title).toMatch(title)
    expectFriendly(m)
  })
  it('TERRITORY_NOT_ROLLED_OUT keeps the rollout request', () => {
    const m = describeRunOutcome({ outcome: 'TERRITORY_NOT_ROLLED_OUT' })
    expect(m.title).toMatch(/not live in your area/i)
    expect(m.isRolloutRejection).toBe(true)
    expectFriendly(m)
  })
  it('LATE_NO_TERRITORY: over 7 days, XP and score only', () => {
    const m = describeRunOutcome({ outcome: 'LATE_NO_TERRITORY' })
    expect(m.why).toBe(
      'Uploaded too late to claim territory (over 7 days). You still earned XP and score.'
    )
    expect(JSON.stringify(m)).not.toMatch(/48|loop|checking/i)
    expectFriendly(m)
  })
  it('never shows the backend message', () => {
    const m = describeRunOutcome({
      outcome: 'LOOP_NOT_CLOSED',
      rejectionReason: 'LOOP_NOT_CLOSED',
      message: 'java.lang.NullPointerException at X',
    })
    expect(JSON.stringify(m)).not.toMatch(/NullPointer/)
  })
  it.each([[undefined], [{}], [{ outcome: 'BRAND_NEW_OUTCOME' }]])(
    'unknown outcome %j gets a friendly fallback',
    (b) => {
      const m = describeRunOutcome(b)
      expect(m.kind).toBe('UNKNOWN_OUTCOME')
      expectFriendly(m)
    }
  )
})

describe('waiting and failed states', () => {
  it('PROCESSING: scoring, no buttons yet', () => {
    const m = describeProcessing()
    expect(m.title).toBe('Scoring your run…')
    expect(m.actions).toEqual([])
  })
  it('slow PROCESSING: saved, we will notify, OK', () => {
    const m = describeProcessing({ slow: true })
    expect(m.title).toBe('Taking longer than usual')
    expect(m.why).toMatch(/saved/)
    expect(m.todo).toMatch(/notify/)
    expect(m.actions).toEqual([RUN_ACTION.OK])
    expectFriendly(m)
  })
  it('FAILED: support (and Retry only when an endpoint exists)', () => {
    const m = describeFailed()
    expect(m.title).toBe("Couldn't score this run")
    expect(m.actions).toEqual([RUN_ACTION.SUPPORT, RUN_ACTION.OK])
    expect(describeFailed({ canRetry: true }).actions).toContain(
      RUN_ACTION.RETRY
    )
    expectFriendly(m)
  })
  it('offline queued shows the count', () => {
    expect(describeOfflineQueued({ queued: 1 }).why).toMatch(/1 run waiting/)
    expect(describeOfflineQueued({ queued: 3 }).why).toMatch(/3 runs waiting/)
    expectFriendly(describeOfflineQueued())
  })
  it('RETRY: no signal, we keep the run', () => {
    const m = describeRetryLater()
    expect(m.title).toMatch(/No signal/)
    expect(m.todo).toMatch(/retry automatically/)
    expectFriendly(m)
  })
})

describe('describeUploadError (by errorCode)', () => {
  it.each([
    ['EMPTY_POINTS', /too weak/i, false],
    ['NO_ACCURATE_POINTS', /too weak/i, false],
    ['RUN_TOO_OLD', /too old/i, false],
    ['RUN_TIME_IN_FUTURE', /clock/i, true],
    ['RUN_TIMES_INCONSISTENT', /clock/i, true],
    ['RUN_POINT_TIMES_INVALID', /clock/i, true],
    ['RUN_TOO_MANY_POINTS', /too long/i, false],
    ['RUN_ALREADY_EXISTS', /already/i, false],
    ['INVALID_RUN_MODE', /can't upload/i, false],
    ['EVENT_NOT_ACTIVE', /event/i, false],
    ['EVENT_ENDED', /event/i, false],
    ['EVENT_NOT_JOINED', /event/i, false],
    ['TEMPORARILY_BUSY', /busy/i, true],
  ])('%s', (code, title, retryable) => {
    const m = describeUploadError(new ApiError('DEV TEXT', 400, code))
    expect(m.title).toMatch(title)
    expect(m.retryable).toBe(retryable)
    expect(m.details).toBe(code)
    expect(m.actions).toContain(RUN_ACTION.OK)
    expect(JSON.stringify([m.title, m.why, m.todo])).not.toMatch(/DEV TEXT/)
    expectFriendly(m)
  })
  it('RUN_TOO_OLD names the day limit', () => {
    expect(describeUploadError('RUN_TOO_OLD').why).toMatch(/14 days/)
  })
  it('expired auth keeps the run and offers a retry', () => {
    const m = describeUploadError(new ApiError('x', 401))
    expect(m.kind).toBe('AUTH_EXPIRED')
    expect(m.actions).toContain(RUN_ACTION.RETRY)
    expectFriendly(m)
  })
  it('no connection is the offline-queued message', () => {
    expect(describeUploadError(new ApiError('x', 0)).kind).toBe(
      'OFFLINE_QUEUED'
    )
  })
  it('a server error (5xx) can be retried', () => {
    const m = describeUploadError(new ApiError('x', 503))
    expect(m.retryable).toBe(true)
    expectFriendly(m)
  })
  it.each([[new ApiError('Weird dev text', 400, 'NEW_CODE')], [null], [{}]])(
    'unknown code %# gets the generic fallback',
    (e) => {
      const m = describeUploadError(e)
      expect(m.kind).toBe('UNKNOWN_UPLOAD_ERROR')
      expect(m.actions).toEqual([
        RUN_ACTION.RETRY,
        RUN_ACTION.DISCARD,
        RUN_ACTION.OK,
      ])
      expect(JSON.stringify([m.title, m.why, m.todo])).not.toMatch(/Weird/)
      expectFriendly(m)
    }
  )
  it('does not read prototype keys as codes', () => {
    expect(describeUploadError('constructor').kind).toBe('UNKNOWN_UPLOAD_ERROR')
  })
})

describe('describeBatchItem (OK / FAILED / RETRY)', () => {
  it('RETRY keeps the run', () => {
    expect(describeBatchItem({ status: 'RETRY' }).kind).toBe('RETRY')
  })
  it('FAILED uses the reason by code', () => {
    expect(
      describeBatchItem({ status: 'FAILED', errorCode: 'RUN_TOO_OLD' }).kind
    ).toBe('RUN_TOO_OLD')
  })
  it('OK uses the scoring outcome', () => {
    expect(describeBatchItem({ status: 'OK', outcome: 'SUCCESS' }).kind).toBe(
      'SUCCESS'
    )
  })
  it('unknown status falls back', () => {
    expectFriendly(describeBatchItem({ status: 'WAT' }))
  })
})

describe('raid upload codes', () => {
  it.each([
    'EVENT_TYPE_NOT_RUN_LOGGABLE',
    'PAID_REGISTRATION_REQUIRED',
    'EVENT_NON_EXISTENT',
  ])('%s has plain wording, never offers Discard, is permanent', (code) => {
    const m = describeUploadError({ errorCode: code })
    expect(m.title).toBeTruthy()
    expect(m.actions).not.toContain(RUN_ACTION.DISCARD)
    expect(m.actions).not.toContain(RUN_ACTION.RETRY)
    expect(PERMANENT_UPLOAD_CODES.has(code)).toBe(true)
    expect(`${m.title} ${m.why} ${m.todo}`).not.toContain(code)
  })
  it('RUN_ALREADY_EXISTS reads as already saved', () => {
    expect(describeUploadError({ errorCode: 'RUN_ALREADY_EXISTS' }).title).toBe(
      'Already logged'
    )
  })
})
