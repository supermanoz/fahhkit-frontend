// Popups that must never stack: only one shows at a time, in this order.
//   rollout-blocking -> welcome bonus -> first-time walkthrough -> "Season N
//   ended" result -> boss raid (defeat / reward choice) -> daily reward
// `holding` says which of them currently hold the screen (showing, or queued and
// about to show). A popup may show only when none EARLIER in the order holds it.
export const POPUP_ORDER = Object.freeze([
  'rollout',
  'welcome',
  'tour',
  'seasonResult',
  'raid',
  'daily',
])

export function popupBlockedBy(kind, holding = {}) {
  const i = POPUP_ORDER.indexOf(kind)
  if (i < 0) return false
  return POPUP_ORDER.slice(0, i).some((k) => Boolean(holding[k]))
}

// The one popup allowed to show right now (null = none).
export function popupToShow(holding = {}) {
  return POPUP_ORDER.find((k) => Boolean(holding[k])) ?? null
}

// HUD priority tiers, highest first. Admin broadcasts always go first, then
// every other important popup (rewards, war, results, walkthrough...), then
// ambient banners (weather). An ambient banner never shows while anything in
// a higher tier holds the screen, and never delays one.
export const HUD_PRIORITY = Object.freeze({
  BROADCAST: 1,
  IMPORTANT: 2,
  AMBIENT: 3,
})

// How long a deferred ambient banner stays worth showing. After this it is
// skipped rather than popping up late and stale.
export const AMBIENT_MAX_WAIT_MS = 20000

// Lowest-numbered (most important) tier currently holding the HUD, or null.
export function activeHudTier({ broadcast, important } = {}) {
  if (broadcast) return HUD_PRIORITY.BROADCAST
  if (important) return HUD_PRIORITY.IMPORTANT
  return null
}

// A full or partial overlay / detail view covers the map (menu, shop, profile,
// territory card or focus view, run viewer, sheets...). `views` is a bag of
// named flags (the name documents what it is); any truthy one counts.
export function hudViewOpen(views = {}) {
  return Object.values(views).some(Boolean)
}

// Ambient banners and chips only show when no higher tier holds the HUD and no
// overlay / detail view (`holding.view`, see hudViewOpen) is covering the map.
export function ambientAllowed(holding = {}) {
  return activeHudTier(holding) === null && !holding.view
}

// ms an ambient banner may still wait (0 = its window passed: drop it).
export function ambientWaitLeft(until, now = Date.now()) {
  return Math.max(0, until - now)
}
