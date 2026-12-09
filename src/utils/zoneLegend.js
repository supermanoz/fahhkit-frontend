// "Clouds = territory not rolled out here": shown once, until dismissed.
const KEY = 'fahhkit_zone_legend_seen_v1'

export function isZoneLegendSeen() {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function markZoneLegendSeen() {
  try {
    localStorage.setItem(KEY, '1')
  } catch {
    // Storage blocked: it just shows again next time.
  }
}
