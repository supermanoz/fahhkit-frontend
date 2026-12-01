import { test, expect, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { NEW_USER, VETERAN } from './mocks/personas.js'

// Signed in without a nickname -> blocking "pick your runner tag" popup (same
// NicknameCard as the Me tab). Screenshots in ./screenshots/nickname-required/.
async function openGame(page, context, persona) {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 27.7172, longitude: 85.324 })
  await seedSession(page, persona)
  await page.goto('/game')
  await expect(page.locator('.game-menu-btn')).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('.game-loading-overlay')).toBeHidden({
    timeout: 30_000,
  })
}

test.describe('Nickname required', () => {
  test('no nickname: popup blocks the game and cannot be dismissed', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    await page.route('**/v1/user/find/logged-in', (route) =>
      route.fulfill(ok(NEW_USER.user))
    )
    await openGame(page, context, NEW_USER)
    const modal = page.locator('.nickname-modal')
    await expect(modal).toBeVisible()
    await expect(modal.locator('.nickname-card')).toBeVisible()
    await page.waitForTimeout(600)
    await page.screenshot({
      path: `screenshots/nickname-required/${testInfo.project.name}-popup.png`,
    })
    await page.keyboard.press('Escape')
    await page.mouse.click(5, 5)
    await expect(modal).toBeVisible()
  })

  test('has nickname: no popup', async ({ mockedPage: page, context }) => {
    await openGame(page, context, VETERAN)
    await expect(page.locator('.nickname-modal')).toHaveCount(0)
  })
})
