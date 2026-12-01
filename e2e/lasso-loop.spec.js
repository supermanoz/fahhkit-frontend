import { test, expect } from './fixtures/base.js'

// Lasso run (A -> B lead-in, loop closing at B): the real map shades only the
// claimed loop and the copy matches the verdict. Screenshots in
// screenshots/lasso-loop/.
const OUT = 'screenshots/lasso-loop'

for (const [name, side, expectText] of [
  ['accepted-100m-loop', 100, /claimed/],
  ['too-small-30m-loop', 30, /needed/],
]) {
  test(`lasso ${name}`, async ({ page }) => {
    await page.goto('/e2e/previews/lasso-loop.html')
    await page.waitForFunction(() => window.__ready)
    await page.evaluate((s) => window.__show(s), side)
    await expect(page.getByTestId('hint')).toContainText(expectText)
    await page.waitForTimeout(1500)
    const diag = await page.evaluate(() => window.__diag)
    console.log(name, JSON.stringify(diag))
    if (side === 100) {
      await expect(page.getByTestId('claim-note')).toHaveText(
        'Shaded = claimed territory'
      )
    } else {
      await expect(page.getByTestId('claim-note')).toHaveCount(0)
    }
    await page.screenshot({ path: `${OUT}/${name}.png` })
  })
}
