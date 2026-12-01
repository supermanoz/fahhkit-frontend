import { test, expect, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { VETERAN } from './mocks/personas.js'

const HEROES = [
  { id: 'hero-nova-id', name: 'Nova', price: 0 },
  { id: 'hero-blaze-id', name: 'Blaze', price: 0 },
  { id: 'hero-cyclone-id', name: 'Cyclone', price: 500 },
].map((h) => ({
  id: h.id,
  name: h.name,
  tagline: `${h.name} runs on vibes`,
  backstory: 'Raised on the rooftops, trained on the streets.',
  limited: false,
  abilities: [],
  skins: [
    {
      id: `storeitem-hero-${h.name.toLowerCase()}`,
      category: 'HERO',
      name: h.name,
      heroId: h.id,
      priceFahhcoin: h.price,
      assetUrl: null,
    },
  ],
}))

// Shop adapts to the screen height: on tall phones the hero stage grows so
// the lower third is not empty; on short phones nothing is clipped and the
// layout is the old fixed one (stage 340px under 521px wide).
const VIEWPORTS = [
  { w: 360, h: 640, tall: false },
  // 667 -> 668: at exactly 375x667 maplibre throws in _calcMatrices on load
  // (reproduces without the Shop changes; a map bug, not a Shop one).
  { w: 375, h: 668, tall: false },
  { w: 390, h: 844, tall: true },
  { w: 412, h: 915, tall: true },
  { w: 430, h: 932, tall: true },
  { w: 768, h: 1024, tall: true, tablet: true },
]

for (const vp of VIEWPORTS) {
  test(`shop fills ${vp.w}x${vp.h}`, async ({ mockedPage: page, context }) => {
    await context.grantPermissions(['geolocation'])
    await context.setGeolocation({ latitude: 27.7172, longitude: 85.324 })
    await seedSession(page, VETERAN)
    await page.route('**/v1/store/heroes/find', (route) =>
      route.fulfill(ok({ content: HEROES, totalElements: HEROES.length }))
    )
    await page.route(/\/v1\/store\/heroes\/(?!find$)[^/]+$/, (route) => {
      const id = route.request().url().split('/').pop()
      return route.fulfill(ok(HEROES.find((h) => h.id === id) || null))
    })
    await page.route('**/v1/store/owned', (route) =>
      route.fulfill(
        ok([
          { id: 'o1', storeItem: HEROES[0].skins[0], equipped: true },
          { id: 'o2', storeItem: HEROES[1].skins[0], equipped: false },
        ])
      )
    )
    await page.setViewportSize({ width: vp.w, height: vp.h })
    await page.goto('/game')
    await expect(page.locator('.game-loading-overlay')).toBeHidden({
      timeout: 60_000,
    })
    await page.locator('.game-menu-btn').click()
    await page.getByRole('button', { name: 'Shop', exact: true }).click()
    await expect(page.locator('.hero-roster-dots')).toBeVisible()
    await page.waitForTimeout(600)

    const m = await page.evaluate(() => {
      const r = (sel) => document.querySelector(sel)?.getBoundingClientRect()
      const stage = r('.hero-roster-stage')
      const within = (el, box) =>
        el.top >= box.top - 1 &&
        el.bottom <= box.bottom + 1 &&
        el.left >= box.left - 1 &&
        el.right <= box.right + 1
      const name = r('.hero-card-name')
      const foot = r('.hero-card-foot, .hero-card-equip-btn')
      const sheet = document.querySelector('.game-menu-sheet')
      return {
        vh: innerHeight,
        vw: innerWidth,
        stageH: document
          .querySelector('.hero-card-stage')
          .getBoundingClientRect().height,
        extra: 0,
        dotsBottom: r('.hero-roster-dots').bottom,
        nameIn: name ? within(name, stage) : true,
        footIn: foot ? within(foot, stage) : true,
        arrowsAligned: ['.is-prev', '.is-next'].every((s) => {
          const a = r(`.hero-roster-arrow${s}`)
          return a.top >= stage.top - 1 && a.bottom <= stage.bottom + 1
        }),
        hOverflow: document.documentElement.scrollWidth > innerWidth,
        sheetHOverflow: sheet.scrollWidth > sheet.clientWidth,
        scrolls: sheet.scrollHeight - sheet.clientHeight,
      }
    })
    expect(m.hOverflow || m.sheetHOverflow).toBe(false)
    expect(m.nameIn).toBe(true)
    expect(m.footIn).toBe(true)
    expect(m.arrowsAligned).toBe(true)
    // Vertical spacing only: the stage never changes size.
    expect(Math.abs(m.stageH - (vp.w > 520 ? 278 : 238))).toBeLessThan(4)
    if (vp.tall) {
      expect(m.vh - m.dotsBottom).toBeLessThanOrEqual(vp.tablet ? 460 : 150)
    } else {
      expect(m.scrolls).toBeLessThanOrEqual(2) // same 2px as before this change
    }
    // other Shop tabs share the same rule: no horizontal overflow
    for (const label of ['Territory', 'Trail']) {
      await page.getByRole('button', { name: label, exact: true }).click()
      await page.waitForTimeout(300)
      const o = await page.evaluate(() => {
        const sheet = document.querySelector('.game-menu-sheet')
        return sheet.scrollWidth > sheet.clientWidth
      })
      expect(o, label).toBe(false)
    }
  })
}
