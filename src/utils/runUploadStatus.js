// What the Pending runs list says about a queued run's upload. While the
// automatic tries are still going it just says "Uploading…"; only a run that
// is really offline says "Waiting for internet", and every failure names
// itself in the reason line.
import { RUN_STATUS } from './runOutbox'
import { AUTO_TRIES_BEFORE_SYNC } from './runSync'

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return null
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

// The cause in a few words: "Server error 503", "Timeout", "Rejected: ...".
export function uploadErrorCause(error) {
  if (!error) return null
  const status = Number(error.status) || 0
  if (status === 0) {
    if (error.kind === 'timeout') {
      const s = error.timeoutMs
        ? ` after ${Math.round(error.timeoutMs / 1000)} s`
        : ''
      return `Timeout${s}`
    }
    if (error.kind === 'network') return 'Connection failed'
    if (error.kind === 'bad-response') return 'Bad server response'
    return 'No internet'
  }
  if (status === 401 || status === 403) return `Signed out (${status})`
  if (status === 408) return 'Timeout (408)'
  if (status === 413) return 'Server error 413 (too large)'
  if (status === 429) return 'Server busy (429)'
  if (status >= 500) return `Server error ${status}`
  const code = error.errorCode ? ` ${error.errorCode}` : ''
  return `Rejected (${status}${code}): ${error.serverMessage || error.message || 'no reason given'}`
}

const isOfflineError = (e) =>
  (Number(e.status) || 0) === 0 &&
  !['timeout', 'network', 'bad-response'].includes(e.kind)

// Automatic tries have failed: offer the player's Sync.
export function needsSync(r) {
  return (
    r?.status === RUN_STATUS.WAITING && r.attempts >= AUTO_TRIES_BEFORE_SYNC
  )
}

// The chip text.
export function uploadStatusLabel(r, { online = true } = {}) {
  const e = r?.error
  switch (r?.status) {
    case RUN_STATUS.UPLOADING:
      return 'Uploading…'
    case RUN_STATUS.DONE:
      return 'Done'
    case RUN_STATUS.FAILED:
      return "Couldn't upload"
    case RUN_STATUS.WAITING: {
      if (e && (e.status === 401 || e.status === 403))
        return 'Waiting for sign-in'
      if (!online || (e && isOfflineError(e))) return 'Waiting for internet'
      return needsSync(r) ? 'Not uploaded yet' : 'Uploading…'
    }
    default:
      return ''
  }
}

// The small debug line under the row: cause, request size, try count.
// null when there is nothing to explain (never tried, or simply offline).
export function uploadReasonLine(r) {
  const e = r?.error
  if (!e || r.status === RUN_STATUS.DONE) return null
  if (
    r.status === RUN_STATUS.WAITING &&
    uploadStatusLabel(r) === 'Waiting for internet'
  )
    return null
  const parts = [uploadErrorCause(e)]
  const size = formatBytes(e.bytes)
  if (size) parts.push(size)
  if (r.status === RUN_STATUS.WAITING && r.attempts > 0)
    parts.push(`${r.attempts} ${r.attempts === 1 ? 'try' : 'tries'}`)
  return parts.filter(Boolean).join(' · ')
}
