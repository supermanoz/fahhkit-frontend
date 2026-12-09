// The ONE switch for player-invisible diagnostics: debug lines in Settings >
// About (API address, territory check with coordinates), the hidden map debug
// panel, the anti-cheat overlay, the "· test" environment label, and console
// output that would print coordinates or API addresses.
//
// ON when:
//   * `vite dev`, or a build made with VITE_DEBUG_INFO=1 (never set in
//     .env.production, so store builds show none of it); or
//   * on the ONLINE WEB build only (not the native app shell): the page is
//     opened with `?debug=1` (or `true`, or `anticheat`). That is remembered
//     in localStorage on this browser, so the URL is needed once.
//     `?debug=0` (or `off`) turns it off again. It only changes what THIS
//     browser shows; it never changes how runs are recorded or judged.
const KEY = 'fahhkit_debug_info'

function webOptIn() {
  if (import.meta.env?.VITE_APP_SHELL === 'true') return false
  try {
    if (typeof window === 'undefined') return false
    const q = new URLSearchParams(window.location.search).get('debug')
    if (q === '1' || q === 'true' || q === 'anticheat') {
      localStorage.setItem(KEY, '1')
      return true
    }
    if (q === '0' || q === 'off') {
      localStorage.removeItem(KEY)
      return false
    }
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export const DEBUG_INFO =
  Boolean(import.meta.env?.DEV) ||
  import.meta.env?.VITE_DEBUG_INFO === '1' ||
  webOptIn()
