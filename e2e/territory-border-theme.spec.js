import { test, expect, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { VETERAN } from './mocks/personas.js'

// Territory borders follow the map's day/night look: white by day, black at
// night (same switch as the basemap: ambience.phase). Screenshots:
// ./screenshots/territory-border-theme/<project>/.
const LAT = 27.7172
const LNG = 85.324

function parcel() {
  const m = 200
  const dLat = m / 2 / 111_320
  const cLat = LAT + 120 / 111_320
  const dLng = m / 2 / (111_320 * Math.cos((LAT * Math.PI) / 180))
  return {
    id: 'p1',
    ownerId: 'other',
    ownerName: 'Rival',
    areaSqMeters: m * m,
    geometry: [
      [
        [LNG - dLng, cLat - dLat],
        [LNG + dLng, cLat - dLat],
        [LNG + dLng, cLat + dLat],
        [LNG - dLng, cLat + dLat],
        [LNG - dLng, cLat - dLat],
      ],
    ],
  }
}

async function open(page, context, isDay) {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: LAT, longitude: LNG })
  await seedSession(page, VETERAN)
  const now = Math.floor(Date.now() / 1000)
  await page.route('**/api.open-meteo.com/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        current: {
          weather_code: 0,
          is_day: isDay ? 1 : 0,
          temperature_2m: 20,
          cloud_cover: 0,
        },
        // sunrise/sunset far from "now" so the phase is plain day/night
        daily: isDay
          ? { sunrise: [now - 6 * 3600], sunset: [now + 6 * 3600] }
          : { sunrise: [now + 8 * 3600], sunset: [now + 20 * 3600] },
      }),
    })
  )
  await page.route('**/v1/territory/parcel/near**', (route) =>
    route.fulfill(ok([parcel()]))
  )
  await page.goto('/game')
  await expect(page.locator('.game-loading-overlay')).toBeHidden({
    timeout: 60_000,
  })
  await expect(page.locator('.leaflet-overlay-pane path').first()).toBeAttached(
    { timeout: 20_000 }
  )
  await expect(page.locator('.game-loading-overlay')).toHaveCount(0, {
    timeout: 30_000,
  })
  await page.waitForTimeout(4000)
  // idle-nudge modals dim and cover the map
  const notNow = page.getByRole('button', { name: 'Not now' })
  for (let i = 0; i < 3; i++) {
    if (await notNow.isVisible().catch(() => false)) await notNow.click()
    await page.waitForTimeout(1200)
  }
}

for (const [label, isDay, color] of [
  ['day', true, '#ffffff'],
  ['night', false, '#000000'],
]) {
  test(`territory border is ${color} on the ${label} map`, async ({
    mockedPage: page,
    context,
  }, info) => {
    test.setTimeout(90_000)
    await open(page, context, isDay)
    await expect
      .poll(() =>
        page.evaluate(() =>
          [...document.querySelectorAll('.leaflet-overlay-pane path')].map(
            (p) => p.getAttribute('stroke')?.toLowerCase()
          )
        )
      )
      .toContain(color)
    await page.screenshot({
      path: `screenshots/territory-border-theme/${info.project.name}/${label}.png`,
    })
  })
}
