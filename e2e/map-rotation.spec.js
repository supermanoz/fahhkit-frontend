import fs from 'node:fs'
import { test, expect, seedSession } from './fixtures/base.js'
import { VETERAN } from './mocks/personas.js'

// Heading-up map rotation during a run (MapRotation.jsx + hooks/useHeading.js).
// The run is a resumed one (as post-run-flow.spec.js does) and the test drives
// the GPS stream itself: window.__gps.push(bearing, { metres, speed, ... })
// moves the runner `metres` along `bearing` and delivers a fix 3 s later (the
// tracker drops fixes closer than 2.5 s apart, so timestamps are scripted).
//
// 390px screenshots of the map at 0 / ~90 / ~180 degrees: MAP_ROTATION_SHOTS=dir
const SHOTS = process.env.MAP_ROTATION_SHOTS || ''
// The feature is ON by default (MAP_ROTATION_ENABLED in src/config/features.js).
// Start the dev server with VITE_MAP_ROTATION=false to run the "flag off"
// block at the bottom instead.
const ROT_ON = process.env.VITE_MAP_ROTATION !== 'false'

async function startRun(
  page,
  { rotate = true, debug = false, mode = 'conquer' } = {}
) {
  await seedSession(page, VETERAN)
  await page.addInitScript(
    ({ rotate, debug, mode }) => {
      if (debug) localStorage.setItem('fahhkit_debug_map', '1')
      if (!rotate)
        localStorage.setItem('fahhkit_map_rotate_while_running', 'false')
      localStorage.setItem('fahhkit_map_rotation_hint_seen', 'true')
      const now = Date.now()
      const points = Array.from({ length: 6 }, (_, i) => ({
        lat: 27.7172,
        lng: 85.324,
        timestamp: now - 600000 + i * 20000,
        accuracy: 5,
      }))
      localStorage.setItem(
        'fahhkit_active_run',
        JSON.stringify({
          startedAt: new Date(now - 600000).toISOString(),
          eventId: null,
          challengeId: mode === 'pvp' ? 'e2e-challenge-1' : null,
          clubWarId: null,
          isTraining: mode === 'training',
          points,
          distance: 60,
          paused: false,
          pausedMs: 0,
          clientRunId: 'run-e2e-rot-1',
        })
      )
      const g = (window.__gps = {
        cbs: [],
        lat: 27.7172,
        lng: 85.324,
        t: now,
        push(bearing, o = {}) {
          const {
            metres = 9,
            speed = 3,
            heading = null,
            accuracy = 5,
            dt = 3000,
          } = o
          const r = (bearing * Math.PI) / 180
          g.lat += (Math.cos(r) * metres) / 111320
          g.lng +=
            (Math.sin(r) * metres) /
            (111320 * Math.cos((g.lat * Math.PI) / 180))
          g.t += dt
          g.cbs.forEach((cb) =>
            cb({
              coords: {
                latitude: g.lat,
                longitude: g.lng,
                accuracy,
                speed,
                heading,
              },
              timestamp: g.t,
            })
          )
        },
      })
      navigator.geolocation.getCurrentPosition = (cb) =>
        cb({
          coords: { latitude: 27.7172, longitude: 85.324, accuracy: 5 },
          timestamp: now,
        })
      navigator.geolocation.watchPosition = (cb) => {
        g.cbs.push(cb)
        return g.cbs.length
      }
      navigator.geolocation.clearWatch = () => {}
    },
    { rotate, debug, mode }
  )
  await page.addLocatorHandler(page.locator('.idle-nudge-backdrop'), () =>
    page.getByText('Not now').click()
  )
  await page.goto('/game')
  await expect(page.locator('.game-loading-overlay')).toHaveCount(0, {
    timeout: 90_000,
  })
  await expect(page.locator('.game-locate-btn')).toBeVisible()
}

// Current CSS rotation of the map, degrees (-180..180).
const mapRotation = (page) =>
  page.evaluate(() => {
    const t = getComputedStyle(
      document.querySelector('.territory-map-tilt')
    ).transform
    if (!t || t === 'none') return 0
    const [a, b] = t
      .match(/matrix\(([^)]+)\)/)[1]
      .split(',')
      .map(Number)
    return Math.round(((Math.atan2(b, a) * 180) / Math.PI) * 10) / 10
  })

