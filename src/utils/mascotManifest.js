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

// Frame index at `elapsedMs` of a timeline segment {from, to, frameMs,
// pingPong?}. `once` clamps on the last frame instead of looping.
export function segmentFrame(seg, elapsedMs, { once = false } = {}) {
  const n = seg.to - seg.from + 1
  const step = Math.max(0, Math.floor(elapsedMs / seg.frameMs))
  if (once) return seg.from + Math.min(step, n - 1)
  if (seg.pingPong && n > 1) {
    const period = 2 * (n - 1)
    const p = step % period
    return seg.from + (p < n ? p : period - p)
  }
  return seg.from + (step % n)
}

// frameAt(elapsedMs) -> frame index for an animation's timeline.
// - a plain `loop` timeline just loops;
// - intro / hover / outro: intro once, then the hover loop. Pass
//   phase = 'leave' to play the outro once (restart the clock when it flips).
export function timelineFrameAt(timeline, phase = 'enter') {
  if (!timeline) return () => 0
  if (timeline.loop) return (ms) => segmentFrame(timeline.loop, ms)
  const { intro, hover, outro } = timeline
  if (phase === 'leave' && outro) {
    return (ms) => segmentFrame(outro, ms, { once: true })
  }
  const introMs = intro ? (intro.to - intro.from + 1) * intro.frameMs : 0
  return (ms) =>
    intro && ms < introMs
      ? segmentFrame(intro, ms, { once: true })
      : segmentFrame(hover, ms - introMs)
}
