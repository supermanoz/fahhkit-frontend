import { test, expect } from './fixtures/base.js'

// Club tab layout at 360px: stat labels and inputs are never clipped.
// Needs a persona in a club; skipped when the mock persona has none.
test('club inputs and stat labels are not clipped @360', async ({
  mockedPage: page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-390', 'sets its own viewport')
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/game')
  const stats = page.locator('.club-stat-label')
  test.skip((await stats.count()) === 0, 'persona has no club')
  const bad = await page.evaluate(() => {
    const out = []
    document
      .querySelectorAll(
        '.club-stat-label, .club-page input, .club-page textarea'
      )
      .forEach((el) => {
        if (el.scrollWidth > el.clientWidth + 1)
          out.push(el.className + ': ' + el.scrollWidth + '>' + el.clientWidth)
        if (
          el.matches('input, textarea') &&
          parseFloat(getComputedStyle(el).fontSize) < 16
        )
          out.push('font<16: ' + el.className)
      })
    return out
  })
  expect(bad).toEqual([])
})
