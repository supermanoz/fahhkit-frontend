// Images not yet in the Storj bucket are still on the old file host: a failed
// load under the Storj base is retried once there, with the same key.
import { FILE_BASE_URL } from '../config/backend'

export const LEGACY_FILE_BASE_URL = 'https://cafebizarre.com.np/'

// The old-host address for `url`, or null when it is not under the Storj base.
// A retried address never matches again, so there is only ever one retry.
export function fallbackImageUrl(url, base = FILE_BASE_URL) {
  if (!url || !base.startsWith('https://link.storjshare.io/')) return null
  const root = `${base.replace(/\/+$/, '')}/`
  if (!url.startsWith(root)) return null
  const key = url.slice(root.length).replace(/^\/+/, '')
  return key ? `${LEGACY_FILE_BASE_URL}${key}` : null
}

// One capture listener covers every <img>. Stopping the event there keeps the
// image's own onError (letter avatar, club shield, hidden poster) for when the
// retry fails too, so nothing flickers in between.
function retryOnError(event) {
  const img = event.target
  if (!(img instanceof HTMLImageElement)) return
  const next = fallbackImageUrl(img.src)
  if (!next) return
  event.stopPropagation()
  img.src = next
}

export function installImageFallback() {
  window.addEventListener('error', retryOnError, true)
  return () => window.removeEventListener('error', retryOnError, true)
}
