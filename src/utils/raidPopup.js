// When the boss-raid popups may show. Pure rules + the "seen" memory; the hook
// (hooks/useRaidPopup.js) and GamePage only wire them in.

// ---- the defeat popup: once per raid and player -------------------------------
const seenKey = (userId, eventId) => `fahhkit:raid-defeat:${userId}:${eventId}`

export function hasSeenDefeat(userId, eventId) {
  if (!userId || !eventId) return true // nobody to remember it for: never show
  try {
    return localStorage.getItem(seenKey(userId, eventId)) === '1'
  } catch {
    return false
  }
}

export function markDefeatSeen(userId, eventId) {
  if (!userId || !eventId) return
  try {
    localStorage.setItem(seenKey(userId, eventId), '1')
  } catch {
    // Storage full / blocked: the session memory in the hook still holds it.
  }
}

// Only for someone who actually fought: a defeated boss the player never
// fought shows nothing.
export function shouldShowDefeat(raid, { seen = false } = {}) {
  return raid?.defeated === true && raid?.iHaveFought === true && !seen
}

// The reward picker: whenever the server says a choice is waiting. A player who
// closes it is not asked again this session (it stays on the raid screen).
export function shouldShowPicker(raid, { dismissed = false } = {}) {
  return raid?.hasPendingRewardChoice === true && !dismissed
}

// Which popup is next for this raid, or null. Defeat first, then the picker.
export function nextRaidPopup(
  raid,
  { defeatSeen = false, pickerDismissed = false } = {}
) {
  if (shouldShowDefeat(raid, { seen: defeatSeen })) return 'defeat'
  if (shouldShowPicker(raid, { dismissed: pickerDismissed })) return 'picker'
  return null
}

// What Android Back closes, topmost first: the fight confirm, then the reward
// picker / defeat popup (the picker can sit over the raid screen), then the
// raid screen itself. null = no raid layer is open (Back belongs to others).
export function raidBackTarget({
  screenOpen = false,
  confirmOpen = false,
  popup = null,
  soonOpen = false,
} = {}) {
  if (soonOpen) return 'soon'
  if (confirmOpen) return 'confirm'
  if (popup === 'picker') return 'picker'
  if (popup === 'defeat') return 'defeat'
  return screenOpen ? 'screen' : null
}
