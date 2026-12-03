import { test, expect, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { VETERAN } from './mocks/personas.js'

// Territory reveal (TerritoryReveal.jsx): traces the outline, fades a hex grid
// in cell by cell, then removes itself. It plays ONLY on a deliberate action:
// a row tapped in the Me tab, or the territory view opened from a history row
// - never on a plain map tap. Run on a small and a very large territory; also
// covers replay and prefers-reduced-motion. Screenshots: ./screenshots/territory-reveal/.
const LAT = 27.7172
const LNG = 85.324

// A square of `m` metres whose centre is 120 m north of the player (the map
// opens on the player, and the avatar's marker swallows taps right on it).
function parcel(id, m, ownerId = 'other') {
  const dLat = m / 2 / 111_320
  const cLat = LAT + 120 / 111_320
  const dLng = m / 2 / (111_320 * Math.cos((LAT * Math.PI) / 180))
  return {
    id,
    ownerId,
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

async function openMap(page, context, parcels) {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: LAT, longitude: LNG })
  await seedSession(page, VETERAN)
  await page.route('**/v1/territory/parcel/near**', (route) =>
    route.fulfill(ok(parcels))
  )
  await page.goto('/game')
  await expect(page.locator('.game-loading-overlay')).toBeHidden({
    timeout: 60_000,
  })
  await expect(page.locator('.leaflet-overlay-pane path').first()).toBeAttached(
    {
      timeout: 20_000,
    }
  )
  // the intro overlay fades out after "ready" and eats taps until it unmounts
  await expect(page.locator('.game-loading-overlay')).toHaveCount(0, {
    timeout: 30_000,
  })
  await page.waitForTimeout(1000)
}

// Taps inside the territory, left of the player avatar. Waits until the map
// (not the loading overlay, which can linger) is what's under the finger.
const tapCentre = async (page) => {
  // the idle "Legs asleep?" nudge modal can cover the map in slow runs
  // (and the territory popup from an earlier tap covers the lower map)
  const popupClose = page
    .getByTestId('territory-popup')
    .getByRole('button', { name: 'Close' })
  if (await popupClose.isVisible().catch(() => false)) await popupClose.click()
  const nudge = page.getByRole('button', { name: 'Not now' })
  if (await nudge.isVisible().catch(() => false)) await nudge.click()
  const box = await page.locator('.territory-map').boundingBox()
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2 - 112
  await expect
    .poll(
      () =>
        page.evaluate(
          ([px, py]) =>
            Boolean(
              document.elementFromPoint(px, py)?.closest('.leaflet-container')
            ),
          [x, y]
        ),
      { timeout: 30_000 }
    )
    .toBe(true)
  await page.mouse.click(x, y)
}

// Frame pacing + overlay lifecycle, measured in the page.
function watchReveal(page) {
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        const frames = []
        let last = performance.now()
        let sawHex = 0
        let sawOutline = false
        const start = last
        function tick(now) {
          frames.push(now - last)
          last = now
          sawHex = Math.max(
            sawHex,
            document.querySelectorAll('.territory-reveal-hex').length
          )
          sawOutline ||= Boolean(
            document.querySelector('.territory-reveal-outline')
          )
          const gone = !document.querySelector(
            '.territory-reveal-outline, .territory-reveal-hex'
          )
          if ((gone && sawOutline) || now - start > 8000) {
            frames.sort((a, b) => a - b)
            resolve({
              ms: Math.round(now - start),
              sawHex,
              sawOutline,
              gone,
              p95: Math.round(frames[Math.floor(frames.length * 0.95)]),
              worst: Math.round(frames[frames.length - 1]),
            })
            return
          }
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      })
  )
}

const showOnMap = (page) => page.getByTestId('th-show-on-map').first().click()

test('a plain map tap opens the popup but plays no reveal', async ({
  mockedPage: page,
  context,
}) => {
  test.setTimeout(90_000)
  await openMap(page, context, [parcel('p1', 200)])
  await tapCentre(page)
  await expect(page.getByTestId('territory-popup')).toBeVisible()
  await page.waitForTimeout(1500)
  await expect(
    page.locator('.territory-reveal-outline, .territory-reveal-hex')
  ).toHaveCount(0)
})

for (const [label, size] of [
  ['small', 60],
  ['very-large', 6000],
]) {
  test(`territory view (history row) plays the reveal on a ${label} territory`, async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    test.setTimeout(90_000)
    await openMap(page, context, [parcel(`p-${label}`, size)])
    await tapCentre(page)
    await expect(page.getByTestId('th-show-on-map').first()).toBeVisible()
    const watch = watchReveal(page)
    await showOnMap(page)
    await expect(
      page.locator('.territory-reveal-outline').first()
    ).toBeAttached()
    await page.waitForTimeout(900)
    await page.screenshot({
      path: `screenshots/territory-reveal/${testInfo.project.name}-${label}-mid.png`,
    })
    const r = await watch
    console.log(label, JSON.stringify(r))
    expect(r.sawOutline).toBe(true)
    expect(r.sawHex).toBeGreaterThan(3)
    expect(r.sawHex).toBeLessThanOrEqual(16) // waves, not one path per cell
    expect(r.gone).toBe(true)
    expect(r.ms).toBeGreaterThan(1000)
    expect(r.ms).toBeLessThan(5500)
  })
}

test('Me tab: tapping a territory row opens the territory view with the reveal; Back reopens the popup; again replays', async ({
  mockedPage: page,
  context,
}) => {
  test.setTimeout(120_000)
  const mine = parcel('mine1', 200, VETERAN.user.id)
  await page.route('**/v1/territory/parcel/find', (route) =>
    route.fulfill(ok({ content: [mine], totalPages: 1, totalElements: 1 }))
  )
  await openMap(page, context, [mine])
  const openRow = async () => {
    await page.locator('.game-menu-btn').click()
    await page.getByRole('button', { name: 'Me', exact: true }).click()
    const row = page.locator('.game-menu-list-row').first()
    await expect(row).toBeVisible({ timeout: 20_000 })
    await row.click()
  }
  await openRow()
  await expect(page.getByTestId('territory-focus-banner')).toBeVisible()
  await expect(page.locator('.territory-reveal-outline')).toHaveCount(1)
  await expect(page.locator('.territory-reveal-outline')).toHaveCount(0, {
    timeout: 8000,
  })
  await page.getByTestId('territory-focus-close').click()
  await expect(page.getByTestId('territory-popup')).toBeVisible()
  await page
    .getByTestId('territory-popup')
    .getByRole('button', { name: 'Close' })
    .click()
  await openRow()
  await expect(page.locator('.territory-reveal-outline')).toHaveCount(1) // replay
})

test('prefers-reduced-motion skips the reveal', async ({
  mockedPage: page,
  context,
}) => {
  test.setTimeout(90_000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openMap(page, context, [parcel('p1', 200)])
  await tapCentre(page)
  await expect(page.getByTestId('th-show-on-map').first()).toBeVisible()
  await showOnMap(page)
  await expect(page.getByTestId('territory-focus-banner')).toBeVisible()
  await page.waitForTimeout(500)
  await expect(
    page.locator('.territory-reveal-outline, .territory-reveal-hex')
  ).toHaveCount(0)
})
