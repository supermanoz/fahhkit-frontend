import { test, expect, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { VETERAN } from './mocks/personas.js'

// "Viewing territory" bar: area pill + run-score pill (the parcel's
// currentScore, "—" when unknown), nothing overflows, Back stays visible.
const ring = (x, y) => [
  [x, y],
  [x + 0.004, y],
  [x + 0.004, y + 0.004],
  [x, y + 0.004],
]

test('focus bar shows area + score pills, fits, "—" when no score', async ({
  mockedPage: page,
  context,
}, testInfo) => {
  test.setTimeout(90_000)
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 27.7172, longitude: 85.324 })
  await seedSession(page, VETERAN)
  await page.route('**/v1/leaderboard/individual/find', (route) =>
    route.fulfill(
      ok({
        content: [
          ...[1, 2, 3].map((r) => ({
            rank: r,
            userId: `f${r}`,
            fullName: `Filler ${r}`,
            areaSqMeters: 900000 - r,
          })),
          {
            rank: 4,
            userId: 'u1',
            fullName: 'A Very Long Player Name Indeed Wow',
            areaSqMeters: 16000,
          },
        ],
        totalPages: 1,
        totalElements: 4,
      })
    )
  )
  await page.route('**/v1/territory/history/find', (route) =>
    route.fulfill(
      ok({
        content: [
          {
            id: 'h0',
            occurredAt: '2026-11-20T06:00:00',
            mode: 'TERRITORY_CAPTURE',
            areaGainedSqMeters: 16000,
            currentScore: 505.6,
            currentlyHeld: true,
            outline: ring(85.3, 27.7),
          },
          {
            id: 'h1',
            occurredAt: '2026-11-21T06:00:00',
            mode: 'TERRITORY_CAPTURE',
            areaGainedSqMeters: 12345,
            currentlyHeld: true,
            outline: ring(85.31, 27.7),
          },
        ],
        totalPages: 1,
      })
    )
  )
  await page.route('**/v1/territory/profile/u1', (route) =>
    route.fulfill(
      ok({
        userId: 'u1',
        fullName: 'A Very Long Player Name Indeed Wow',
        totalAreaSqMeters: 28345,
        parcelCount: 2,
        level: 7,
        xp: 900,
        medals: [],
        equippedCosmetics: [],
        parcels: [
          {
            id: 'p0',
            ownerId: 'u1',
            areaSqMeters: 16000,
            currentScore: 505.6,
            geometry: [ring(85.3, 27.7)],
          },
          {
            id: 'p1',
            ownerId: 'u1',
            areaSqMeters: 12345,
            geometry: [ring(85.31, 27.7)],
          },
        ],
      })
    )
  )
  await page.goto('/game')
  await expect(page.locator('.game-loading-overlay')).toBeHidden({
    timeout: 60_000,
  })
  await page.locator('.game-menu-btn').click()
  await page.getByRole('button', { name: 'Leaderboard', exact: true }).click()
  await page.locator('.lb-panel .lb-row').first().click()
  await expect(page.getByTestId('th-show-on-map').first()).toBeVisible({
    timeout: 30_000,
  })
  const dir = `screenshots/territory-focus-score/${testInfo.project.name}`
  const banner = page.getByTestId('territory-focus-banner')

  for (const [i, area, score] of [
    [0, '0.016 km²', '506'],
    [1, '0.012 km²', '—'],
  ]) {
    await page.getByTestId('th-show-on-map').nth(i).click()
    await expect(banner).toBeVisible()
    await expect(banner.locator('.tf-chip').first()).toHaveText(area)
    await expect(page.getByTestId('territory-focus-score')).toHaveText(score)
    await expect(page.getByTestId('territory-focus-close')).toBeVisible()
    const fit = await page.evaluate(() => {
      const b = document.querySelector('.territory-focus-banner')
      const br = b.getBoundingClientRect()
      return [...b.children].every((el) => {
        const r = el.getBoundingClientRect()
        return r.left >= br.left - 1 && r.right <= br.right + 1
      })
    })
    expect(fit).toBe(true)
    await page.waitForTimeout(600)
    await page.screenshot({ path: `${dir}/banner-${i}.png` })
    await page.getByTestId('territory-focus-close').click()
    await expect(banner).toHaveCount(0)
    await expect(page.locator('.athlete-profile-content')).toBeVisible()
  }
})
