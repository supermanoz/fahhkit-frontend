// Debug-only raw GPS trace: every fix the watcher delivers, BEFORE any gate,
// tagged with whether the tracker kept it and why not. Exported as JSON so a
// real run can be replayed offline through the real distance filter + live pace
// (scripts/replayRun.mjs). Pure - no React/DOM. Only created behind
// isAntiCheatDebugEnabled() (see useRunTracker.js).
export const RAW_TRACE_MAX = 20000

export function createRawTrace(max = RAW_TRACE_MAX) {
  const fixes = []
  return {
    // Returns the stored entry; the caller sets `dropReason` / `accepted`
    // on it as the fix passes (or fails) each gate.
    add({ lat, lng, accuracy, speed, heading, ts }) {
      const entry = {
        lat,
        lng,
        acc: accuracy ?? null,
        speed: speed ?? null,
        heading: heading ?? null,
        ts,
        accepted: false,
        dropReason: null,
      }
      fixes.push(entry)
      if (fixes.length > max) fixes.shift()
      return entry
    },
    size: () => fixes.length,
    snapshot: () => fixes.map((f) => ({ ...f })),
  }
}

// The file contents: fixes plus the context needed to read them back.
export function buildRawTraceJson(trace, meta = {}) {
  return JSON.stringify(
    { version: 1, exportedAt: Date.now(), ...meta, fixes: trace.snapshot() },
    null,
    1
  )
}

export function rawTraceFilename(startedAtMs = Date.now()) {
  const d = new Date(startedAtMs)
  const stamp = Number.isNaN(d.getTime())
    ? 'run'
    : d.toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-')
  return `run-conquest-rawtrace-${stamp}.json`
}
