import { test, expect, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { VETERAN } from './mocks/personas.js'
import {
  PLAYER,
  mockNearParcels,
  openOwnerPopup,
  parcelNorthOfPlayer,
} from './fixtures/ownerPopup.js'

// The territory view (the "Viewing territory" banner + outline) opens ONLY
// from a Territory history row inside the owner popup.
const ring = (x, y) => [
  [x, y],
  [x + 0.004, y],
  [x + 0.004, y + 0.004],
  [x, y + 0.004],
]
const HISTORY = {
  content: [0, 1].map((i) => ({
    id: `h${i}`,
    occurredAt: '2026-11-2' + i + 'T06:00:00',
    mode: 'TERRITORY_CAPTURE',
    areaGainedSqMeters: 10000,
    currentlyHeld: i === 0,
    outline: ring(85.3 + i * 0.01, 27.7),
  })),
  totalPages: 1,
}

async function boot(page, context) {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation(PLAYER)
  await seedSession(page, VETERAN)
  await page.route('**/v1/territory/history/find', (route) =>
    route.fulfill(ok(HISTORY))
  )
}

test('tapping the map / opening the owner popup does not open the territory view; a history row does, and Back returns to the popup', async ({
  mockedPage: page,
  context,
}) => {
  test.setTimeout(90_000)
  await boot(page, context)
  await mockNearParcels(page, [parcelNorthOfPlayer('p0', 'u1')])
  await page.goto('/game')
  await expect(page.locator('.game-loading-overlay')).toBeHidden({
    timeout: 60_000,
  })
  const popup = await openOwnerPopup(page)
  await page.waitForTimeout(2500) // long enough for any auto-open to show
  await expect(page.getByTestId('territory-focus-banner')).toHaveCount(0)
  await expect(page.locator('.territory-map.is-focus-locked')).toHaveCount(0)
  // the popup keeps its own actions
  await expect(popup.getByTestId('tp-run')).toBeVisible()
  await expect(popup.getByTestId('tp-profile')).toBeVisible()

  await page.getByTestId('th-show-on-map').first().click()
  await expect(page.getByTestId('territory-focus-banner')).toBeVisible()
  await page.getByTestId('territory-focus-close').click()
  await expect(page.getByTestId('territory-focus-banner')).toHaveCount(0)
  await expect(popup).toBeVisible()
})

test('the leaderboard profile never opens the territory view', async ({
  mockedPage: page,
  context,
}) => {
  test.setTimeout(90_000)
  await boot(page, context)
  const entries = [1, 2, 3, 4].map((r) => ({
    rank: r,
    userId: r === 4 ? 'u1' : `top${r}`,
    fullName: `Runner ${r}`,
    areaSqMeters: 99000 - r,
  }))
  await page.route('**/v1/leaderboard/individual/top**', (route) =>
    route.fulfill(ok(entries))
  )
  await page.route('**/v1/leaderboard/individual/find', (route) =>
    route.fulfill(ok({ content: entries, totalPages: 1, totalElements: 4 }))
  )
  await page.route('**/v1/territory/profile/u1', (route) =>
    route.fulfill(
      ok({
        userId: 'u1',
        fullName: 'Runner 4',
        totalAreaSqMeters: 90000,
        parcelCount: 1,
        level: 7,
        xp: 900,
        medals: [],
        equippedCosmetics: [],
        parcels: [
          {
            id: 'p0',
            ownerId: 'u1',
            areaSqMeters: 12000,
            geometry: [ring(85.3, 27.7)],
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
  await expect(page.getByTestId('territory-history')).toBeVisible()
  await expect(page.getByTestId('th-row').first()).toBeVisible()
  await expect(page.getByTestId('th-show-on-map')).toHaveCount(0)
  await page.getByTestId('th-row').first().click()
  await page.waitForTimeout(800)
  await expect(page.getByTestId('territory-focus-banner')).toHaveCount(0)
})
