import fs from 'node:fs'
import { test, expect, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { VETERAN, CAPTAIN, INDIVIDUAL_LEADERBOARD } from './mocks/personas.js'

// Activity streak: the badge next to the name on Me (5 shows, 0 hides), on a
// public profile (12), and the "N day streak" pop on the post-run result.
// 390x844, mocked API; screenshots in screenshots/streak/.
const OUT = 'screenshots/streak'

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-390', 'one fixed viewport')
  fs.mkdirSync(OUT, { recursive: true })
  await page.setViewportSize({ width: 390, height: 844 })
})

async function openMe(page, streakCount) {
  await seedSession(page, VETERAN)
  await page.route('**/v1/territory/profile', (route) =>
    route.fulfill(ok({ ...VETERAN.territoryProfile, streakCount }))
  )
  await page.route('**/v1/user/find/logged-in', (route) =>
    route.fulfill(ok({ ...VETERAN.user, streakCount }))
  )
  await page.goto('/game')
  await expect(page.locator('.game-loading-overlay')).toBeHidden({
    timeout: 30_000,
  })
  await page.locator('.game-menu-btn').click()
  await page.getByRole('button', { name: 'Me', exact: true }).first().click()
  await expect(page.locator('.game-menu-player-name').first()).toBeVisible()
}

test.describe('streak badge', () => {
  test.beforeEach(async ({ context }) => {
    await context.grantPermissions(['geolocation'])
    await context.setGeolocation({ latitude: 27.7172, longitude: 85.324 })
  })

  test('Me with a 5 streak: badge right of the name, same row', async ({
    mockedPage: page,
  }) => {
    await openMe(page, 5)
    const badge = page.locator(
      '.game-menu-player-name [data-testid=streak-badge]'
    )
    await expect(badge).toHaveText('5')
    // Measured together, once the sheet has stopped moving.
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const n = document
            .querySelector('.game-menu-player-name-text')
            .getBoundingClientRect()
          const bd = document
            .querySelector('.game-menu-player-name [data-testid=streak-badge]')
            .getBoundingClientRect()
          return {
            right: bd.left >= n.right - 1,
            sameRow:
              Math.abs(bd.top + bd.height / 2 - (n.top + n.height / 2)) < 12,
            inside: bd.right <= window.innerWidth,
          }
        })
      )
      .toEqual({ right: true, sameRow: true, inside: true })
    await page.screenshot({ path: `${OUT}/me-streak-5.png` })
  })

  test('Me with a 0 streak: no badge', async ({ mockedPage: page }) => {
    await openMe(page, 0)
    await expect(page.locator('[data-testid=streak-badge]')).toHaveCount(0)
    await page.screenshot({ path: `${OUT}/me-streak-0.png` })
  })

  test('public profile with a 12 streak', async ({ mockedPage: page }) => {
    await seedSession(page, CAPTAIN)
    await page.route('**/v1/user/find/logged-in', (route) =>
      route.fulfill(ok(CAPTAIN.user))
    )
    await page.route('**/v1/territory/profile', (route) =>
      route.fulfill(ok(CAPTAIN.territoryProfile))
    )
    await page.route('**/v1/leaderboard/individual/find', (route) =>
      route.fulfill(
        ok({
          content: INDIVIDUAL_LEADERBOARD,
          totalElements: INDIVIDUAL_LEADERBOARD.length,
        })
      )
    )
    await page.route('**/v1/leaderboard/individual/top?**', (route) =>
      route.fulfill(ok(INDIVIDUAL_LEADERBOARD))
    )
    await page.route(`**/v1/territory/profile/${VETERAN.id}`, (route) =>
      route.fulfill(ok({ ...VETERAN.territoryProfile, streakCount: 12 }))
    )
    await page.goto('/game')
    await expect(page.locator('.game-loading-overlay')).toBeHidden({
      timeout: 30_000,
    })
    await page.locator('.game-menu-btn').click()
    await page.getByRole('button', { name: 'Leaderboard' }).click()
    await page.locator('.lb').getByText('Veteran').first().click()
    const badge = page.locator(
      '.athlete-profile-content [data-testid=streak-badge]'
    )
    await expect(badge).toHaveText('12')
    await page.waitForTimeout(1200) // let the profile slide-in finish
    await page.screenshot({ path: `${OUT}/public-profile-streak-12.png` })
  })
})

test('result popup shows the "N day streak" pop when it went up', async ({
  page,
}) => {
  await page.goto('/e2e/previews/streak-result.html')
  await page.waitForFunction(() => window.__ready)
  const run = {
    id: 7,
    points: Array.from({ length: 24 }, (_, i) => ({
      lat: 27.7172 + Math.sin((i / 24) * 6.28) * 0.004,
      lng: 85.324 + Math.cos((i / 24) * 6.28) * 0.005,
    })),
    distance: 5230,
    duration: 1800,
    avgPace: 5.73,
  }
  await page.evaluate(
    (r) =>
      window.__rewards({
        run: r,
        xpReward: {
          beforeLevel: 3,
          beforeXp: 100,
          afterLevel: 3,
          afterXp: 180,
        },
        streakUp: { count: 6 },
      }),
    run
  )
  const pop = page.getByTestId('run-streak-pop')
  await expect(pop).toHaveText('6 day streak')
  await page.waitForTimeout(1800)
  await page.screenshot({ path: `${OUT}/result-popup-streak-up.png` })

  // And no pop when the streak did not move.
  await page.evaluate(
    (r) => window.__rewards({ run: r, streakUp: null, mode: 'training' }),
    run
  )
  await expect(page.getByTestId('run-streak-pop')).toHaveCount(0)
})
