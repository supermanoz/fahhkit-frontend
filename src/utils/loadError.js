import { ApiError } from '../api/client'
import { DEBUG_INFO } from '../config/debugInfo'

// One mapping from a failed request to what the player reads (and whether a
// Retry makes sense). Offline/timeout (status 0) and server errors can pass on
// a second try; 403/404 never will, so no Retry for them.
export function describeLoadError(err) {
  const status = err instanceof ApiError ? err.status : 0
  if (status === 403 || status === 404) {
    return {
      kind: 'unavailable',
      status,
      message: "This profile isn't available.",
      retryable: false,
    }
  }
  if (status === 0 || !(err instanceof ApiError)) {
    return {
      kind: 'offline',
      status: 0,
      message: 'Check your connection and try again.',
      retryable: true,
    }
  }
  return {
    kind: 'server',
    status,
    message: 'Something went wrong. Try again.',
    retryable: true,
  }
}

// Debug builds only (vite dev or VITE_DEBUG_INFO=1): which request failed.
export function logLoadFailure(method, path, err) {
  if (!DEBUG_INFO) return
  console.warn(
    `[load] ${method} ${path} failed: status=${err?.status ?? '?'}`,
    `errorCode=${err?.errorCode ?? '-'}`,
    err?.message
  )
}
