// Pure helpers for incoming push payloads (no Capacitor/React imports, so they
// are unit-testable). The backend sends data.type = BROADCAST | CLUB_WAR |
// TERRITORY_ATTACK (+ data.event for club wars: MATCHED | STARTED |
// ENDING_SOON) and an id per type.

// Where a tapped push should take the player, or null for an unknown type.
//   { tab }  -> open the in-game menu on that tab
//   { map }  -> close any menu and show the map
export function routeForPush(data) {
  switch (data?.type) {
    // News: back to the HUD, where the news popup shows (useNewsPopup).
    case 'BROADCAST':
      return { news: true }
    case 'MAIL':
      return { tab: 'mail' }
    case 'CLUB_WAR':
      return { tab: 'club' }
    case 'TERRITORY_ATTACK':
      return { map: true }
    default:
      // Any push that names a mail (data.mailId) opens the inbox.
      return data?.mailId ? { tab: 'mail' } : null
  }
}

// A tap can arrive before the player is logged in and the game has loaded
// (cold start). Hold it until both are true, then hand back the route once.
export function resolvePendingTap(pendingData, { isAuthed, gameReady }) {
  if (!pendingData || !isAuthed || !gameReady) return null
  return routeForPush(pendingData)
}

// RAID_PUBLISHED / RAID_STARTING_SOON / RAID_STARTED. Such a push shows in the
// app only while a raid really is open.
export const isRaidPush = (data) => String(data?.type).startsWith('RAID_')

// Text for the in-app toast shown when a push arrives while the app is open.
export function foregroundToastText(notification) {
  const title = notification?.title?.trim()
  const body = notification?.body?.trim()
  if (title && body) return `${title} — ${body}`
  return title || body || null
}
