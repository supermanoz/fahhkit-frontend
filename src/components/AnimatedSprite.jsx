/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useRef, useState } from 'react'
import { SPRITE_FRAME_MS } from '../utils/spriteTiming'
import { acquireSheet } from '../utils/spriteSheetCache'
import { isAppActive, onAppActivityChange } from '../utils/appActivity'
import './AnimatedSprite.css'

// The one shared player for every hero sprite-sheet animation in the app -
// idle turntables and every emote alike (Shop, Me, other-player profile,
// leaderboard, HUD, run view, Club War, results - anywhere EmoteGlyph.jsx
// or HeroFigure.jsx is used). Takes a {frameCount, frameWidth,
// frameHeight, sheets: [{cols, rows, frames, loadUrl}]} manifest (see
// heroManifest.js's resolveSheets) built by scripts/build_emote_sheets.py
// - every sheet is a lossless grid pack of that many native-resolution
// source frames (no resize/resample/frame-drop), split across more than
// one sheet only when a single grid would exceed a phone GPU's texture
// size limit. frameIndex = floor(elapsedMs / SPRITE_FRAME_MS) % frameCount
// - a longer sequence (idle's 235 frames vs. a short gesture's 27) just
// takes proportionally longer to loop at the same one shared pace, never
// squeezed or stretched to fit a fixed duration.
//
// Two render layers, cross-faded:
// - a static CSS background crop of sheet 0's first cell (frame 0) - no
//   JS decode, same cheap "frozen tile" a Shop/Me grid of many inactive
//   instances has always relied on (see EmoteGlyph.jsx's own history) -
//   shown immediately and left up until the canvas layer is ready.
// - a <canvas>, only decoded and driven by requestAnimationFrame while
//   `active` - every sheet this sequence needs is fetched + fully decoded
//   (utils/spriteSheetCache.js: createImageBitmap, cached + refcounted,
//   "load only when shown, release when not") before the loop starts, so
//   nothing flickers or shows a not-yet-loaded sheet mid-playback.
//
// Pausing while the tab is hidden comes from requestAnimationFrame's own
// browser-level suspension (free - no extra code needed to stop drawing);
// the elapsed-time anchor is shifted forward by however long the tab
// stayed hidden (visibilitychange below) so that gap is excluded rather
// than "catching up" in a jump once the tab is visible again - a real
// pause/resume, not a skip. prefers-reduced-motion skips the animation
// loop entirely and leaves the static frame-0 layer showing, matching
// every other motion-respecting surface in this app.
// A tick later than this after the previous one means the WebView was frozen.
const MAX_FRAME_GAP_MS = 250
// The timer between frames fires TIMER_SLACK_MS after the next frame comes
// due, so the rAF it arms lands on the first vsync at or after that moment -
// the vsync the old every-vsync loop drew it on - instead of sometimes joining
// a frame that began just before it was due (and so finding nothing to draw).
// Under MIN_TIMER_WAIT_MS away, just use the next vsync.
const TIMER_SLACK_MS = 2
const MIN_TIMER_WAIT_MS = 2

