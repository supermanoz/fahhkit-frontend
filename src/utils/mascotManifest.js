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

// Position in a timeline segment {from, to, pingPong?} played at `fps`:
// {a, b, t} = frame `a` now, cross-fading into the next frame `b` by t (0..1).
// The player draws every display refresh, so a sequence with only a handful
// of frames still moves smoothly (like the long hero emote sequences) instead
// of snapping from pose to pose. Derived from the elapsed time of
// requestAnimationFrame timestamps, so the pace is the same on 60/120Hz.
// `once` clamps on the last frame instead of looping.
export function segmentPos(seg, fps, elapsedMs, { once = false } = {}) {
  const n = seg.to - seg.from + 1
  const x = Math.max(0, (elapsedMs * fps) / 1000)
  const i = Math.floor(x + 1e-9)
  const t = Math.min(1, Math.max(0, x - i))
  const idx = (k) => {
    if (once) return seg.from + Math.min(k, n - 1)
    if (seg.pingPong && n > 1) {
      const period = 2 * (n - 1)
      const p = k % period
      return seg.from + (p < n ? p : period - p)
    }
    return seg.from + (k % n)
  }
  const a = idx(i)
  const b = once && i >= n - 1 ? a : idx(i + 1)
  return { a, b, t: once && i >= n - 1 ? 0 : t }
}

// Whole-frame version (no cross-fade): the frame being shown at `elapsedMs`.
export const segmentFrame = (seg, fps, ms, opts) =>
  segmentPos(seg, fps, ms, opts).a

// {a, b, t} at `elapsedMs` since the animation started. `leaveMs` (not null)
// = ms since the popup was dismissed: plays the outro once (holding its last
// frame). Otherwise: a plain `loop`, or intro once then the hover loop (the
// intro's last frame fades into the first hover frame).
export function timelinePos(timeline, fps, elapsedMs, leaveMs = null) {
  if (!timeline) return { a: 0, b: 0, t: 0 }
  if (timeline.loop) return segmentPos(timeline.loop, fps, elapsedMs)
  const { intro, hover, outro } = timeline
  if (leaveMs != null && outro) {
    return segmentPos(outro, fps, leaveMs, { once: true })
  }
  const introMs = intro ? ((intro.to - intro.from + 1) * 1000) / fps : 0
  if (intro && elapsedMs < introMs) {
    const p = segmentPos(intro, fps, elapsedMs, { once: true })
    // last intro step: fade into the first hover frame, not back into itself
    return p.a === intro.to
      ? {
          a: p.a,
          b: hover.from,
          t: (elapsedMs * fps) / 1000 - (intro.to - intro.from),
        }
      : p
  }
  return segmentPos(hover, fps, elapsedMs - introMs)
}

export const timelineFrame = (timeline, fps, ms, leaveMs = null) =>
  timelinePos(timeline, fps, ms, leaveMs).a
