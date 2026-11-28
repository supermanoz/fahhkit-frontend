import { test, expect, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { VETERAN } from './mocks/personas.js'

// Legacy / brand-new accounts: the XP bar and the coin pill must never vanish
// or lie. Missing data -> level 1 / 0 XP; unknown wallet -> a dash (never a
// made-up 0); a failed read shows a tap-to-retry note and recovers.
const PROFILE_PATH = '**/v1/territory/profile'

async function boot(page, context) {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 27.7172, longitude: 85.324 })
  await seedSession(page, VETERAN)
  await page.addLocatorHandler(page.locator('.idle-nudge-backdrop'), () =>
    page.getByText('Not now').click()
  )
}
async function openGame(page) {
  await page.goto('/game')
  // gone from the DOM (the intro fade can still intercept taps while hidden-ish)
  await expect(page.locator('.game-loading-overlay')).toHaveCount(0, {
    timeout: 90_000,
  })
  // the intro can re-mount the overlay right after: wait until it stays gone
  await page.waitForTimeout(3000)
  await expect(page.locator('.game-loading-overlay')).toHaveCount(0, {
    timeout: 60_000,
  })
}
const coin = (page) => page.locator('.game-hud-stat-coin .game-hud-value')

test.describe('legacy-shaped profiles in the HUD', () => {
  test.setTimeout(120_000)

  test('null xp/level + string balance: bar at level 1 / 0 XP, coins shown', async ({
    mockedPage: page,
    context,
  }) => {
    await boot(page, context)
    await page.route(PROFILE_PATH, (r) =>
      r.fulfill(
        ok({
          userId: VETERAN.id,
          level: null,
          xp: null,
          totalAreaSqMeters: null,
          parcelCount: null,
          fahhcoinBalance: '250',
          medals: null,
          equippedCosmetics: null,
        })
      )
    )
    await openGame(page)
    await expect(page.locator('.game-hud-level')).toBeVisible()
    await expect(page.locator('.game-hud-level-num')).toHaveText('1')
    await expect(coin(page)).toHaveText('250')
    await expect(page.getByTestId('progress-retry')).toHaveCount(0)
  })

  test('profile request fails: XP bar still shown, coins a dash, tap-to-retry recovers', async ({
    mockedPage: page,
    context,
  }) => {
    page.allowFailedRequests = true // the 500s are the point of this test
    await boot(page, context)
    let healthy = false
    await page.route(PROFILE_PATH, (r) =>
      healthy
        ? r.fulfill(
            ok({
              userId: VETERAN.id,
              level: 4,
              xp: 700,
              fahhcoinBalance: 1234,
              medals: [],
              equippedCosmetics: [],
            })
          )
        : r.fulfill({ status: 500, body: '{"message":"boom"}' })
    )
    await openGame(page)
    // never hidden, never a fake balance
    await expect(page.locator('.game-hud-level')).toBeVisible()
    await expect(page.locator('.game-hud-level-num')).toHaveText('1')
    await expect(coin(page)).toHaveText('—')
    const retry = page.getByTestId('progress-retry')
    await expect(retry).toBeVisible()
    await expect(retry).toContainText('tap to retry')
    // the server recovers; one tap loads the real numbers
    healthy = true
    await retry.dispatchEvent('click') // a weather toast can cover it
    await expect(page.locator('.game-hud-level-num')).toHaveText('4')
    await expect(coin(page)).toHaveText('1,234')
    await expect(retry).toHaveCount(0)
  })

  test('another new player: profile still renders in full when the server fails', async ({
    mockedPage: page,
    context,
  }) => {
    page.allowFailedRequests = true
    await boot(page, context)
    await page.route('**/v1/leaderboard/individual/find', (r) =>
      r.fulfill(
        ok({
          content: [1, 2, 3, 4, 5].map((n) => ({
            rank: n,
            userId: `new${n}`,
            fullName: `Newbie ${n}`,
            nickname: null,
            areaSqMeters: 0,
          })),
          totalPages: 1,
          totalElements: 5,
        })
      )
    )
    // the backend NPE: 500 for a player with a half-filled profile row
    await page.route('**/v1/territory/profile/new4', (r) =>
      r.fulfill({ status: 500, body: '{"message":"boom"}' })
    )
    await page.route('**/v1/territory/history/find', (r) =>
      r.fulfill(ok({ content: [], totalPages: 1 }))
    )
    await openGame(page)
    await page.locator('.game-menu-btn').dispatchEvent('click')
    await page
      .getByRole('button', { name: 'Leaderboard', exact: true })
      .dispatchEvent('click')
    const row = page.locator('.lb-panel .lb-row').first()
    await expect(row).toBeVisible()
    await page.waitForTimeout(1000) // the sheet slides in
    await row.scrollIntoViewIfNeeded()
    await row.tap({ force: true })
    const panel = page.locator('.athlete-profile-content')
    await expect(panel).toBeVisible()
    // not just an avatar + error: the hero stage, level 1 and the stats render
    // the client retries a 5xx a few times before giving up, so allow for that
    await expect(panel.locator('.hero-stage')).toBeVisible({ timeout: 45_000 })
    await expect(panel.locator('.game-hud-level-num')).toHaveText('1')
    await expect(panel.getByTestId('profile-load-error')).toContainText(
      'Something went wrong. Try again.'
    )
    await expect(
      panel.getByRole('button', { name: 'Retry' }).first()
    ).toBeVisible()
  })
})
