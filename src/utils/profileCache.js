import { normalizeProfile } from './normalizeProfile'

// Stale-while-revalidate copy of the player's territory profile (level, XP,
// coins...) so the HUD and Me tab still show the last known numbers offline,
// labelled "last updated". Per account; never trusted for anything but display.
const KEY = (userId) => `fahhkit_profile_cache_${userId}`

export function saveCachedProfile(userId, profile, now = Date.now()) {
  if (!userId || !profile) return
  try {
    localStorage.setItem(KEY(userId), JSON.stringify({ at: now, profile }))
  } catch {
    // quota - the cache is a nicety
  }
}

const sameLocalDay = (a, b) =>
  typeof a === 'number' &&
  new Date(a).toDateString() === new Date(b).toDateString()

export function loadCachedProfile(userId, now = Date.now()) {
  if (!userId) return null
  try {
    const raw = localStorage.getItem(KEY(userId))
    const parsed = raw ? JSON.parse(raw) : null
    if (!parsed?.profile) return null
    const profile = normalizeProfile(parsed.profile)
    // A streak is "as of today": from an earlier day it may already be broken
    // (or longer), so a cached one is dropped rather than shown stale.
    if (!sameLocalDay(parsed.at, now)) delete profile.streakCount
    return { ...parsed, profile }
  } catch {
    return null
  }
}

export function formatLastUpdated(at, now = Date.now()) {
  const mins = Math.max(0, Math.round((now - at) / 60000))
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours} h ago`
  return `${Math.round(hours / 24)} d ago`
}
