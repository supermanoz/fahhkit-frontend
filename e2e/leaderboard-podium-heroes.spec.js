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

  // No platform anywhere; every spot keeps hero, pill, avatar in that order.
  await expect(page.locator('.lb-podium-plat')).toHaveCount(0)

  // At phone widths 360-430: nothing clips, the ground shadow (the sprite's
  // ::before, ~5% below its box) clears the pill, the pill clears the avatar.
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 844 })
    const geom = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth
      const spots = [...document.querySelectorAll('.lb-podium-spot')].map(
        (s) => {
          const r = s.getBoundingClientRect()
          const sprite = s
            .querySelector('.animated-sprite')
            .getBoundingClientRect()
          const pill = s
            .querySelector('.lb-podium-place')
            .getBoundingClientRect()
          const avatar = s
            .querySelector('.lb-podium-avatar-wrap')
            .getBoundingClientRect()
          return {
            left: r.left,
            right: r.right,
            spriteLeft: sprite.left,
            spriteRight: sprite.right,
            shadowBottom: sprite.bottom + sprite.height * 0.05,
            pillTop: pill.top,
            pillBottom: pill.bottom,
            pillLeft: pill.left,
            pillRight: pill.right,
            avatarTop: avatar.top,
          }
        }
      )
      return { vw, spots, scrollW: document.documentElement.scrollWidth }
    })
    expect(geom.scrollW, `${width}: no horizontal scroll`).toBeLessThanOrEqual(
      geom.vw
    )
    for (const s of geom.spots) {
      expect(s.left).toBeGreaterThanOrEqual(0)
      expect(s.right).toBeLessThanOrEqual(geom.vw)
      expect(s.spriteLeft).toBeGreaterThanOrEqual(0)
      expect(s.spriteRight).toBeLessThanOrEqual(geom.vw)
      expect(s.pillLeft).toBeGreaterThanOrEqual(s.left)
      expect(s.pillRight).toBeLessThanOrEqual(s.right)
      expect(s.pillTop).toBeGreaterThanOrEqual(s.shadowBottom)
      expect(s.avatarTop).toBeGreaterThanOrEqual(s.pillBottom + 2) // + pill's 2px shadow
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })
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
