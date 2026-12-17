// Replays a raw GPS trace (the "Share raw trace" JSON, see src/utils/rawTrace.js)
// through the REAL distance pipeline: the tracker's accuracy / throttle / wobble
// gates, the vehicle detector, createDistanceFilter and createLivePace.
//
//   npx vite-node scripts/replayRun.mjs <trace.json> [--json] [--set key=value ...]
//
// --set overrides a DISTANCE_FILTER_CONFIG key (e.g. --set maxSpeedMs=7) to
// compare tunings on the same trace. Traces from scripts/synthTrace.mjs carry a
// `truthMeters` field so the error can be printed.
//
// Keep the PIPELINE section in step with src/hooks/useRunTracker.js's
// watchPosition callback - it is a deliberate mirror of it.
import { readFileSync } from 'node:fs'
import { createDistanceFilter } from '../src/utils/distanceFilter.js'
import { createLivePace } from '../src/utils/livePace.js'
import { createRunCurve } from '../src/utils/runCurve.js'
import { isGpsWobble, MAX_CONSECUTIVE_WOBBLE_DROPS } from '../src/utils/gpsQuality.js'
import {
  createVehicleDetector,
  validDeviceSpeed,
  VehicleState,
} from '../src/utils/vehicleDetection.js'
import { MAX_ACCEPTABLE_ACCURACY_METERS } from '../src/utils/run.js'
import { LIVE_REFRESH_MS } from '../src/constants/livePace.js'

const MIN_POINT_INTERVAL_MS = 1000 // = useRunTracker.js

export function replay(trace, overrides = {}) {
  const fixes = trace.fixes // delivery order
  const filter = createDistanceFilter(overrides)
  const detector = createVehicleDetector({ hasMotionSensing: false })
  const pace = createLivePace()
  const metrics = createRunCurve()
  const drops = {}
  const drop = (k) => (drops[k] = (drops[k] || 0) + 1)

  let points = []
  let distance = 0
  let wobbleDrops = 0
  let firstSeen = null
  let nextPublish = null
  const paceSamples = []

  for (const f of fixes) {
    // ---- PIPELINE (mirror of useRunTracker.js) ----
    const accuracy = f.acc
    if (trace.startedAt != null && f.ts < trace.startedAt - 5000) {
      drop('stale')
      continue
    }
    if (accuracy != null && accuracy > MAX_ACCEPTABLE_ACCURACY_METERS) {
      filter.noteRejectedFix(accuracy)
      drop('accuracy')
      continue
    }
    const point = {
      lat: f.lat,
      lng: f.lng,
      accuracy: accuracy ?? null,
      timestamp: f.ts,
      speed: validDeviceSpeed(f.speed),
    }
    const previous = points[points.length - 1]
    if (!previous) {
      if (firstSeen == null) firstSeen = point.timestamp
      if ((accuracy ?? 0) > 10 && point.timestamp - firstSeen < 8000) {
        drop('first-fix-hold')
        continue
      }
    }
    if (previous && point.timestamp - previous.timestamp < MIN_POINT_INTERVAL_MS) {
      drop('throttle')
      continue
    }
    if (
      previous &&
      wobbleDrops < MAX_CONSECUTIVE_WOBBLE_DROPS &&
      isGpsWobble(previous, point)
    ) {
      wobbleDrops += 1
      drop('wobble')
      continue
    }
    wobbleDrops = 0
    points.push(point)
    const filterFix = {
      lat: point.lat,
      lng: point.lng,
      timestamp: point.timestamp,
      accuracy: point.accuracy,
      speed: point.speed,
    }
    if (!previous) {
      filter.process(filterFix)
    } else {
      const result = detector.addGpsPoint({
        lat: point.lat,
        lng: point.lng,
        timestamp: point.timestamp,
        accuracy: point.accuracy,
        speedMps: point.speed,
      })
      const segment = result.segment
      // The filter sees EVERY accepted fix; the detector only excludes.
      const credited = filter.process(filterFix, {
        secondsSinceStep: detector.secondsSinceStep(point.timestamp),
      }).meters
      if (segment ? !segment.excluded : result.state !== VehicleState.DISCARDED)
        distance += credited
    }
    metrics.observe(point.timestamp, distance)
    pace.addPoint(point.timestamp, distance)
    // ---- END PIPELINE ----

    if (nextPublish == null) nextPublish = point.timestamp + LIVE_REFRESH_MS
    while (point.timestamp >= nextPublish) {
      const p = pace.read(nextPublish)
      if (p != null) paceSamples.push(p)
      nextPublish += LIVE_REFRESH_MS
    }
  }

  // stop(): credit the smoothed path's trailing lag once.
  if (detector.getState() === VehicleState.RUNNING) {
    distance += filter.flushTail()
    if (points.length) metrics.observe(points[points.length - 1].timestamp, distance)
  }
  const splits = metrics.splits()
  const splitSumM = splits.reduce((s, x) => s + x.meters, 0)
  const first = points[0]?.timestamp
  const last = points[points.length - 1]?.timestamp
  const wallSeconds = first != null ? (last - first) / 1000 : 0
  const avgPace = distance > 0 ? wallSeconds / 60 / (distance / 1000) : null
  paceSamples.sort((a, b) => a - b)
  return {
    fixesIn: fixes.length,
    accepted: points.length,
    drops,
    filter: filter.getStats(),
    distanceMeters: Math.round(distance),
    wallSeconds: Math.round(wallSeconds),
    avgPaceMinKm: avgPace,
    movingSeconds: Math.round(metrics.movingSeconds()),
    movingPaceMinKm: metrics.avgPaceMinPerKm(),
    splits: splits.map((x) => ({ km: x.index, meters: Math.round(x.meters), pace: x.paceMinPerKm })),
    splitsSumMinusTotalM: splitSumM - distance,
    livePaceMedian: paceSamples.length
      ? paceSamples[Math.floor(paceSamples.length / 2)]
      : null,
  }
}

