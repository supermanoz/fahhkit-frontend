import { test, expect } from '@playwright/test'

// Top-3 podium: each hero plays its equipped emote (idle when none) on a
// platform. Rendered through e2e/previews/leaderboard-heroes.html with the
// real sprite sheets. Screenshots: ./screenshots/leaderboard-podium-heroes/.
const SHOT_DIR = 'screenshots/leaderboard-podium-heroes'

test('podium heroes: laid out, animating, no overflow, paused when hidden', async ({
  page,
}, testInfo) => {
  await page.goto('/e2e/previews/leaderboard-heroes.html')
  await expect(page).toHaveTitle('ready')

  const heroes = page.locator('[data-testid="lb-podium-hero"]')
  await expect(heroes).toHaveCount(3)

  // Every hero reaches a drawing canvas (shown = opacity 1), staggered.
  const shown = () =>
    page.evaluate(
      () =>
        [...document.querySelectorAll('.lb-podium-hero canvas')].filter(
          (c) => getComputedStyle(c).opacity === '1'
        ).length
    )
  await expect.poll(shown, { timeout: 15_000 }).toBe(3)

  // Nothing overflows the podium columns or the viewport horizontally.
  const geom = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth
    const spots = [...document.querySelectorAll('.lb-podium-spot')].map((s) => {
      const r = s.getBoundingClientRect()
      const hero = s.querySelector('.lb-podium-hero').getBoundingClientRect()
      const plat = s.querySelector('.lb-podium-plat').getBoundingClientRect()
      return {
        left: r.left,
        right: r.right,
        heroBottom: hero.bottom,
        platTop: plat.top,
        platBottom: plat.bottom,
        sprite: s.querySelector('.animated-sprite')?.getBoundingClientRect(),
      }
    })
    return { vw, spots, scrollW: document.documentElement.scrollWidth }
  })
  expect(geom.scrollW).toBeLessThanOrEqual(geom.vw)
  for (const s of geom.spots) {
    expect(s.left).toBeGreaterThanOrEqual(0)
    expect(s.right).toBeLessThanOrEqual(geom.vw)
    // Feet stand on the platform: the hero box ends within the platform.
    expect(s.heroBottom).toBeGreaterThan(s.platTop)
    expect(s.heroBottom).toBeLessThan(s.platBottom)
    expect(s.sprite.right).toBeLessThanOrEqual(geom.vw)
    expect(s.sprite.left).toBeGreaterThanOrEqual(0)
  }
  await page.screenshot({
    path: `${SHOT_DIR}/${testInfo.project.name}-podium.png`,
  })

  // Scrolled out of view -> the sprite stops (canvas released).
  await page.evaluate(() => {
    const filler = document.createElement('div')
    filler.style.height = '3000px'
    document.querySelector('.lb-panel').prepend(filler)
    document.querySelector('.lb-panel').scrollTop = 2900
  })
  await expect.poll(shown, { timeout: 8_000 }).toBe(0)
})
