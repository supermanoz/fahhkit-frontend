// Safe client error logging: name + message + stack only, with URLs'
// query strings and anything token-like stripped. Never throws.
import { logEvent, scrub } from './crashLog'

const MAX = 20
let seen = 0

export function logClientError(where, error, info) {
  try {
    if (seen++ >= MAX) return
    logEvent(
      'error',
      `${where}: ${scrub(error?.name)}: ${scrub(error?.message ?? error, 160)}`
    )
    console.error(
      `[client-error] ${where}: ${scrub(error?.name)}: ${scrub(error?.message ?? error)}`,
      scrub(info?.componentStack || error?.stack || '')
    )
  } catch {
    // logging must never throw
  }
}

export function installGlobalErrorHandlers() {
  window.addEventListener('error', (e) => {
    logClientError('window.onerror', e.error || e.message)
  })
  window.addEventListener('unhandledrejection', (e) => {
    logClientError('unhandledrejection', e.reason)
  })
}
