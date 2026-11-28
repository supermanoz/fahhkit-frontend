import { test, expect, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { VETERAN } from './mocks/personas.js'

// Shop > Heroes: the hero stands frameless on the screen background (no box),
// every hero's feet land on the same anchor, arrows sit on the page, and the name /
// button stay close to the stage. HERO_SHOTS=<dir> also writes screenshots.
const NAMES = ['Nova', 'Blaze', 'Bolt', 'Comet', 'Cyclone', 'Phantom', 'Pulse']
const HEROES = NAMES.map((name, i) => ({
  id: `hero-${name.toLowerCase()}-id`,
  name,
  tagline: `${name} runs on vibes`,
  backstory: 'Raised on the rooftops, trained on the streets.',
  limited: false,
  abilities: [],
  skins: [
    {
      id: `storeitem-hero-${name.toLowerCase()}`,
      category: 'HERO',
      name,
      heroId: `hero-${name.toLowerCase()}-id`,
      priceFahhcoin: i < 2 ? 0 : 500 + i * 100,
      assetUrl: null,
    },
  ],
}))
const SHOTS = process.env.HERO_SHOTS

async function openHeroes(page, context, vp) {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 27.7172, longitude: 85.324 })
  await seedSession(page, VETERAN)
  await page.route('**/v1/store/heroes/find', (r) =>
    r.fulfill(ok({ content: HEROES, totalElements: HEROES.length }))
  )
  await page.route(/\/v1\/store\/heroes\/(?!find$)[^/]+$/, (r) => {
    const id = r.request().url().split('/').pop()
    return r.fulfill(ok(HEROES.find((h) => h.id === id) || null))
  })
  await page.route('**/v1/store/owned', (r) =>
    r.fulfill(
      ok([
        { id: 'o1', storeItem: HEROES[0].skins[0], equipped: true },
        { id: 'o2', storeItem: HEROES[1].skins[0], equipped: false },
      ])
    )
  )
  await page.setViewportSize(vp)
  await page.goto('/game')
  await expect(page.locator('.game-loading-overlay')).toBeHidden({
    timeout: 60_000,
  })
  await page
    .getByText('Not now')
    .click({ timeout: 2500 })
    .catch(() => {})
  await page.locator('.game-menu-btn').click()
  await page.getByRole('button', { name: 'Shop', exact: true }).click()
  await expect(page.locator('.hero-roster-dots')).toBeVisible()
  await page.waitForTimeout(900)
}

test.describe('hero stage (no frame)', () => {
  test.beforeEach(async ({ browserName }, testInfo) => {
    void browserName
    test.skip(
      !['mobile-390', 'webkit-iphone14'].includes(testInfo.project.name),
      'sets its own viewports'
    )
    test.setTimeout(170_000)
  })

  for (const vp of [
    { width: 360, height: 640 },
    { width: 390, height: 844 },
    { width: 440, height: 956 },
  ]) {
    test(`all 7 heroes at ${vp.width}x${vp.height}`, async ({
      mockedPage: page,
      context,
    }) => {
      await openHeroes(page, context, vp)
      const rows = []
      for (let i = 0; i < NAMES.length; i++) {
        if (i > 0) {
          await page.locator('.hero-roster-arrow.is-next').click()
          await page.waitForTimeout(800)
        }
        if (SHOTS)
          await page.screenshot({
            path: `${SHOTS}/${vp.width}x${vp.height}-${i}-${NAMES[i]}.png`,
          })
        rows.push(
          await page.evaluate(() => {
            const b = (sel) =>
              document.querySelector(sel)?.getBoundingClientRect()
            const stage = b('.hero-card-stage')
            const fig = b('.hero-card .hero-stage-figure')
            const name = b('.hero-card-name')
            const prev = b('.hero-roster-arrow.is-prev')
            const next = b('.hero-roster-arrow.is-next')
            const dots = b('.hero-roster-dots')
            const card = document.querySelector('.hero-card-stage')
            const margin = parseFloat(
              getComputedStyle(card).getPropertyValue('--feet-margin')
            )
            const cw = stage.width
            const feetY = fig.bottom - margin * fig.height
            // platform centre: 2cqw + 11.34cqw above the card's inner bottom
            const platformY = stage.bottom - 0.02 * cw - 0.1134 * cw
            return {
              feetOffPlatform: feetY - platformY,
              feetX: fig.left + fig.width / 2,
              feetY: fig.bottom,
              stageBottom: stage.bottom,
              stageCx: stage.left + stage.width / 2,
              arrowsOnPage:
                prev.left >= 0 &&
                next.right <= innerWidth &&
                prev.right <= stage.left + stage.width / 2 &&
                next.left >= stage.left + stage.width / 2,
              artInside: (() => {
                const art = b('.hero-card .hero-stage-bg')
                return art.left >= 0 && art.right <= innerWidth
              })(),
              arrowMid: [prev, next].map(
                (a) => a.top + a.height / 2 - (stage.top + stage.height / 2)
              ),
              nameGap: name.top - stage.bottom,
              dotsGap: dots.top - stage.bottom,
              radius: getComputedStyle(card).borderRadius,
              border: getComputedStyle(card).borderTopWidth,
              shadow: getComputedStyle(card).boxShadow,
              overflow: getComputedStyle(card).overflow,
              bg: getComputedStyle(card).backgroundImage,
              hOverflow: document.documentElement.scrollWidth > innerWidth,
            }
          })
        )
      }
      for (const [i, r] of rows.entries()) {
        const label = NAMES[i]
        expect(r.hOverflow, label).toBe(false)
        expect(r.arrowsOnPage, `${label} arrows on the page`).toBe(true)
        expect(r.artInside, `${label} aura not cut at the sides`).toBe(true)
        for (const m of r.arrowMid) expect(Math.abs(m), label).toBeLessThan(4)
        // one anchor for every hero: feet at bottom-centre of the stage
        expect(Math.abs(r.feetX - r.stageCx), `${label} feet x`).toBeLessThan(3)
        expect(
          Math.abs(r.feetOffPlatform),
          `${label} feet on platform`
        ).toBeLessThan(3)
        expect(r.nameGap, `${label} name close to the stage`).toBeLessThan(20)
        expect(parseFloat(r.border), `${label} no border`).toBe(0)
        expect(parseFloat(r.radius), `${label} no radius`).toBe(0)
        expect(r.shadow, `${label} no shadow`).toBe('none')
        expect(r.overflow, `${label} no clipping`).toBe('visible')
        expect(r.bg, `${label} no backdrop`).toBe('none')
        expect(r.dotsGap, `${label} dots below the stage`).toBeGreaterThan(0)
      }
      // same feet position for all 7: every hero's feet on the platform centre
      const offs = rows.map((r) => r.feetOffPlatform)
      expect(Math.max(...offs) - Math.min(...offs)).toBeLessThan(3)
    })
  }
})