const push = (page, bearing, o) =>
  page.evaluate(([b, opts]) => window.__gps.push(b, opts), [bearing, o])

// Fixes with a real GPS course, one every 500 ms (the heading source needs
// ~2 s of real movement before it trusts the course over the compass).
async function run(page, bearing, fixes, o) {
  for (let i = 0; i < fixes; i += 1) {
    await push(page, bearing, { heading: bearing, dt: 1000, ...o })
    await page.waitForTimeout(500)
  }
}

// A phone-compass reading (clockwise from north): what Android's
// deviceorientationabsolute reports for a phone held flat.
const compass = (page, deg) =>
  page.evaluate((d) => {
    window.dispatchEvent(
      new DeviceOrientationEvent('deviceorientationabsolute', {
        alpha: (360 - d) % 360,
        beta: 0,
        gamma: 0,
        absolute: true,
      })
    )
  }, deg)

// Keeps sending compass readings for `ms` (they come ~every 100 ms).
async function compassFor(page, deg, ms) {
  for (let t = 0; t < ms; t += 100) {
    await compass(page, deg)
    await page.waitForTimeout(100)
  }
}

const mode = (page) =>
  page.locator('.game-locate-btn').getAttribute('data-mode')

const near = (a, b, tol) =>
  Math.abs(((((a - b) % 360) + 540) % 360) - 180) <= tol

async function expectRotation(page, expected, tol = 8, timeout = 12_000) {
  await expect
    .poll(async () => near(await mapRotation(page), expected, tol), { timeout })
    .toBe(true)
}

// Drags the map with synthetic mouse events dispatched straight at Leaflet's
// container (Leaflet's own listeners: mousedown on it, move/up on document),
// so the game's loading backdrop that can still sit on top in a test run does
// not swallow it.
function dragMap(page, dx, dy) {
  return page.evaluate(
    async ([dx, dy]) => {
      const el = document.querySelector('.leaflet-container')
      const r = el.getBoundingClientRect()
      const x0 = r.left + r.width / 2
      const y0 = r.top + r.height / 2
      const ev = (type, x, y) =>
        new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          clientX: x,
          clientY: y,
          button: 0,
          buttons: type === 'mouseup' ? 0 : 1,
          view: window,
        })
      el.dispatchEvent(ev('mousedown', x0, y0))
      for (let i = 1; i <= 10; i += 1) {
        el.dispatchEvent(
          ev('mousemove', x0 + (dx * i) / 10, y0 + (dy * i) / 10)
        )
        await new Promise((res) => setTimeout(res, 16))
      }
      el.dispatchEvent(ev('mouseup', x0 + dx, y0 + dy))
    },
    [dx, dy]
  )
}

