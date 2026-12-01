import { test, expect, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { VETERAN } from './mocks/personas.js'

// Territory area is the backend's square meters shown in km² ("0.0028 km²"), the
// same everywhere: leaderboard row === that player's profile summary.
const CASES = [
  { id: 'a-zero', name: 'Zero Area', area: 0, text: '0 km²' },
  { id: 'a-small', name: 'Small Area', area: 2776, text: '0.0028 km²' },
  { id: 'a-large', name: 'Large Area', area: 1_250_000, text: '1.25 km²' },
  { id: 'a-null', name: 'Null Area', area: null, text: '0 km²' },
]

test('area text: same number on leaderboard row and profile, in km²', async ({
  mockedPage: page,
  context,
}, testInfo) => {
  test.setTimeout(120_000)
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 27.7172, longitude: 85.324 })
  await seedSession(page, VETERAN)
  await page.route('**/v1/leaderboard/individual/find', (route) =>
    route.fulfill(
      ok({
        content: CASES.map((c, i) => ({
          rank: i + 1,
          userId: c.id,
          fullName: c.name,
          areaSqMeters: c.area,
        })),
        totalElements: CASES.length,
      })
    )
  )
  for (const c of CASES) {
    await page.route(`**/v1/territory/profile/${c.id}`, (route) =>
      route.fulfill(
        ok({
          userId: c.id,
          fullName: c.name,
          totalAreaSqMeters: c.area,
          parcelCount: 1,
          level: 3,
          xp: 100,
          medals: [],
          equippedCosmetics: [],
          parcels: [],
        })
      )
    )
  }
  await page.goto('/game')
  await expect(page.locator('.game-loading-overlay')).toBeHidden({
    timeout: 60_000,
  })
  await page.locator('.game-menu-btn').click()
  await page.getByRole('button', { name: 'Leaderboard', exact: true }).click()
  await expect(page.locator('.lb-panel')).toBeVisible()
  const dir = `screenshots/area-format/${testInfo.project.name}`
  await page.screenshot({ path: `${dir}/leaderboard.png` })

  for (const c of CASES) {
    const row = page
      .locator('.lb-panel')
      .locator('.lb-row, .lb-podium-spot')
      .filter({ hasText: c.name.split(' ')[0] })
      .first()
    await expect(row).toContainText(c.text)
    await row.click()
    await expect(page.locator('.athlete-profile-content')).toBeVisible()
    await expect(
      page.locator('.athlete-profile-content .game-menu-summary-value')
    ).toHaveText(c.text)
    await page.waitForTimeout(900) // let the profile sheet finish sliding in
    await page.screenshot({ path: `${dir}/profile-${c.id}.png` })
    await page.locator('.athlete-profile-close').click()
    await expect(page.locator('.athlete-profile-overlay')).toBeHidden()
  }
})
