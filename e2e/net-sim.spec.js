import fs from 'node:fs'
import { test, expect } from '@playwright/test'
import { mockApi } from './fixtures/mockApi.js'
import { seedSession } from './fixtures/base.js'
import { VETERAN } from './mocks/personas.js'

// Data-usage simulation (NOT part of the normal suite: skipped unless
// NET_SIM=1). A resumed run on the real map with heading-up on, the GPS driven
// round a ~6 km loop several times (accelerated: a fix every NET_SIM_STEP_MS of
// wall time stands for 4 s of running), then a few minutes standing still.
// The dev network meter (src/dev/netMeter.js) is read between phases and the
// result written to tmp/net-sim-<NET_SIM_LABEL>.json.
//
//   NET_SIM=1 NET_SIM_LABEL=before npx playwright test e2e/net-sim.spec.js \
//     --project=mobile-390 --workers=1
//
// The REST API is mocked (tiny payloads), so API *bytes* are a floor; request
// COUNTS are real. Tiles, glyphs, sprites, images are the real network.
const ENABLED = process.env.NET_SIM === '1'
const LABEL = process.env.NET_SIM_LABEL || 'run'
const LAPS = Number(process.env.NET_SIM_LAPS || 3)
const STEP_MS = Number(process.env.NET_SIM_STEP_MS || 250)
const IDLE_MS = Number(process.env.NET_SIM_IDLE_MS || 180_000)
const LOOP_M = 6000
const FIX_M = 12 // metres per fix -> 500 fixes a lap, 4 s of running each

test.skip(!ENABLED, 'set NET_SIM=1 to run the data-usage simulation')
test.setTimeout(60 * 60_000)

async function startRun(page) {
  // Nothing may reach a real backend: every /v1/** call is answered here.
  await mockApi(page)
  // A minimal healthy STOMP broker (CONNECT -> CONNECTED, heartbeats echoed,
  // SUBSCRIBEs ignored) so the socket never touches a real host.
  await page.routeWebSocket(/\/ws$/, (ws) => {
    ws.onMessage((m) => {
      const text = String(m)
      if (text.startsWith('CONNECT') || text.startsWith('STOMP')) {
        ws.send('CONNECTED\nversion:1.2\nheart-beat:10000,10000\n\n\0')
      } else if (text === '\n') {
        ws.send('\n')
      }
    })
  })
  if (process.env.NET_SIM_DEBUG) {
    page.on('console', (m) => console.log('CONSOLE', m.text().slice(0, 200)))
    page.on('requestfailed', (r) =>
      console.log('FAILED', r.url().slice(0, 100), r.failure()?.errorText)
    )
  }
  await seedSession(page, VETERAN)
  await page.addInitScript(() => {
    localStorage.setItem('fahhkit_map_rotation_hint_seen', 'true')
    const now = Date.now()
    localStorage.setItem(
      'fahhkit_active_run',
      JSON.stringify({
        startedAt: new Date(now - 600000).toISOString(),
        eventId: null,
        challengeId: null,
        clubWarId: null,
        isTraining: false,
        points: Array.from({ length: 6 }, (_, i) => ({
          lat: 27.7172,
          lng: 85.324,
          timestamp: now - 600000 + i * 20000,
          accuracy: 5,
        })),
        distance: 60,
        paused: false,
        pausedMs: 0,
        clientRunId: 'run-net-sim-1',
      })
    )
    const g = (window.__gps = {
      cbs: [],
      lat: 27.7172,
      lng: 85.324,
      t: now,
      push(bearing, { metres = 12, speed = 3, dt = 4000 } = {}) {
        const r = (bearing * Math.PI) / 180
        g.lat += (Math.cos(r) * metres) / 111320
        g.lng +=
          (Math.sin(r) * metres) / (111320 * Math.cos((g.lat * Math.PI) / 180))
        g.t += dt
        g.cbs.forEach((cb) =>
          cb({
            coords: {
              latitude: g.lat,
              longitude: g.lng,
              accuracy: 5,
              speed,
              heading: bearing,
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
  })
  await page.addLocatorHandler(page.locator('.idle-nudge-backdrop'), () =>
    page.getByText('Not now').click()
  )
  await page.goto('/game?netmeter')
  await expect(page.locator('.game-loading-overlay')).toHaveCount(0, {
    timeout: 90_000,
  })
  await expect(page.locator('.game-locate-btn')).toBeVisible()
}

const dump = (page) => page.evaluate(() => window.__net.dump())
const reset = (page) => page.evaluate(() => window.__net.reset())

test('simulated backyard-ultra data usage', async ({ page }) => {
  await startRun(page)
  const out = { label: LABEL, loopMetres: LOOP_M, laps: [], idle: null }
  const fixesPerLap = Math.round(LOOP_M / FIX_M)
  // A circle: the bearing turns 360 degrees over the lap.
  await page.waitForTimeout(3000)
  out.startup = await dump(page)
  console.log(
    'startup:',
    JSON.stringify(out.startup.groups.slice(0, 8)),
    JSON.stringify(out.startup.mapCache)
  )
  await reset(page)
  for (let lap = 0; lap < LAPS; lap += 1) {
    const t0 = Date.now()
    for (let i = 0; i < fixesPerLap; i += 1) {
      const bearing = (i / fixesPerLap) * 360
      await page.evaluate(
        (b) => window.__gps.push(b, { metres: 12, dt: 4000 }),
        bearing
      )
      await page.waitForTimeout(STEP_MS)
    }
    const d = await dump(page)
    d.wallSeconds = Math.round((Date.now() - t0) / 1000)
    out.laps.push(d)
    console.log(
      `lap ${lap + 1}: ${d.totalMB} MB in ${d.wallSeconds}s wall`,
      JSON.stringify(d.groups.slice(0, 5))
    )
    await reset(page)
  }
  // Standing at the start line (the rest of a backyard-ultra hour): the app
  // open, a fix every 4 s on the spot, nothing else.
  const t0 = Date.now()
  while (Date.now() - t0 < IDLE_MS) {
    await page.evaluate(() => window.__gps.push(0, { metres: 0, speed: 0 }))
    await page.waitForTimeout(4000)
  }
  out.idle = await dump(page)
  out.idle.wallSeconds = Math.round((Date.now() - t0) / 1000)
  fs.mkdirSync('tmp', { recursive: true })
  fs.writeFileSync(`tmp/net-sim-${LABEL}.json`, JSON.stringify(out, null, 2))
  console.log('idle:', JSON.stringify(out.idle.groups.slice(0, 6)))
})
