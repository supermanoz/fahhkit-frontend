import { test, expect, seedSession } from './fixtures/base.js'
import { VETERAN } from './mocks/personas.js'

// A run started from the menu (not resumed) must open in heading-up: the
// button reads "heading" (not "recenter"), and the map turns to the way the
// phone points as soon as the run starts.
test('fresh start: heading-up straight away, map follows the phone compass', async ({
  mockedPage: page,
  context,
}) => {
  test.skip(
    process.env.VITE_MAP_ROTATION === 'false',
    'map rotation flag is off'
  )
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 27.7172, longitude: 85.324 })
  await seedSession(page, VETERAN)
  await page.addLocatorHandler(page.locator('.idle-nudge-backdrop'), () =>
    page.getByText('Not now').click()
  )
  await page.goto('/game')
  await expect(page.locator('.game-hud-level')).toBeVisible({ timeout: 90_000 })
  await page.locator('.game-menu-btn').click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.getByRole('button', { name: 'Training', exact: true }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.locator('.game-run-card')).toBeVisible({ timeout: 30_000 })

  const btn = page.locator('.game-locate-btn')
  await expect(btn).toHaveAttribute('data-mode', 'heading')
  // Still heading after the start-up camera moves settle.
  await page.waitForTimeout(2500)
  await expect(btn).toHaveAttribute('data-mode', 'heading')

  // Phone pointing south-east (120 deg): the map turns so that is up.
  for (let i = 0; i < 20; i += 1) {
    await page.evaluate(() =>
      window.dispatchEvent(
        new DeviceOrientationEvent('deviceorientationabsolute', {
          alpha: 240,
          beta: 0,
          gamma: 0,
          absolute: true,
        })
      )
    )
    await page.waitForTimeout(100)
  }
  await expect
    .poll(() =>
      page.evaluate(() => {
        const t = getComputedStyle(
          document.querySelector('.territory-map-tilt')
        ).transform
        if (!t || t === 'none') return 0
        const [a, b] = t
          .match(/matrix\(([^)]+)\)/)[1]
          .split(',')
          .map(Number)
        return Math.round((Math.atan2(b, a) * 180) / Math.PI)
      })
    )
    .toBeCloseTo(-120, -1)
})
