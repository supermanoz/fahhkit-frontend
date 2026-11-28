import { useSyncExternalStore } from 'react'
import { getUser } from '../api/client'
import { USER_KEY } from '../utils/authStorage'
import { BORDERS } from './manifest'
import { DEFAULT_BORDER } from './slug'

// THE one small shared store for avatar borders:
//   - users:   userId -> border slug, filled from any response that carries a
//              border (see getBorderFromPayload.js ingest helpers)
//   - catalog: store item id -> name (to resolve an {id}-only avatarBorder)
//   - mine:    my equipped border, from GET /v1/store/equipped (see
//              myBorder.js), updated optimistically on equip
// Nothing here ever makes a request.

const users = new Map()
const catalogNames = new Map()
let mine = { userId: null, slug: DEFAULT_BORDER, item: null, loaded: false }
let version = 0
const listeners = new Set()

function emit() {
  version += 1
  listeners.forEach((fn) => fn())
}

export function subscribeBorders(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
export const getBordersVersion = () => version

// My user id without parsing JSON on every row: re-parse only when the stored
// string changes.
let idRaw
let idValue = null
export function getMyUserId() {
  try {
    const raw = localStorage.getItem(USER_KEY)
    if (raw !== idRaw) {
      idRaw = raw
      idValue = getUser()?.id ?? null
    }
  } catch {
    idValue = null
  }
  return idValue
}

// ---- other players ---------------------------------------------------

export function rememberUserBorder(userId, slug) {
  if (userId == null || !slug) return
  if (users.get(userId) === slug) return
  users.set(userId, slug)
  emit()
}
export const getRememberedBorder = (userId) =>
  userId == null ? undefined : users.get(userId)

// ---- catalog names ---------------------------------------------------

export function rememberCatalogItems(items) {
  if (!Array.isArray(items)) return
  for (const item of items) {
    if (item?.id != null && typeof item.name === 'string') {
      catalogNames.set(item.id, item.name)
    }
  }
}
export const lookupCatalogName = (id) => catalogNames.get(id)

// ---- me --------------------------------------------------------------

export function getMine() {
  const id = getMyUserId()
  if (mine.userId !== id) {
    mine = { userId: id, slug: DEFAULT_BORDER, item: null, loaded: false }
  }
  return mine
}
export function setMine(next) {
  const id = getMyUserId()
  mine = { userId: id, loaded: true, ...next }
  emit()
}

// ---- dev mock (never active in production builds) ----------------------

const MOCK_ON =
  import.meta.env.DEV && import.meta.env.VITE_MOCK_AVATAR_BORDERS === 'true'
export function mockBorderFor(userId) {
  if (!MOCK_ON || userId == null) return null
  let h = 0
  const str = String(userId)
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0
  // Slot 0 = no border, so the mock also shows plain avatars.
  const pick = h % (BORDERS.length + 1)
  return pick === 0 ? DEFAULT_BORDER : BORDERS[pick - 1].slug
}

// The border known for a player id: me -> my equipped one, else the cache,
// else (dev mock) a hash pick, else null (= unknown).
export function resolveUserBorder(userId) {
  if (userId == null) return null
  const m = getMine()
  if (m.loaded && userId === m.userId) return m.slug
  return users.get(userId) ?? mockBorderFor(userId)
}

export function useUserBorder(userId) {
  return useSyncExternalStore(
    subscribeBorders,
    () => resolveUserBorder(userId),
    () => null
  )
}

export function useMyBorder() {
  return useSyncExternalStore(
    subscribeBorders,
    () => {
      const m = getMine()
      return m.loaded ? m.slug : DEFAULT_BORDER
    },
    () => DEFAULT_BORDER
  )
}
