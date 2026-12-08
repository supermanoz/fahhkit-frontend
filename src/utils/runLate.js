// Run age rules (backend):
//  - upload accepted up to run.max-submission-age-days (14) after the run
//    ends; older is refused outright (RUN_TOO_OLD);
//  - territory only if uploaded within territory.late-max-age-days (7); a
//    later upload still earns XP and the pace/effort score but never claims
//    or takes territory (outcome LATE_NO_TERRITORY);
//  - run.late flag after 30 min (server-side only).
// THE one place these numbers live - every message, warning and banner reads
// them from here.
export const LATE_TERRITORY_DAYS = 7
export const MAX_SUBMISSION_AGE_DAYS = 14
// A queued run this old gets the "Upload soon" nudge (1 day before it dies).
export const UPLOAD_SOON_DAYS = MAX_SUBMISSION_AGE_DAYS - 1

const HOUR_MS = 3600 * 1000
const DAY_MS = 24 * HOUR_MS
export const LATE_TERRITORY_HOURS = LATE_TERRITORY_DAYS * 24

export function runAgeHours(endedAt, now = Date.now()) {
  const t = new Date(endedAt).getTime()
  if (!Number.isFinite(t)) return 0
  return Math.max(0, (now - t) / HOUR_MS)
}

// Would a territory run that ended at `endedAt` be too late for territory if
// it were uploaded `now`?
export function isLateForTerritory(endedAt, now = Date.now()) {
  return runAgeHours(endedAt, now) >= LATE_TERRITORY_HOURS
}

// Hours left before a queued territory run stops being able to claim
// territory; 0 once it is already too late.
export function hoursLeftForTerritory(endedAt, now = Date.now()) {
  return Math.max(0, LATE_TERRITORY_HOURS - runAgeHours(endedAt, now))
}

// Close to the upload deadline: the server will refuse it soon.
export function isUploadSoon(endedAt, now = Date.now()) {
  return runAgeHours(endedAt, now) >= UPLOAD_SOON_DAYS * 24
}

export const LATE_TERRITORY_COPY = Object.freeze({
  title: 'Uploaded too late for territory ⏰',
  message: `Uploaded too late to claim territory (over ${LATE_TERRITORY_DAYS} days). You still earned XP and score.`,
  queuedWarning: `Upload within ${LATE_TERRITORY_DAYS} days to still claim territory`,
  uploadSoon: `Upload soon - runs older than ${MAX_SUBMISSION_AGE_DAYS} days can't be saved`,
})

// Upload deadline for a queued run: the server refuses a run older than
// run.max-submission-age-days (RUN_TOO_OLD).
export const expiresAtMs = (endedAt) =>
  new Date(endedAt).getTime() + MAX_SUBMISSION_AGE_DAYS * DAY_MS

export function daysLeftToUpload(endedAt, now = Date.now()) {
  const t = expiresAtMs(endedAt)
  if (!Number.isFinite(t)) return null
  return Math.max(0, Math.ceil((t - now) / DAY_MS))
}

// "20 min" / "5 h" / "3 days" - how old a queued run is.
export function formatRunAge(endedAt, now = Date.now()) {
  const h = runAgeHours(endedAt, now)
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`
  if (h < 48) return `${Math.floor(h)} h`
  return `${Math.floor(h / 24)} days`
}
