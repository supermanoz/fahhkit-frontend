// Hidden bisect switches for the "game reloads when I zoom" crash. Opened from
// Settings -> tap the version text 7 times -> Diagnostics. Every flag defaults
// to ON (= normal behaviour); a tester switches one off at a time and zooms.
//
// Persisted in localStorage so a switch survives the very WebView restart it
// is being used to investigate. Nothing here changes behaviour while all flags
// are on.
import { useSyncExternalStore } from 'react'

export const DEBUG_FLAGS = [
  ['followCamera', 'Follow camera'],
  ['runPath', 'Run path updates'],
  ['heroAnim', 'Hero sprite animation'],
  ['territoryLayers', 'Territory layers'],
  ['tilt', '3D tilt / rotation'],
  ['ambience', 'Ambience CSS filter'],
  ['hud', 'HUD / live-pace updates'],
  ['autosave', 'Autosave'],
  ['globe', 'Globe'],
  ['labels', 'Place-name labels layer'],
]

const KEY = 'fahhkit_debug_flags'
const listeners = new Set()
let off = null // Set of flag names switched OFF
let snapshot = null

function load() {
  if (off) return off
  off = new Set()
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]')
    if (Array.isArray(list)) list.forEach((k) => off.add(k))
  } catch {
    // unreadable - everything stays on
  }
  return off
}

function rebuild() {
  const o = load()
  snapshot = Object.fromEntries(DEBUG_FLAGS.map(([k]) => [k, !o.has(k)]))
  if (typeof document !== 'undefined') {
    const root = document.documentElement
    // CSS hook: html[data-dbg-no-ambience] (see index.css).
    if (o.has('ambience')) root.dataset.dbgNoAmbience = '1'
    else delete root.dataset.dbgNoAmbience
  }
}

export function getDebugFlags() {
  if (!snapshot) rebuild()
  return snapshot
}

export function getDebugFlag(name) {
  return getDebugFlags()[name] !== false
}

export function setDebugFlag(name, on) {
  const o = load()
  if (on) o.delete(name)
  else o.add(name)
  try {
    localStorage.setItem(KEY, JSON.stringify([...o]))
  } catch {
    // session only
  }
  rebuild()
  listeners.forEach((fn) => fn())
}

export function resetDebugFlags() {
  load().clear()
  try {
    localStorage.removeItem(KEY)
  } catch {
    // ignore
  }
  rebuild()
  listeners.forEach((fn) => fn())
}

// "followCamera,globe" or "" - what is switched off, for logs.
export function debugFlagsOff() {
  return DEBUG_FLAGS.map(([k]) => k)
    .filter((k) => !getDebugFlag(k))
    .join(',')
}

export function subscribeDebugFlags(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function useDebugFlags() {
  return useSyncExternalStore(subscribeDebugFlags, getDebugFlags, getDebugFlags)
}

export function useDebugFlag(name) {
  return useDebugFlags()[name] !== false
}

rebuild()
