import { test, expect, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { VETERAN } from './mocks/personas.js'

// "View all" in the territory popup opens the Territory history sheet. It
// must be opaque and on top: elementFromPoint anywhere lands inside the
// sheet, the popup underneath is hidden/inert, and Back restores it.
const PARCEL = {
  id: 9001,
  ownerId: VETERAN.id,
  ownerName: VETERAN.fullName,
  areaSqMeters: 123456,
  currentScore: 4321,
  geometry: [
    [
      [85.324, 27.7172],
      [85.3252, 27.7172],
      [85.3252, 27.7184],
      [85.324, 27.7184],
      [85.324, 27.7172],
    ],
  ],
}
const rows = Array.from({ length: 6 }, (_, i) => ({
  id: 100 + i,
  occurredAt: '2026-03-0' + (i + 1) + 'T08:00:00',
  mode: 'RUN',
  distanceMeters: 3000 + i * 100,
  areaGainedSqMeters: 5000 + i,
  currentlyHeld: i === 0,
}))

test('history sheet is opaque, on top, hides the popup, and Back restores it', async ({
  mockedPage: page,
  context,
}) => {
  test.setTimeout(120_000)
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 27.7172, longitude: 85.324 })
  await seedSession(page, VETERAN)
  await page.route('**/v1/territory/parcel/find', (r) =>
    r.fulfill(ok({ content: [PARCEL], totalElements: 1 }))
  )
  await page.route('**/v1/territory/history/find', (r) =>
    r.fulfill(ok({ content: rows, totalPages: 1, totalElements: rows.length }))
  )
  await page.goto('/game')
  await expect(page.locator('.game-loading-overlay')).toBeHidden({
    timeout: 60_000,
  })
  await page.locator('.game-menu-btn').click()
  await page.getByRole('button', { name: 'Me', exact: true }).click()
  await page.locator('.game-menu-list-row').first().click()
  const popup = page.locator('.game-territory-popup')
  await expect(popup).toBeVisible()
  await page.getByTestId('th-view-all').click()
  const sheet = page.getByTestId('territory-history-sheet')
  await expect(sheet).toBeVisible()
  await page.waitForTimeout(500) // slide-up finished

  const stray = await page.evaluate(() => {
    const sheet = document.querySelector(
      '[data-testid="territory-history-sheet"]'
    )
    const bg = getComputedStyle(sheet).backgroundColor
    const out = []
    const w = innerWidth
    const h = innerHeight
    for (const fx of [0.05, 0.3, 0.5, 0.7, 0.95])
      for (const fy of [0.05, 0.25, 0.5, 0.75, 0.95]) {
        const el = document.elementFromPoint(w * fx, h * fy)
        if (!el || !sheet.contains(el)) out.push(`${fx},${fy}`)
      }
    return { bg, out }
  })
  expect(stray.bg).not.toBe('rgba(0, 0, 0, 0)')
  expect(stray.out).toEqual([])
  await expect(popup).toBeHidden() // visibility: hidden while covered
  expect(await popup.evaluate((el) => !!el.closest('[inert]'))).toBe(true)

  await page.getByTestId('ths-back').click()
  await expect(sheet).toHaveCount(0)
  await expect(popup).toBeVisible()
  expect(await popup.evaluate((el) => !!el.closest('[inert]'))).toBe(false)
})