const fmtPace = (p) =>
  p == null
    ? '--'
    : `${Math.floor(p)}:${String(Math.round((p % 1) * 60)).padStart(2, '0')} /km`

// ---- CLI ----
// (vite-node does not put the script path in argv, so key on the trace file.)
if (process.argv.some((a) => a.endsWith('.json'))) {
  const args = process.argv.slice(2)
  const file = args.find((a) => !a.startsWith('--') && !a.includes('='))
  if (!file) {
    console.error('usage: vite-node scripts/replayRun.mjs <trace.json> [--json] [--set k=v]')
    process.exit(1)
  }
  const overrides = {}
  args.forEach((a, i) => {
    if (a === '--set' && args[i + 1]) {
      const [k, v] = args[i + 1].split('=')
      overrides[k] = Number(v)
    }
  })
  const trace = JSON.parse(readFileSync(file, 'utf8'))
  const r = replay(trace, overrides)
  if (args.includes('--json')) {
    console.log(JSON.stringify(r, null, 1))
  } else {
    const truth = trace.truthMeters
    console.log(`fixes in        ${r.fixesIn}  (accepted ${r.accepted})`)
    console.log(`dropped         ${JSON.stringify(r.drops)}  drift=${r.filter.driftDrops}`)
    console.log(
      `distance        ${r.distanceMeters} m` +
        (truth ? `   truth ${Math.round(truth)} m   error ${(((r.distanceMeters - truth) / truth) * 100).toFixed(1)}%` : '') +
        `   raw path ${Math.round(r.filter.rawMeters)} m`
    )
    console.log(`avg pace (wall) ${fmtPace(r.avgPaceMinKm)}  (over ${r.wallSeconds}s wall)`)
    console.log(`avg pace (move) ${fmtPace(r.movingPaceMinKm)}  (moving ${r.movingSeconds}s)`)
    console.log(`splits          ${r.splits.map((x) => `${x.km}:${x.meters}m@${fmtPace(x.pace)}`).join('  ')}   sum-total=${r.splitsSumMinusTotalM.toFixed(6)} m`)
    if (trace.truthPaceMinKm) console.log(`truth pace      ${fmtPace(trace.truthPaceMinKm)}`)
    console.log(`live pace med.  ${fmtPace(r.livePaceMedian)}`)
    if (trace.recordedDistanceMeters != null || trace.distanceMeters != null)
      console.log(`app recorded    ${Math.round(trace.recordedDistanceMeters ?? trace.distanceMeters)} m`)
  }
}
