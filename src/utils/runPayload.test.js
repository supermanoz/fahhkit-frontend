import { describe, expect, it } from 'vitest'
import {
  MAX_RUN_POINTS,
  POINT_TIME_SLACK_MS,
  backendRunModeOf,
  buildRunPayload,
  pointsWithinRun,
  thinPoints,
} from './runPayload'

const base = {
  points: [{ lat: 1, lng: 2, timestamp: 1 }],
  distance: 1200,
  duration: 400,
  startedAt: new Date('2025-01-01T10:00:00Z'),
  endedAt: new Date('2025-01-01T10:07:00Z'),
  clientRunId: 'run-1',
}

describe('buildRunPayload mode', () => {
  it('Training sends mode TRAINING', () => {
    expect(buildRunPayload({ ...base, isTraining: true }).mode).toBe('TRAINING')
  })
  it('Conquer sends NO mode (unchanged body; the server derives it)', () => {
    const body = buildRunPayload(base)
    expect(body.mode).toBeUndefined()
    expect(JSON.parse(JSON.stringify(body))).not.toHaveProperty('mode')
  })
  it('PvP / Club War never send TRAINING, even with a stale training flag', () => {
    expect(
      backendRunModeOf({ isTraining: true, challengeId: 'c' })
    ).toBeUndefined()
    expect(
      backendRunModeOf({ isTraining: true, clubWarId: 'w' })
    ).toBeUndefined()
    expect(buildRunPayload({ ...base, challengeId: 'c' }).mode).toBeUndefined()
  })
  it('keeps the rest of the body (ids, points, idempotency key)', () => {
    const body = buildRunPayload({ ...base, isTraining: true })
    expect(body).toMatchObject({
      eventId: null,
      distance: 1200,
      duration: 400,
      clientRunId: 'run-1',
    })
    expect(body.points).toHaveLength(1)
  })
})

describe('buildRunPayload backend fields (offline / steps / elevation)', () => {
  const outdoorPoints = [
    { lat: 27.7, lng: 85.3, timestamp: 1000, accuracy: 6, elevation: 1300.5 },
    {
      lat: 27.7001,
      lng: 85.3001,
      timestamp: 2000,
      accuracy: 7,
      elevation: null,
    },
  ]
  it('outdoor Training: mode TRAINING, points keep per-point elevation (null when unknown)', () => {
    const body = buildRunPayload({
      ...base,
      isTraining: true,
      points: outdoorPoints,
      stepCount: 900,
    })
    expect(body.mode).toBe('TRAINING')
    expect(body.points.map((p) => p.elevation)).toEqual([1300.5, null])
    expect(body.steps).toBe(900)
    // Never linked to a PvP / territory id.
    expect(body.challengeId).toBeUndefined()
    expect(body.clubWarId).toBeUndefined()
    expect(body.eventId).toBeNull()
  })
  it('indoor Training with no GPS: empty points are sent as [] (the server allows it for TRAINING)', () => {
    const body = buildRunPayload({
      ...base,
      isTraining: true,
      points: undefined,
      distance: 0,
    })
    expect(body.points).toEqual([])
    expect(body.mode).toBe('TRAINING')
  })
  it.each([[null], [undefined], [0], [NaN], ['x']])(
    'steps %s is left out - never a fake 0',
    (steps) => {
      const body = buildRunPayload({ ...base, stepCount: steps })
      expect(body.steps).toBeUndefined()
      expect(JSON.parse(JSON.stringify(body))).not.toHaveProperty('steps')
    }
  )
  it('sends time-zone-safe epoch times next to the local strings', () => {
    const body = buildRunPayload(base)
    expect(body.startedAtEpochMs).toBe(Date.parse('2025-01-01T10:00:00Z'))
    expect(body.endedAtEpochMs).toBe(Date.parse('2025-01-01T10:07:00Z'))
    expect(typeof body.startedAt).toBe('string')
  })
  it('works from the ISO strings a saved run stores', () => {
    const body = buildRunPayload({
      ...base,
      startedAt: '2025-01-01T10:00:00.000Z',
      endedAt: '2025-01-01T10:07:00.000Z',
    })
    expect(body.endedAtEpochMs).toBe(Date.parse('2025-01-01T10:07:00Z'))
  })
  it('offline is false online and true when queued; platform is one the server accepts', () => {
    expect(buildRunPayload(base).offline).toBe(false)
    expect(buildRunPayload(base, { offline: true }).offline).toBe(true)
    expect(['ios', 'android', 'web']).toContain(buildRunPayload(base).platform)
  })
  it('the idempotency key is the same on every rebuild (retries never create a second run)', () => {
    const a = buildRunPayload(base, { offline: true })
    const b = buildRunPayload(base)
    expect(a.clientRunId).toBe('run-1')
    expect(b.clientRunId).toBe(a.clientRunId)
  })
})

