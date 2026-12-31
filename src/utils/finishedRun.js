// A finished run goes straight into the outbox (utils/runOutbox.js), which owns
// it until the server confirms it. The run slot (utils/run.js) only ever holds
// the run being recorded, or one that could not be queued yet.
import {
  MAX_ACTIVE_RUN_AGE_MS,
  MIN_VALID_RUN_DISTANCE_METERS,
  MIN_VALID_RUN_DURATION_SECONDS,
  computeRunDurationSeconds,
  formatDistance,
  formatDuration,
  isRunClosed,
  readMirrorRun,
  readStoredRun,
  releaseActiveRun,
  writeStoredRun,
} from './run'
import { addPending } from './raidPending'
import { buildRunMeta, buildRunPayload, buildRunSummary } from './runPayload'
import { enqueueRun, getOutboxRun } from './runOutbox'
import { clientRunIdOf } from './clientRunId'
import { isRaidRun } from './raidFight'
import { noteRaidAttack } from './raidAttackMarker'
import { isOnline } from './connectivity'
import { getUser } from '../api/client'

// Why the phone itself knows the run cannot count, or null. Such a run is never
// queued: it stays in the slot until the player confirms discarding it.
export function localShortfall(run) {
  if (!(run.distance >= MIN_VALID_RUN_DISTANCE_METERS))
    return `Only ${formatDistance(run.distance || 0)} covered; ${MIN_VALID_RUN_DISTANCE_METERS} m needed.`
  // Time on the run (pauses excluded), not moving time: a resumed run can have
  // next to no moving time over kilometres, and must never be offered up for
  // discard for that.
  const seconds = run.elapsedSeconds ?? run.duration
  if (!(seconds >= MIN_VALID_RUN_DURATION_SECONDS))
    return `Only ${formatDuration(seconds || 0)} recorded; ${MIN_VALID_RUN_DURATION_SECONDS} s needed.`
  return null
}

// -> the outbox record, or null for a too-short run. Throws if it could not be
// saved anywhere. Queuing the same run twice returns the existing record.
export async function queueFinishedRun(run, { userId, offline = !isOnline() }) {
  if (localShortfall(run)) return null
  const clientRunId = clientRunIdOf(run)
  const existing = await getOutboxRun(clientRunId)
  if (existing) return existing
  const payload = buildRunPayload({ ...run, clientRunId }, { offline })
  // A live-event run (web /runs/track) stays linked to its event.
  if (!run.isRaid && run.eventId) payload.eventId = run.eventId
  if (isRaidRun(run)) {
    noteRaidAttack(userId, run.eventId, run.startedAt)
    addPending(userId, {
      id: clientRunId,
      eventId: run.eventId,
      distanceMeters: run.distance,
      movingSeconds: run.duration,
    })
  }
  return enqueueRun({
    clientRunId,
    userId,
    payload,
    summary: buildRunSummary(run),
    meta: buildRunMeta({ heroId: run.heroId ?? null }),
  })
}

const lastActivityMs = (rec) => {
  const last = rec.points?.[rec.points.length - 1]?.timestamp
  const paused = rec.pausedAt ? new Date(rec.pausedAt).getTime() : null
  return Math.max(
    last ?? 0,
    paused ?? 0,
    new Date(rec.startedAt).getTime() || 0
  )
}

// An unfinished run too old to carry on with.
export const isAbandonedRun = (rec, now = Date.now()) =>
  !rec.stopped && now - lastActivityMs(rec) > MAX_ACTIVE_RUN_AGE_MS

// A stored record as the run object the queue takes. An unfinished one ends at
// its last recorded activity.
export function runFromStored(rec) {
  const startedAt = new Date(rec.startedAt)
  const endedAt = new Date(rec.endedAt ?? lastActivityMs(rec))
  const elapsed = computeRunDurationSeconds(
    startedAt.getTime(),
    endedAt.getTime(),
    rec.pausedMs || 0
  )
  const moving = rec.movingMs ? Math.round(rec.movingMs / 1000) : elapsed
  return {
    ...rec,
    points: rec.points ?? [],
    distance: rec.distance || 0,
    duration: rec.duration ?? Math.min(moving, elapsed),
    elapsedSeconds: rec.elapsedSeconds ?? elapsed,
    startedAt,
    endedAt,
  }
}

const worthKeeping = (rec) =>
  Boolean(rec?.startedAt) && (rec.isIndoor || rec.points?.length > 0)

// The run the tracker is recording right now: never taken from under it.
let liveRunId = null
export function setLiveRun(clientRunId) {
  liveRunId = clientRunId
}

let migrating = null

// App start and login (also the update from the single-slot versions): every
// stored run that is finished, abandoned or another account's moves into the
// outbox under its owner. The signed-in player's recent unfinished run stays
// in the slot to be resumed.
export function migrateStoredRuns() {
  migrating ??= migrate().finally(() => {
    migrating = null
  })
  return migrating
}

async function migrate() {
  const current = getUser()?.id ?? null
  const local = readStoredRun()
  const mirror = await readMirrorRun()
  const found = new Map()
  // One run can be in both: take the finished / longer copy (a full
  // localStorage leaves an older partial one behind).
  for (const rec of [local, mirror]) {
    if (!rec?.startedAt) continue
    const id = clientRunIdOf(rec)
    const held = found.get(id)
    const better =
      !held ||
      (rec.stopped && !held.stopped) ||
      (rec.stopped === held.stopped &&
        (rec.points?.length ?? 0) > (held.points?.length ?? 0))
    found.set(id, {
      ...(better ? rec : held),
      userId: rec.userId ?? held?.userId ?? rec.mirroredForUserId ?? null,
      clientRunId: id,
    })
  }
  const localId = local?.startedAt ? clientRunIdOf(local) : null
  for (const [id, rec] of found) {
    if (id === liveRunId) continue
    try {
      if (isRunClosed(id) || (await getOutboxRun(id))) {
        await releaseActiveRun(id)
        continue
      }
      const owner = rec.userId ?? current
      if (!owner) continue
      const resumable = !rec.stopped && !isAbandonedRun(rec)
      // Signed out with a recent run: they may sign back in and carry on.
      if (resumable && !current) continue
      const slotFree = !localId || localId === id
      if (resumable && owner === current && slotFree) {
        const { mirroredForUserId, ...run } = rec
        void mirroredForUserId
        writeStoredRun(run)
        continue
      }
      if (worthKeeping(rec)) {
        const stored = runFromStored(rec)
        if (localShortfall(stored)) {
          // Put where the tracker finds it, so it can ask about discarding.
          if (owner === current && slotFree && localId !== id)
            writeStoredRun({ ...rec, mirroredForUserId: undefined })
          continue
        }
        await queueFinishedRun(stored, { userId: owner })
      }
      await releaseActiveRun(id)
    } catch (e) {
      // Left where it is; tried again at the next start / login.
      console.warn('[run] could not queue a stored run', e)
    }
  }
}
