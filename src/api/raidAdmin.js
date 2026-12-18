import { getJson, postForm, postJson } from './client'
import { BOSS_PORTRAIT_MAX_EDGE, prepareAlphaImage } from '../utils/alphaImage'

// Admin / moderator calls for the Raid Manager page. Everything the backend
// decides (who may call, RAID_* rejections) comes back as an ApiError; the page
// turns the codes into words (utils/raidAdmin.js).

// ---- bosses ----------------------------------------------------------------
// Admin list: inactive bosses included. -> { content: [{ id, name, tagline, lore, portraitUrl, heroId, active }] }
export function findBosses(pageNumber = 1, noOfRecords = 200) {
  return postJson('/v1/boss/admin/find', { pageNumber, noOfRecords })
}
export function createBoss({ name, tagline, lore, portraitUrl, heroId }) {
  return postJson('/v1/boss/admin', {
    name,
    tagline,
    lore,
    portraitUrl,
    heroId,
  })
}
// Replaces the boss's portrait. -> the boss with its new portraitUrl.
// Transparency is kept (never JPEG): see utils/alphaImage.js. A file that
// cannot fit throws ImageTooLargeError before anything is sent.
export async function uploadBossPortrait(bossId, file) {
  const image = await prepareAlphaImage(file, {
    maxEdge: BOSS_PORTRAIT_MAX_EDGE,
  })
  const formData = new FormData()
  formData.append('image', image, image.name)
  return postForm(
    `/v1/boss/admin/${encodeURIComponent(bossId)}/upload-portrait`,
    formData,
    { keepImages: true }
  )
}
export function updateBoss({
  bossId,
  name,
  tagline,
  lore,
  portraitUrl,
  heroId,
  active,
}) {
  return postJson('/v1/boss/admin/update', {
    bossId,
    name,
    tagline,
    lore,
    portraitUrl,
    heroId,
    active,
  })
}

// ---- the raid event -----------------------------------------------------------
// Staff list (drafts included); the page keeps the type RAID ones.
export function findStaffEvents(pageNumber = 1, noOfRecords = 500) {
  return postJson('/v1/event/moderator/all', { pageNumber, noOfRecords })
}
export function getEventDetail(eventId) {
  return getJson(`/v1/event/${encodeURIComponent(eventId)}`, { fresh: true })
}
// Multipart, like the Create Event page. `fields` are plain strings.
export function saveRaidEvent(fields) {
  const formData = new FormData()
  Object.entries(fields).forEach(([key, value]) => {
    if (value != null && String(value).trim() !== '')
      formData.append(key, value)
  })
  return postForm('/v1/event/save', formData)
}
export function updateRaidEvent(body) {
  return postJson('/v1/event/update', body)
}
// status: 'DRAFT' | 'PUBLISHED'
export function setEventStatus(eventId, status) {
  return postJson('/v1/event/update-status', { eventId, status })
}

// Cancels the event for good (status CANCELLED, not reversible; players stop
// seeing it, registrations are not refunded).
export function cancelRaidEvent(eventId) {
  return postJson('/v1/event/delete', { eventId })
}

// ---- rewards ---------------------------------------------------------------------
export function getRaidRewardsAdmin(eventId) {
  return getJson(`/v1/event/${encodeURIComponent(eventId)}/raid-rewards`, {
    fresh: true,
  })
}
export function setRaidRewards(eventId, body) {
  return postJson(
    `/v1/event/${encodeURIComponent(eventId)}/raid-rewards/set`,
    body
  )
}
