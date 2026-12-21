// Glue between Settings and the network meter (src/dev/netMeter.js), which is
// only loaded once the hidden switch is used. Everything here is lazy so a
// player who never taps the version 7 times never downloads or runs the meter.
//
//   enableDataMeter()    turn it on (persists across restarts)
//   disableDataMeter()
//   isDataMeterOn()
//   buildUsageReport()   -> text: meter summary + last 24 h per hour + local storage
//   shareUsageReport()   -> 'shared' | 'cancelled' | 'downloaded' | 'failed'
import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { FLAG_KEY, HOURS_KEY } from '../dev/netMeterKeys'
import { getDb, STORE_OUTBOX } from './offlineDb'

export function isDataMeterOn() {
  try {
    return localStorage.getItem(FLAG_KEY) === '1'
  } catch {
    return false
  }
}

export async function enableDataMeter() {
  const m = await import('../dev/netMeter.js')
  m.installNetMeter()
  return true
}

export async function disableDataMeter() {
  if (!isDataMeterOn()) return
  const m = await import('../dev/netMeter.js')
  m.disable()
}

const mb = (b) => (b / 1048576).toFixed(2)

// What this app keeps on the phone, and how big it is.
export async function describeStorage() {
  const lines = ['== Local storage on this phone ==']
  try {
    const rows = []
    let total = 0
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i)
      const n = k.length + (localStorage.getItem(k) || '').length
      total += n
      rows.push([k, n])
    }
    rows.sort((a, b) => b[1] - a[1])
    lines.push(
      `localStorage: ${rows.length} keys, ${mb(total * 2)} MB (UTF-16)`
    )
    rows.slice(0, 6).forEach(([k, n]) => lines.push(`  ${mb(n * 2)} MB  ${k}`))
    const run = localStorage.getItem('fahhkit_active_run')
    if (run) {
      try {
        const r = JSON.parse(run)
        const pts = r.packedPoints?.length ?? r.points?.length ?? 0
        lines.push(`active run: ${pts} points, ${mb(run.length * 2)} MB`)
      } catch {
        lines.push('active run: unreadable')
      }
    }
  } catch {
    lines.push('localStorage: unavailable')
  }
  try {
    const { tileCacheStats } = await import('./mapCache')
    const t = await tileCacheStats()
    lines.push(`map cache (IndexedDB): ${t.entries} entries, ${mb(t.bytes)} MB`)
  } catch {
    lines.push('map cache: unavailable')
  }
  try {
    const outbox = await getDb().all(STORE_OUTBOX)
    lines.push(`runs waiting to upload: ${outbox.length}`)
  } catch {
    // ignore
  }
  try {
    const est = await navigator.storage?.estimate?.()
    if (est) {
      lines.push(
        `origin storage: ${mb(est.usage || 0)} MB used of ${mb(est.quota || 0)} MB quota`
      )
    }
  } catch {
    // ignore
  }
  return lines.join('\n')
}

export async function buildUsageReport() {
  const m = await import('../dev/netMeter.js')
  const storage = await describeStorage()
  const head = [
    `Run Conquest ${import.meta.env.VITE_APP_VERSION || ''}`.trim(),
    `Platform: ${Capacitor.getPlatform()}`,
    `Hourly store: ${HOURS_KEY}`,
    '',
  ].join('\n')
  return `${head}${m.buildReport()}\n\n${storage}\n`
}

export async function shareUsageReport() {
  const text = await buildUsageReport()
  const name = `data-usage-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.txt`
  try {
    if (Capacitor.isNativePlatform()) {
      const { uri } = await Filesystem.writeFile({
        path: name,
        data: text,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      })
      try {
        await Share.share({
          title: 'Data usage report',
          dialogTitle: 'Share usage report',
          files: [uri],
        })
        return 'shared'
      } catch (err) {
        if (/cancel/i.test(String(err?.message))) return 'cancelled'
        throw err
      }
    }
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    return 'downloaded'
  } catch {
    return 'failed'
  }
}