// Screenshot once the game's loading / intro overlay is really gone (it can
// still be fading out right after the run resumes).
async function shoot(page, name) {
  await expect(page.locator('.game-loading-overlay')).toHaveCount(0, {
    timeout: 30_000,
  })
  await page.waitForTimeout(900)
  fs.mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

test.describe('heading-up map rotation', () => {
  test.skip(!ROT_ON, 'map rotation flag is off (VITE_MAP_ROTATION=true to run)')

  test('a run starts heading-up; moving east (GPS course) turns the map so east is up', async ({
    mockedPage: page,
  }, testInfo) => {
    test.setTimeout(120_000)
    await startRun(page)
    expect(await mode(page)).toBe('heading')
    await run(page, 90, 12)
    await expectRotation(page, -90, 8, 15_000)
    await expect(page.locator('.territory-map-tilt')).toHaveClass(/is-rotor/)
    await expect(page.getByTestId('map-compass')).toBeVisible()
    if (SHOTS && testInfo.project.name === 'mobile-390') {
      await shoot(page, 'bearing-090')
    }
  })

  test('stopped: the phone compass turns the map (and the hero stays upright)', async ({
    mockedPage: page,
  }) => {
    test.setTimeout(120_000)
    await startRun(page)
    await run(page, 90, 3, { speed: 0 })
    await compassFor(page, 180, 3000)
    await expectRotation(page, -180, 8, 10_000)
    await expect
      .poll(() =>
        page.evaluate(() => {
          const el = document.querySelector('.territory-map-upright')
          return el ? getComputedStyle(el).rotate : null
        })
      )
      .toMatch(/180deg|180\.\d+deg/)
  })

  test('compass 350 -> 10 turns the short way (no spin through 180)', async ({
    mockedPage: page,
  }) => {
    test.setTimeout(120_000)
    await startRun(page)
    await run(page, 0, 3, { speed: 0 })
    await compassFor(page, 350, 2500)
    await expectRotation(page, -350, 8, 8000)
    await page.evaluate(() => {
      window.__rot = []
      const el = document.querySelector('.territory-map-tilt')
      window.__sampler = setInterval(() => {
        const [a, b] = getComputedStyle(el)
          .transform.match(/matrix\(([^)]+)\)/)[1]
          .split(',')
          .map(Number)
        window.__rot.push((Math.atan2(b, a) * 180) / Math.PI)
      }, 50)
    })
    await compassFor(page, 10, 3000)
    await expectRotation(page, -10, 8, 8000)
    const rots = await page.evaluate(() => {
      clearInterval(window.__sampler)
      return window.__rot
    })
    expect(Math.max(...rots.map(Math.abs))).toBeLessThan(40)
  })

  test('stopping does not flip to the compass straight away (hysteresis)', async ({
    mockedPage: page,
  }) => {
    test.setTimeout(120_000)
    await startRun(page)
    await run(page, 90, 12)
    await expectRotation(page, -90, 8, 15_000)
    // Stopped for a moment (well under the 3 s hold) with a compass pointing
    // elsewhere: still on the GPS course.
    await push(page, 90, { speed: 0, heading: 90, metres: 0, dt: 1000 })
    await compassFor(page, 200, 300)
    expect(near(await mapRotation(page), -90, 6)).toBe(true)
  })

  test('in heading-up the button only recenters: the map style does not change', async ({
    mockedPage: page,
  }) => {
    test.setTimeout(120_000)
    await startRun(page)
    await run(page, 90, 12)
    await expectRotation(page, -90, 8, 15_000)
    const btn = page.locator('.game-locate-btn')
    await btn.click()
    expect(await mode(page)).toBe('heading')
    await page.waitForTimeout(800)
    expect(near(await mapRotation(page), -90, 6)).toBe(true)
  })

  test('manual pan stops following; recenter returns to the last mode', async ({
    mockedPage: page,
  }) => {
    test.setTimeout(120_000)
    await startRun(page)
    await run(page, 90, 12)
    await expectRotation(page, -90, 8, 15_000)
    await dragMap(page, 0, 80)
    expect(await mode(page)).toBe('free')
    // While free the map is left alone.
    const paused = await mapRotation(page)
    await run(page, 0, 8)
    expect(near(await mapRotation(page), paused, 3)).toBe(true)
    await page.locator('.game-locate-btn').click()
    expect(await mode(page)).toBe('heading')
    await run(page, 0, 4) // the run goes on: fixes keep arriving
    await expectRotation(page, 0, 8, 10_000)
  })

  test('dragging a rotated map moves it with the finger (not along the old axes)', async ({
    mockedPage: page,
  }) => {
    test.setTimeout(120_000)
    await startRun(page)
    await run(page, 90, 12)
    await expectRotation(page, -90, 8, 15_000)
    const heroPos = () =>
      page.evaluate(() => {
        const r = document
          .querySelector('.territory-map-player-icon')
          .getBoundingClientRect()
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
      })
    const before = await heroPos()
    await dragMap(page, 0, 80)
    expect(await mode(page)).toBe('free')
    await page.waitForTimeout(500)
    const after = await heroPos()
    expect(after.y - before.y).toBeGreaterThan(65)
    expect(after.y - before.y).toBeLessThan(95)
    expect(Math.abs(after.x - before.x)).toBeLessThan(8)
  })

  test('the north indicator is display-only: tapping it does nothing', async ({
    mockedPage: page,
  }) => {
    test.setTimeout(120_000)
    await startRun(page)
    await run(page, 90, 12)
    await expectRotation(page, -90, 8, 15_000)
    await page.getByTestId('map-compass').click({ force: true })
    await page.waitForTimeout(800)
    expect(await mode(page)).toBe('heading')
    expect(near(await mapRotation(page), -90, 6)).toBe(true)
  })

  test('setting off: the map never rotates and there is no compass', async ({
    mockedPage: page,
  }) => {
    test.setTimeout(120_000)
    await startRun(page, { rotate: false })
    expect(await mode(page)).toBe('follow')
    await run(page, 90, 12)
    expect(await mapRotation(page)).toBeCloseTo(0, 0)
    await expect(page.locator('.territory-map-tilt')).not.toHaveClass(
      /is-rotor/
    )
    await expect(page.getByTestId('map-compass')).toHaveCount(0)
  })
})

