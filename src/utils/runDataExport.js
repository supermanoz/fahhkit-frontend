// "Copy run data" / "Send to support" for a run that couldn't be uploaded:
// the full stored run (the original payload, not the compacted upload) plus
// why it failed, as JSON - so a stuck run is never lost. Only ever sent where
// the player chooses (clipboard or their share sheet).
import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { copyText } from './externalLink'
import { GAME_CONTACT_EMAIL } from '../constants/gameLegal'

export function runDataBundle(record) {
  return {
    kind: 'run-conquest-pending-run',
    exportedAt: new Date().toISOString(),
    appVersion: import.meta.env.VITE_APP_VERSION || null,
    clientRunId: record?.clientRunId ?? null,
    status: record?.status ?? null,
    attempts: record?.attempts ?? 0,
    error: record?.error ?? null,
    attemptLog: record?.attemptLog ?? [],
    summary: record?.summary ?? null,
    meta: record?.meta ?? null,
    payload: record?.payload ?? null,
  }
}

export function runDataJson(record) {
  return JSON.stringify(runDataBundle(record))
}

export function copyRunData(record) {
  return copyText(runDataJson(record))
}

const fileName = (record) =>
  `run-${String(record?.clientRunId || 'unknown')
    .replace(/[^\w-]/g, '')
    .slice(0, 64)}.json`

// -> 'shared' | 'cancelled' | 'downloaded' | 'failed'
export async function sendRunDataToSupport(record) {
  const json = runDataJson(record)
  const name = fileName(record)
  const text = `A run that couldn't upload. Please send this file to ${GAME_CONTACT_EMAIL}.`
  try {
    if (Capacitor.isNativePlatform()) {
      const { uri } = await Filesystem.writeFile({
        path: name,
        data: json,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      })
      try {
        await Share.share({
          title: 'Run data for support',
          text,
          dialogTitle: 'Send run data to support',
          files: [uri],
        })
        return 'shared'
      } catch (err) {
        if (/cancel/i.test(String(err?.message))) return 'cancelled'
        throw err
      }
    }
    // Web: download the file (attach it to an email to support).
    const url = URL.createObjectURL(
      new Blob([json], { type: 'application/json' })
    )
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
