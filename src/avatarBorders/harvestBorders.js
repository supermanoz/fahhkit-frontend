import { rememberUserBorder } from './borderStore'
import { borderSlugFromField } from './getBorderFromPayload'

// Learns every player's border from any API response (same idea as
// utils/nicknameDirectory.js), so a screen whose row has only the player's id
// still shows their border - no per-row fetch. Understands:
//   { userId | id (+ fullName), avatarBorder }   plain person rows
//   { <role>Id, <role>AvatarBorder }             opponentAvatarBorder (PvP
//                                                matchmaking), challengerAvatarBorder
// avatarBorder: null means "no border" and is remembered as such. Bounded
// (depth and node count) and never throws.
export function harvestBorders(data) {
  let budget = 4000
  const walk = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 7 || budget-- <= 0) return
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1)
      return
    }
    for (const key of Object.keys(node)) {
      const value = node[key]
      if (key === 'avatarBorder') {
        const id = node.userId ?? (node.fullName != null ? node.id : null)
        if (id != null) rememberUserBorder(id, borderSlugFromField(value))
      } else if (key.length > 12 && key.endsWith('AvatarBorder')) {
        const id = node[`${key.slice(0, -12)}Id`]
        if (id != null) rememberUserBorder(id, borderSlugFromField(value))
      } else if (value && typeof value === 'object') {
        walk(value, depth + 1)
      }
    }
  }
  try {
    walk(data, 0)
  } catch {
    // a border hint must never break a request
  }
}