export default function AnimatedSprite({
  frameCount,
  frameWidth,
  frameHeight,
  // Trimmed sheets (scripts/trim_downscale_sprites.py): frameWidth/Height stay
  // the full box; `trim` is where the packed cell sits inside it and
  // sheetFrameWidth/Height the cell's own pixel size. All absent = old
  // untrimmed sheets, cell === full frame.
  trim,
  sheetFrameWidth,
  sheetFrameHeight,
  sheets,
  // Loader for the frame-0 poster (heroManifest.js) - the static layer uses
  // it instead of the full sheet when present.
  posterLoadUrl,
  height,
  active = false,
  className = '',
  // Optional, for callers that overlay this on something else (the HUD
  // hero's equipped emote, see TerritoryMap.jsx): `onReady(true|false)`
  // fires once every sheet is decoded (`onError` if one fails) and the loop is drawing (and false
  // again on teardown), `showStatic={false}` skips the frame-0 preview so
  // nothing shows until then, and `paused` stops the rAF loop without
  // releasing the decoded sheets (the clock is shifted on resume, so the
  // gap isn't skipped over). Defaults leave every other call site as is.
  paused = false,
  // Only with `paused`: release the decoded sheets (the big memory cost) but
  // KEEP the canvas with its last drawn frame, so the sprite stays visible
  // (frozen) the whole time. When `dormant` or `paused` goes false the sheets
  // are fetched/decoded again and the loop resumes from that frame - the
  // caller never sees a missing or fallback sprite. See HudEmoteLayer.
  dormant = false,
  // Passed to acquireSheet: 0 = free the decoded sheet the moment this
  // sprite unmounts (undefined keeps the short default grace).
  releaseGraceMs,
  onReady,
  onError,
  showStatic = true,
  // Optional custom timeline: (elapsedMs, rafTimestamp) => frame index. Default is the
  // shared hero loop (frame = elapsed / SPRITE_FRAME_MS % frameCount).
  frameAt,
}) {
  const width = Math.round((height * frameWidth) / frameHeight)
  const cellW = sheetFrameWidth || frameWidth
  const cellH = sheetFrameHeight || frameHeight
  const box = trim || { x: 0, y: 0, w: frameWidth, h: frameHeight }
  const boxStyle = {
    left: `${(box.x / frameWidth) * 100}%`,
    top: `${(box.y / frameHeight) * 100}%`,
    width: `${(box.w / frameWidth) * 100}%`,
    height: `${(box.h / frameHeight) * 100}%`,
  }
  const canvasRef = useRef(null)
  const [ready, setReady] = useState(false)
  const [staticUrl, setStaticUrl] = useState(null)
  const controlRef = useRef(null)
  // Bumped to rebuild the player (re-acquire + re-decode the sheets) when a
  // draw fails - e.g. the decoded bitmap was dropped under us. Capped so a
  // genuinely broken sheet can't spin forever.
  const [reloadKey, setReloadKey] = useState(0)
  const reloadsRef = useRef(0)
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  const dormantRef = useRef(dormant)
  dormantRef.current = dormant
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError
  const frameAtRef = useRef(frameAt)
  frameAtRef.current = frameAt

  const firstSheet = sheets?.[0]
  // With a poster the static layer is ONE small cell image; without one it
  // is a crop of the whole sheet (the browser then has to decode the entire
  // ~4000x4000 image - ~60 MB - just to show frame 0).
  const usePoster = Boolean(posterLoadUrl)

  // Frame 0 - loaded eagerly regardless of `active` (a plain image fetch),
  // so an inactive grid tile still shows real art immediately instead of a
  // blank box.
  useEffect(() => {
    let cancelled = false
    const loader = posterLoadUrl || firstSheet?.loadUrl
    if (loader) {
      loader().then((url) => {
        if (!cancelled) setStaticUrl(url)
      })
    }
    return () => {
      cancelled = true
    }
  }, [firstSheet, posterLoadUrl])

  // Memory pressure never stops or slows a hero: only prefers-reduced-motion
  // keeps it on the static first frame.
  useEffect(() => {
    setReady(false)
    if (!active || !sheets?.length) return undefined
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return undefined
    }

    let cancelled = false
    let rafId = null
    // Between two frames of the shared 24 fps loop nothing needs to run, so the
    // next rAF is armed by a timer that fires just before the frame is due
    // (instead of waking the main thread on every 60 Hz vsync to find out
    // nothing changed). Same frame index at the same time as before.
    let timerId = null
    let startTime = null
    let hiddenSince = null
    let pausedAt = null
    let lastDrawnIndex = -1
    // rAF timestamp of the previous tick: a gap far longer than a frame means
    // the WebView froze us (background, lock) without telling us.
    let lastTickAt = null
    // Set once the sheets are decoded: (re)starts exactly one rAF loop.
    let startLoop = null
    let loadedBitmaps = null
    // One handle per sheet; release() is idempotent, so the cleanup below
    // and the early-exit paths can never double-release (which used to close
    // a bitmap another sprite was still drawing from).
    const handles = []
    const releaseAll = (graceMs) =>
      handles.splice(0).forEach((h) => h.release(graceMs))
    // Dormant: sheets released, canvas left showing its last frame.
    let sleeping = false
    let waking = false
    const canvasEl = canvasRef.current

    // Fed by utils/appActivity.js, which merges visibilitychange AND the
    // Capacitor appStateChange (a WKWebView/Android WebView does not always
    // fire the former). Hidden: stop the loop for real (no idle rAF chain).
    // Visible: exclude the hidden time from the clock, drop a frame cache the
    // OS may have wiped, and start ONE fresh loop.
    function onActivity(active) {
      if (cancelled) return
      if (!active) {
        if (hiddenSince == null) hiddenSince = performance.now()
        cancelPending()
        return
      }
      // Restart from frame 0: the next tick re-anchors the clock, so no
      // stale frame is shown after a background.
      startTime = null
      pausedAt = null
      hiddenSince = null
      lastTickAt = null
      // The backing store may have been discarded while hidden: repaint
      // the current frame on the next tick even if the index is unchanged.
      lastDrawnIndex = -1
      // iOS can reclaim decoded bitmaps in the background: a closed/emptied
      // one has width 0. Rebuild the player (re-fetch + re-decode) instead
      // of drawing nothing forever.
      if (loadedBitmaps?.some((b) => !b || !b.width || !b.height)) {
        fail(new Error('sheet bitmap lost while backgrounded'))
        return
      }
      if (startLoop && !pausedRef.current) startLoop()
    }
    // Canvas 2D context loss/restore (GPU reset, WebView memory pressure):
    // the restored canvas is blank, so force a repaint.
    function onContextRestored() {
      lastDrawnIndex = -1
    }
    const offActivity = onAppActivityChange(onActivity)
    canvasEl?.addEventListener('contextrestored', onContextRestored)

    function cancelPending() {
      if (rafId) cancelAnimationFrame(rafId)
      rafId = null
      if (timerId != null) clearTimeout(timerId)
      timerId = null
    }
    function fail(err) {
      console.warn('[AnimatedSprite] draw failed, reloading sheets', err)
      cancelled = true
      cancelPending()
      releaseAll()
      setReady(false)
      onReadyRef.current?.(false)
      if (reloadsRef.current < 5) {
        reloadsRef.current += 1
        setReloadKey((k) => k + 1)
      } else {
        onErrorRef.current?.()
      }
    }

    ;(async () => {
      let bitmaps
      try {
        const urlList = await Promise.all(sheets.map((s) => s.loadUrl()))
        if (cancelled) return
        for (const u of urlList) handles.push(acquireSheet(u, releaseGraceMs))
        bitmaps = await Promise.all(handles.map((h) => h.ready))
      } catch {
        // A sheet failed to load/decode: stay not-ready (the static
        // frame, or whatever the caller shows underneath, stays up).
        releaseAll()
        if (!cancelled) onErrorRef.current?.()
        return
      }
      // Unmounted while decoding: the effect cleanup already released.
      if (cancelled) return
      loadedBitmaps = bitmaps

      const canvas = canvasRef.current
      const ctx = canvas?.getContext('2d')
      if (!ctx) return

      const sheetStarts = []
      let acc = 0
      for (const s of sheets) {
        sheetStarts.push(acc)
        acc += s.frames
      }

      function draw(frameIndex) {
        let sheetI = sheets.length - 1
        for (let i = 0; i < sheets.length; i += 1) {
          if (frameIndex < sheetStarts[i] + sheets[i].frames) {
            sheetI = i
            break
          }
        }
        const localIndex = frameIndex - sheetStarts[sheetI]
        const sheet = sheets[sheetI]
        const col = localIndex % sheet.cols
        const row = Math.floor(localIndex / sheet.cols)
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(
          bitmaps[sheetI],
          col * cellW,
          row * cellH,
          cellW,
          cellH,
          0,
          0,
          canvas.width,
          canvas.height
        )
      }

      // Arms the next tick: straight away on the next vsync for a custom
      // timeline (frameAt, e.g. the HUD emote), otherwise after a timer that
      // lands about one vsync before the next 24 fps frame is due.
      function armNext(now) {
        if (frameAtRef.current || startTime == null) {
          rafId = requestAnimationFrame(tick)
          return
        }
        const elapsed = Math.max(0, now - startTime)
        const nextDue =
          startTime +
          (Math.floor(elapsed / SPRITE_FRAME_MS) + 1) * SPRITE_FRAME_MS
        const wait = nextDue - performance.now() + TIMER_SLACK_MS
        if (wait <= MIN_TIMER_WAIT_MS) {
          rafId = requestAnimationFrame(tick)
          return
        }
        timerId = setTimeout(() => {
          timerId = null
          if (!cancelled) rafId = requestAnimationFrame(tick)
        }, wait)
      }

      const readyAt = performance.now()
      function tick(now) {
        if (cancelled) return
        if (sleeping) {
          rafId = null
          return
        }
        if (document.hidden || !isAppActive()) {
          // Hidden: no loop at all. onActivity(true) starts a fresh one.
          if (hiddenSince == null) hiddenSince = performance.now()
          rafId = null
          return
        }
        if (startTime == null) startTime = now
        // Never use a huge delta: if the WebView froze us without an event,
        // treat the gap as one frame instead of fast-forwarding the clock.
        if (lastTickAt != null && now - lastTickAt > MAX_FRAME_GAP_MS) {
          startTime += now - lastTickAt - SPRITE_FRAME_MS
        }
        lastTickAt = now
        // Clamped: a huge, negative or NaN elapsed (clock reset, long
        // throttle) must still land on a real frame.
        const elapsed = Math.max(0, now - startTime) || 0
        let frameIndex = frameAtRef.current
          ? Math.floor(frameAtRef.current(elapsed, now))
          : Math.floor(elapsed / SPRITE_FRAME_MS) % frameCount
        if (!Number.isFinite(frameIndex)) frameIndex = 0
        frameIndex = Math.min(Math.max(0, frameIndex), frameCount - 1)
        if (frameIndex !== lastDrawnIndex) {
          try {
            draw(frameIndex)
            lastDrawnIndex = frameIndex
            // A sheet that has played fine for 30s is healthy again:
            // forgive earlier reloads so a long session never runs out.
            if (reloadsRef.current && now - readyAt > 30000) {
              reloadsRef.current = 0
            }
          } catch (err) {
            // drawImage threw (detached bitmap...). Never let that kill
            // the loop after clearRect() blanked the canvas.
            fail(err)
            return
          }
        }
        rafId = null
        armNext(now)
      }

      startLoop = () => {
        if (cancelled || sleeping) return
        // Always cancel first: repeated background/resume must never leave
        // two loops drawing.
        cancelPending()
        rafId = requestAnimationFrame(tick)
      }
      controlRef.current = {
        pause() {
          cancelPending()
          if (pausedAt == null) pausedAt = performance.now()
        },
        sleep() {
          if (cancelled || sleeping) return
          sleeping = true
          cancelPending()
          if (pausedAt == null) pausedAt = performance.now()
          // Drop every reference to the bitmaps and let the cache close them
          // now (0 grace); the canvas keeps the pixels it already drew.
          loadedBitmaps = null
          bitmaps = null
          releaseAll(0)
        },
        async wake() {
          if (cancelled || !sleeping || waking) return
          waking = true
          try {
            const urlList = await Promise.all(sheets.map((s) => s.loadUrl()))
            if (cancelled) return
            for (const u of urlList) {
              handles.push(acquireSheet(u, releaseGraceMs))
            }
            const fresh = await Promise.all(handles.map((h) => h.ready))
            if (cancelled) return
            bitmaps = fresh
            loadedBitmaps = fresh
            sleeping = false
            // The frame on screen is already the right one; a changed index
            // repaints from the new bitmaps on the next tick.
            lastDrawnIndex = -1
          } catch (err) {
            releaseAll()
            if (!cancelled) fail(err)
            return
          } finally {
            waking = false
          }
          if (dormantRef.current && pausedRef.current) {
            this.sleep()
          } else if (!pausedRef.current) {
            this.resume()
          }
        },
        resume() {
          if (cancelled || sleeping || rafId || timerId != null) return
          if (pausedAt != null && startTime != null) {
            startTime += performance.now() - pausedAt
          }
          pausedAt = null
          lastTickAt = null
          if (document.hidden || !isAppActive()) return
          startLoop()
        },
      }

      try {
        draw(0)
      } catch (err) {
        fail(err)
        return
      }
      setReady(true)
      onReadyRef.current?.(true)
      if (pausedRef.current) {
        pausedAt = performance.now()
        if (dormantRef.current) controlRef.current.sleep()
      } else if (document.hidden || !isAppActive()) {
        hiddenSince = performance.now() // resumes via onActivity(true)
      } else {
        startLoop()
      }
    })()

    return () => {
      cancelled = true
      controlRef.current = null
      onReadyRef.current?.(false)
      cancelPending()
      offActivity()
      canvasEl?.removeEventListener('contextrestored', onContextRestored)
      releaseAll()
    }
  }, [active, sheets, frameCount, cellW, cellH, reloadKey, releaseGraceMs])

  useEffect(() => {
    const control = controlRef.current
    if (!control) return
    if (paused) control.pause()
    // Not paused: wake() (a no-op unless dormant) resumes once decoded.
    if (paused && dormant) control.sleep()
    else control.wake()
    if (!paused) control.resume()
  }, [paused, dormant])

  return (
    <span
      className={`animated-sprite ${className}`}
      style={{ width, height }}
      aria-hidden="true"
    >
      {showStatic && staticUrl && firstSheet && (
        <span
          className="animated-sprite-static"
          style={{
            width,
            height,
            backgroundImage: `url(${staticUrl})`,
            backgroundSize: usePoster
              ? `${width}px ${height}px`
              : `${width * firstSheet.cols}px ${height * firstSheet.rows}px`,
            opacity: ready ? 0 : 1,
          }}
        />
      )}
      <canvas
        ref={canvasRef}
        width={cellW}
        height={cellH}
        className={`animated-sprite-canvas${showStatic ? '' : ' is-instant'}`}
        style={{ ...boxStyle, opacity: ready ? 1 : 0 }}
      />
    </span>
  )
}