// Tile cost: MAP_TILE_COUNT=1 prints the basemap requests made while running
// ~60 s (a fix every 4 s, 3 m/s) with rotation off / on. Informational.
for (const rotate of [false, true]) {
  test(`tile requests during a run (rotation ${rotate ? 'on' : 'off'})`, async ({
    mockedPage: page,
  }) => {
    test.skip(!ROT_ON, 'map rotation flag is off')
    test.skip(!process.env.MAP_TILE_COUNT, 'measurement only')
    test.setTimeout(150_000)
    await startRun(page, { rotate })
    const urls = []
    page.on('request', (r) => {
      if (r.url().includes('tiles.openfreemap.org')) urls.push(r.url())
    })
    const t0 = Date.now()
    for (let i = 0; i < 15; i += 1) {
      await push(page, 90 + (i % 5) * 6, { metres: 12, speed: 3 })
      await page.waitForTimeout(4000)
    }
    const mins = (Date.now() - t0) / 60000
    console.log(
      `TILES rotation=${rotate ? 'on' : 'off'} requests=${urls.length} per-min=${(urls.length / mins).toFixed(1)}`
    )
  })
}

// Flag OFF (the default): the run map is north-up exactly as before rotation
// existed - nothing of the feature is mounted or running.
test.describe('map rotation flag off', () => {
  test.skip(ROT_ON, 'flag is on')

  test('run map stays north-up: no compass, rotor, hint, setting row or CSS vars', async ({
    mockedPage: page,
  }) => {
    test.setTimeout(120_000)
    // rotate=true is stored on purpose: the flag must make it be ignored.
    await startRun(page, { rotate: true })
    await run(page, 90, 14)
    await page.waitForTimeout(1500)
    expect(await mapRotation(page)).toBeCloseTo(0, 0)
    const state = await page.evaluate(() => {
      const tilt = document.querySelector('.territory-map-tilt')
      const root = document.querySelector('.territory-map')
      return {
        isRotor: tilt.classList.contains('is-rotor'),
        rotorSize: tilt.style.getPropertyValue('--rotor-size'),
        mapRot: tilt.style.getPropertyValue('--map-rot'),
        mapShift: tilt.style.getPropertyValue('--map-shift'),
        counter: root.style.getPropertyValue('--map-counter'),
        compass: document.querySelectorAll('.territory-map-compass').length,
        hint: document.querySelectorAll('.territory-map-rotation-hint').length,
        debug: document.querySelectorAll('[data-testid="map-debug-panel"]')
          .length,
      }
    })
    expect(state).toEqual({
      isRotor: false,
      rotorSize: '',
      mapRot: '',
      mapShift: '',
      counter: '',
      compass: 0,
      hint: 0,
      debug: 0,
    })
    await expect(page.locator('.game-locate-btn')).toBeVisible()
    await expect(page.getByTestId('map-compass')).toHaveCount(0)
    fs.mkdirSync('screenshots/map-rotation', { recursive: true })
    await expect(page.locator('.game-loading-overlay')).toHaveCount(0, {
      timeout: 30_000,
    })
    await page.waitForTimeout(900)
    await page.screenshot({
      path: 'screenshots/map-rotation/run-map-north-up-390.png',
    })
  })
})
