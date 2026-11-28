import { test, expect, seedSession } from './fixtures/base.js'
import { VETERAN } from './mocks/personas.js'

// The idle popup shows the Guru Monk "fly" animation: the sheet is only
// requested when the popup is about to show (not at startup), the monk sits
// centred above the text with nothing cropped or overlapping it, and the
// sheet is released again on dismiss.
test('idle popup: Guru Monk, lazy sheet, centred, not cropped', async ({
  mockedPage: page,
  context,
}) => {
  const sheetRequests = []
  page.on('request', (r) => {
    if (/gurumonk_fly/.test(r.url())) sheetRequests.push(r.url())
  })
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 27.7172, longitude: 85.324 })
  await seedSession(page, VETERAN)
  await page.goto('/game')
  await expect(page.locator('.game-loading-overlay')).toBeHidden({
    timeout: 60_000,
  })
  expect(sheetRequests).toHaveLength(0) // nothing preloaded

  await expect(page.locator('.idle-nudge')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('guru-monk')).toBeVisible()
  await expect(page.locator('.guru-monk .animated-sprite-canvas')).toHaveCSS(
    'opacity',
    '1',
    { timeout: 15_000 }
  )
  expect(sheetRequests.length).toBeGreaterThan(0) // fetched for the popup

  const g = await page.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect()
    const card = r('.idle-nudge')
    const monk = r('.guru-monk .animated-sprite')
    const text = r('.idle-nudge-shout')
    const box = r('.idle-nudge-character')
    return { card, monk, text, box, vw: innerWidth }
  })
  const cx = (b) => (b.left + b.right) / 2
  expect(Math.abs(cx(g.monk) - cx(g.card))).toBeLessThanOrEqual(2) // centred
  expect(g.monk.top).toBeGreaterThanOrEqual(0)
  expect(g.monk.left).toBeGreaterThanOrEqual(0)
  expect(g.monk.right).toBeLessThanOrEqual(g.vw)
  expect(g.monk.bottom).toBeLessThanOrEqual(g.text.top) // clear of the text
  expect(g.monk.bottom).toBeLessThanOrEqual(g.box.bottom + 1) // inside its box
  // no per-frame CSS filter on the animated character box
  expect(
    await page
      .locator('.idle-nudge-character')
      .evaluate((el) => getComputedStyle(el).filter)
  ).toBe('none')

  await page.getByText('Not now').click()
  await expect(page.locator('.idle-nudge')).toHaveCount(0)
})
