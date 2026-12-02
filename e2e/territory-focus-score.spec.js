import { test, expect, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { VETERAN } from './mocks/personas.js'
import {
  PLAYER,
  mockNearParcels,
  openOwnerPopup,
  parcelNorthOfPlayer,
} from './fixtures/ownerPopup.js'

// "Viewing territory" bar (opened from a Territory history row inside the
// owner popup - its only entry point): area pill + run-score pill (the
// parcel's currentScore, "—" when unknown), nothing overflows, Back stays
// visible and returns to the owner popup.
for (const [label, currentScore, area, score] of [
  ['with a score', 505.6, '0.040 km²', '506'],
  ['without a score', undefined, '0.040 km²', '—'],
]) {
  test(`focus bar shows area + score pills, fits, Back reopens the popup (${label})`, async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    test.setTimeout(90_000)
    await context.grantPermissions(['geolocation'])
    await context.setGeolocation(PLAYER)
    await seedSession(page, VETERAN)
    await page.route('**/v1/territory/history/find', (route) =>
      route.fulfill(ok({ content: [], totalPages: 1 }))
    )
    await mockNearParcels(page, [
      { ...parcelNorthOfPlayer('p0', 'u1'), currentScore },
    ])
    await page.goto('/game')
    await expect(page.locator('.game-loading-overlay')).toBeHidden({
      timeout: 60_000,
    })
    await openOwnerPopup(page)
    await page.getByTestId('th-show-on-map').first().click()

    const banner = page.getByTestId('territory-focus-banner')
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
    await page.screenshot({
      path: `screenshots/territory-focus-score/${testInfo.project.name}/banner-${label.replace(/ /g, '-')}.png`,
    })
    await page.getByTestId('territory-focus-close').click()
    await expect(banner).toHaveCount(0)
    await expect(page.getByTestId('territory-popup')).toBeVisible()
  })
}
