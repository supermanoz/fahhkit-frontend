// "Is this a small phone?" Native code (Android ActivityManager.isLowRamDevice
// / total RAM, iOS physical memory) sets window.__fahhkitDevice and fires
// 'fahhkit:device-class'; navigator.deviceMemory is the web fallback. Low-RAM
// devices get a capped map pixel ratio and the heavy effects off (isLowMemory
// in memoryPressure.js includes this).
import { useSyncExternalStore } from 'react'

export const DEVICE_CLASS_EVENT = 'fahhkit:device-class'
export const LOW_RAM_PIXEL_RATIO = 1.5
const listeners = new Set()

export function isLowRamDevice() {
  if (typeof window !== 'undefined' && window.__fahhkitDevice?.lowRam) {
    return true
  }
  // 0.25 / 0.5 / 1 / 2 / 4 / 8 - under 4 GB is the 2 and below.
  return typeof navigator !== 'undefined' && navigator.deviceMemory < 4
}

// Cap for a MapLibre canvas: 1.5 on a small phone, the device's own otherwise.
export function mapPixelRatio(max = Infinity) {
  const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1
  const cap = isLowRamDevice() ? Math.min(max, LOW_RAM_PIXEL_RATIO) : max
  return Math.min(dpr, cap)
}

export function installDevicePerf() {
  if (typeof window === 'undefined') return
  window.addEventListener(DEVICE_CLASS_EVENT, (e) => {
    window.__fahhkitDevice = { ...window.__fahhkitDevice, ...e.detail }
    listeners.forEach((fn) => fn())
  })
}

export function useLowRamDevice() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    isLowRamDevice,
    () => false
  )
}
