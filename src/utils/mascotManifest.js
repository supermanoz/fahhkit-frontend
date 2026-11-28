// Mascot art (src/assets/mascots/<mascot>/): one WebP grid sheet per named
// animation + a manifest.json describing the grid and the playback timeline
// (built by scripts/build_gurumonk_sheets.mjs). Only the manifests are
// resolved eagerly (tiny JSON); the sheets are lazy loaders that
// AnimatedSprite calls when a mascot is actually shown, so nothing is
// fetched or decoded at startup.
const manifests = import.meta.glob('../assets/mascots/*/manifest.json', {
  eager: true,
  import: 'default',
})
const sheetLoaders = import.meta.glob('../assets/mascots/*/*.webp', {
  eager: false,
  import: 'default',
  query: '?url',
})

const MASCOTS = {}
for (const [path, manifest] of Object.entries(manifests)) {
  const dir = path.slice(0, -'/manifest.json'.length)
  const animations = {}
  for (const [name, a] of Object.entries(manifest.animations)) {
    const loadUrl = sheetLoaders[`${dir}/${a.file}`]
    if (!loadUrl) {
      console.warn(
        `[mascotManifest] ${manifest.mascot}/${name}: ${a.file} missing`
      )
    }
    animations[name] = {
      frameCount: a.frames,
      frameWidth: a.frameWidth,
      frameHeight: a.frameHeight,
      sheets: [{ cols: a.cols, rows: a.rows, frames: a.frames, loadUrl }],
      fps: a.fps,
      timeline: a.timeline,
    }
  }
  MASCOTS[manifest.mascot] = animations
}

export function getMascotAnimation(mascot, name) {
  return MASCOTS[mascot]?.[name] || null
}

export function mascotAnimationNames(mascot) {
  return Object.keys(MASCOTS[mascot] || {})
}

// Frame index at `elapsedMs` of a timeline segment {from, to, pingPong?}
// played at `fps`. `once` clamps on the last frame instead of looping. The
// frame is derived from the elapsed time (requestAnimationFrame timestamps),
// never from a per-frame counter, so the pace is the true fps on 60/120Hz
// screens: a frame is held for 1000/fps ms, never skipped or doubled.
export function segmentFrame(seg, fps, elapsedMs, { once = false } = {}) {
  const n = seg.to - seg.from + 1
  const step = Math.max(0, Math.floor((elapsedMs * fps) / 1000 + 1e-9))
  if (once) return seg.from + Math.min(step, n - 1)
  if (seg.pingPong && n > 1) {
    const period = 2 * (n - 1)
    const p = step % period
    return seg.from + (p < n ? p : period - p)
  }
  return seg.from + (step % n)
}

// Frame at `elapsedMs` since the animation started. `leaveMs` (not null) =
// ms since the popup was dismissed: plays the outro once (holding its last
// frame). Otherwise: a plain `loop`, or intro once then the hover loop.
export function timelineFrame(timeline, fps, elapsedMs, leaveMs = null) {
  if (!timeline) return 0
  if (timeline.loop) return segmentFrame(timeline.loop, fps, elapsedMs)
  const { intro, hover, outro } = timeline
  if (leaveMs != null && outro) {
    return segmentFrame(outro, fps, leaveMs, { once: true })
  }
  const introMs = intro ? ((intro.to - intro.from + 1) * 1000) / fps : 0
  return intro && elapsedMs < introMs
    ? segmentFrame(intro, fps, elapsedMs, { once: true })
    : segmentFrame(hover, fps, elapsedMs - introMs)
}
