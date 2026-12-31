// A small persistent diagnostic log (last 100 lines) that survives a WebView
// restart, a crash and an app kill. Lines go to localStorage synchronously (so
// the line written right before a crash is not lost) and are mirrored to
// Capacitor Preferences on the native app (localStorage can be purged by the
// OS). Native code (iOS/Android) appends its own lines - WebView process
// death, memory warnings - under NATIVE_LOG_KEY; mergeNativeLog() folds those
// in at the next launch.
//
// Reading it later:
//   * Safari / Chrome inspector console:  copy(__fahhkitLog())
//   * or localStorage.fahhkit_crash_log
//
// Never logs tokens, URLs' query strings, coordinates or personal data.
import { Preferences } from '@capacitor/preferences'
import { isNative } from './geo'

export const CRASH_LOG_KEY = 'fahhkit_crash_log'
export const NATIVE_LOG_KEY = 'fahhkit_native_log'
export const CRASH_LOG_MAX = 100
const LINE_MAX = 240
const MIRROR_DELAY_MS = 1500

export function scrub(text, max = 600) {
  return String(text ?? '')
    .replace(/(https?:\/\/[^\s?#)]+)[?#][^\s)]*/g, '$1')
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '<jwt>')
    .replace(/(bearer\s+)[\w.-]+/gi, '$1<redacted>')
    .slice(0, max)
}

function load() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CRASH_LOG_KEY) || '[]')
    return Array.isArray(parsed) ? parsed.slice(-CRASH_LOG_MAX) : []
  } catch {
    return []
  }
}

let lines = null
let mirrorTimer = null

function ensure() {
  if (!lines) lines = typeof localStorage === 'undefined' ? [] : load()
  return lines
}

function persist() {
  const data = JSON.stringify(ensure())
  try {
    localStorage.setItem(CRASH_LOG_KEY, data)
  } catch {
    // storage full / blocked - the in-memory copy still serves this session
  }
  if (!isNative || mirrorTimer) return
  mirrorTimer = setTimeout(() => {
    mirrorTimer = null
    Preferences.set({
      key: CRASH_LOG_KEY,
      value: JSON.stringify(ensure()),
    }).catch(() => {})
  }, MIRROR_DELAY_MS)
}

// logEvent('memory', 'warning from ios')  ->  "2026-12-09T10:00:00.000Z [memory] warning from ios"
export function logEvent(tag, message = '') {
  try {
    const list = ensure()
    list.push(
      `${new Date().toISOString()} [${scrub(tag, 24)}] ${scrub(message, LINE_MAX)}`
    )
    if (list.length > CRASH_LOG_MAX) list.splice(0, list.length - CRASH_LOG_MAX)
    persist()
  } catch {
    // logging must never throw
  }
}

// For lines a re-render or a retry loop would repeat: once per session each, so
// they do not push everything else out of the log.
const loggedOnce = new Set()
export function logEventOnce(tag, message) {
  const key = `${tag} ${message}`
  if (loggedOnce.has(key)) return
  loggedOnce.add(key)
  logEvent(tag, message)
}

export function readCrashLog() {
  return [...ensure()]
}

// Fold in lines native code wrote while JS was dead (render process gone) and
// restore the log from Preferences if localStorage lost it. Resolves to the
// native lines so the caller can react (e.g. start in low-memory mode).
export async function mergeNativeLog(prefs = Preferences) {
  if (!isNative) return []
  try {
    if (ensure().length === 0) {
      const { value } = await prefs.get({ key: CRASH_LOG_KEY })
      const restored = value ? JSON.parse(value) : []
      if (Array.isArray(restored)) lines = restored.slice(-CRASH_LOG_MAX)
    }
    const { value: native } = await prefs.get({ key: NATIVE_LOG_KEY })
    if (!native) return []
    await prefs.remove({ key: NATIVE_LOG_KEY })
    const nativeLines = native
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
    const list = ensure()
    nativeLines.forEach((l) => list.push(scrub(l, LINE_MAX)))
    if (list.length > CRASH_LOG_MAX) list.splice(0, list.length - CRASH_LOG_MAX)
    persist()
    return nativeLines
  } catch {
    return []
  }
}

if (typeof window !== 'undefined') {
  window.__fahhkitLog = () => ensure().join('\n')
}