describe('buildRunPayload - indoor (treadmill) Training', () => {
  const indoor = {
    ...base,
    points: [],
    isTraining: true,
    isIndoor: true,
    distance: 5000,
    duration: 1800,
    stepCount: 4500,
    stepsSource: 'pedometer',
    distanceSource: 'manual',
  }
  it('is a TRAINING run with NO points (the one case the server allows)', () => {
    const body = buildRunPayload(indoor)
    expect(body.mode).toBe('TRAINING')
    expect(body.points).toEqual([])
    expect(body).toMatchObject({
      distance: 5000,
      duration: 1800,
      clientRunId: 'run-1',
      eventId: null,
      steps: 4500,
      stepsSource: 'pedometer',
      indoor: true,
      distanceSource: 'manual',
    })
    expect(body.challengeId).toBeUndefined()
    expect(body.clubWarId).toBeUndefined()
  })
  it('steps are left out (not 0) when there is no reliable source', () => {
    const body = JSON.parse(
      JSON.stringify(
        buildRunPayload({ ...indoor, stepCount: null, stepsSource: null })
      )
    )
    expect(body).not.toHaveProperty('steps')
    expect(body).not.toHaveProperty('stepsSource')
  })
  it('an outdoor run carries no indoor fields', () => {
    const body = JSON.parse(JSON.stringify(buildRunPayload(base)))
    expect(body).not.toHaveProperty('indoor')
    expect(body).not.toHaveProperty('distanceSource')
  })
})

describe('20000-point cap', () => {
  const pts = (n, t0 = Date.parse('2025-01-01T10:00:00Z')) =>
    Array.from({ length: n }, (_, i) => ({
      lat: i,
      lng: i,
      timestamp: t0 + i * 10,
    }))

  it('leaves a normal run untouched', () => {
    const p = pts(500)
    expect(thinPoints(p)).toBe(p)
  })
  it('thins to the limit, keeping start, end and order', () => {
    const p = pts(MAX_RUN_POINTS * 3 + 1)
    const out = thinPoints(p)
    expect(out).toHaveLength(MAX_RUN_POINTS)
    expect(out[0]).toBe(p[0])
    expect(out.at(-1)).toBe(p.at(-1))
    for (let i = 1; i < out.length; i++)
      expect(out[i].timestamp).toBeGreaterThan(out[i - 1].timestamp)
  })
  it('buildRunPayload never sends more than the server accepts', () => {
    const run = { ...base, points: pts(45000) }
    run.startedAt = new Date(run.points[0].timestamp)
    run.endedAt = new Date(run.points.at(-1).timestamp)
    const body = buildRunPayload(run)
    expect(body.points.length).toBeLessThanOrEqual(20000)
    expect(body.points[0].timestamp).toBe(run.points[0].timestamp)
    expect(body.points.at(-1).timestamp).toBe(run.points.at(-1).timestamp)
  })
  it('drops points stamped outside the run (5 min slack), keeps the rest', () => {
    const start = Date.parse('2025-01-01T10:00:00Z')
    const end = start + 600_000
    const p = [
      { lat: 0, lng: 0, timestamp: start - POINT_TIME_SLACK_MS - 1 },
      { lat: 1, lng: 1, timestamp: start },
      { lat: 2, lng: 2, timestamp: end },
      { lat: 3, lng: 3, timestamp: end + POINT_TIME_SLACK_MS + 1 },
    ]
    expect(pointsWithinRun(p, start, end).map((x) => x.lat)).toEqual([1, 2])
  })
  it('never empties a run: if everything is off, the original is sent', () => {
    const p = [
      { lat: 0, lng: 0, timestamp: 1 },
      { lat: 1, lng: 1, timestamp: 2 },
    ]
    expect(pointsWithinRun(p, 9e12, 9e12 + 1)).toBe(p)
  })
})

describe('buildRunPayload raid run', () => {
  const raidRun = { ...base, isRaid: true, eventId: 'evt-1' }
  it('is logged against the raid event and never sends a mode', () => {
    const body = buildRunPayload(raidRun)
    expect(body.eventId).toBe('evt-1')
    expect(body.mode).toBeUndefined()
    expect(JSON.parse(JSON.stringify(body))).not.toHaveProperty('mode')
  })
  it('an offline-queued raid run still carries the event', () => {
    expect(buildRunPayload(raidRun, { offline: true }).eventId).toBe('evt-1')
  })
  it('a raid flag without an event, or an event without the flag, sends none', () => {
    expect(buildRunPayload({ ...base, isRaid: true }).eventId).toBeNull()
    expect(buildRunPayload({ ...base, eventId: 'evt-1' }).eventId).toBeNull()
  })
  it('the queue summary names the raid event and its mode', async () => {
    const { buildRunSummary } = await import('./runPayload')
    const s = buildRunSummary(raidRun)
    expect(s.eventId).toBe('evt-1')
    expect(s.mode).toBe('raid')
    expect(buildRunSummary(base).eventId).toBeNull()
  })
})
