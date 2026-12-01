import fs from 'node:fs'
import { test, expect, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { VETERAN } from './mocks/personas.js'

// Shop fits the screen height on every phone: extra height is split between
// the hero stage (grows, aspect ratio kept) and the gaps, the bottom group
// (name, button, dots) stays anchored near the bottom. 360x640 is the
// reference layout and must not move (compared with e2e/baselines/).
// SHOP_BASELINE=1 re-records the 360x640 baseline.
const BASELINE = 'e2e/baselines/shop-360x640.json'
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

const VIEWPORTS = [
  { w: 360, h: 640 },
  // 667 -> 668: maplibre throws in _calcMatrices at exactly 375x667 (a map
  // bug that reproduces without any Shop change).
  { w: 375, h: 668 },
  { w: 390, h: 844 },
  { w: 393, h: 852 },
  { w: 402, h: 874 },
  { w: 412, h: 915 },
  { w: 430, h: 932 },
  { w: 440, h: 956 },
  { w: 768, h: 1024, tablet: true },
]

async function openShop(page, context, vp) {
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
  await page.setViewportSize({ width: vp.w, height: vp.h })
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
  await page.waitForTimeout(700)
}

const measure = (page) =>
  page.evaluate(() => {
    const q = (sel) => document.querySelector(sel)
    const r = (sel) => {
      const b = q(sel)?.getBoundingClientRect()
      return (
        b && {
          top: b.top,
          bottom: b.bottom,
          left: b.left,
          right: b.right,
          w: b.width,
          h: b.height,
        }
      )
    }
    const sheet = q('.game-menu-sheet')
    const cs = getComputedStyle(sheet)
    const safeBottom = parseFloat(cs.paddingBottom) - 24
    const img = q('.hero-card .hero-figure-portrait')
    return {
      vw: innerWidth,
      vh: innerHeight,
      safeBottom,
      wallet: r('.game-shop-wallet'),
      tabs: r('.game-shop-tabs'),
      stage: r('.hero-roster-stage'),
      name: r('.hero-card-name'),
      equip: r('.hero-card-equip-btn, .hero-card-foot'),
      dots: r('.hero-roster-dots'),
      img: img && {
        w: img.clientWidth,
        h: img.clientHeight,
        nw: img.naturalWidth,
        nh: img.naturalHeight,
      },
      imgBox: r('.hero-card .hero-figure-portrait'),
      sheetScrolls: sheet.scrollHeight > sheet.clientHeight + 1,
      hOverflow:
        document.documentElement.scrollWidth > innerWidth ||
        sheet.scrollWidth > sheet.clientWidth,
    }
  })

test.describe('shop fits the screen height', () => {
  test.beforeEach(async ({ browserName }, testInfo) => {
    void browserName
    test.skip(
      !['mobile-390', 'webkit-iphone14'].includes(testInfo.project.name),
      'sets its own viewports'
    )
    test.setTimeout(150_000)
  })

  for (const vp of VIEWPORTS) {
    test(`${vp.w}x${vp.h}`, async ({ mockedPage: page, context }) => {
      await openShop(page, context, vp)
      const m = await measure(page)
      if (process.env.SHOP_DUMP)
        console.log(
          `DUMP ${vp.w}x${vp.h} stageH=${Math.round(m.stage.h)} dotsBottom=${Math.round(m.dots.bottom)} empty=${Math.round(m.vh - m.safeBottom - m.dots.bottom)} (${((100 * (m.vh - m.safeBottom - m.dots.bottom)) / m.vh).toFixed(1)}%) scrolls=${m.sheetScrolls} wallet=${Math.round(m.wallet.top)} tabs=${Math.round(m.tabs.top)}-${Math.round(m.tabs.bottom)} stage=${Math.round(m.stage.top)}-${Math.round(m.stage.bottom)} name=${Math.round(m.name.top)} equip=${Math.round(m.equip.top)}-${Math.round(m.equip.bottom)} dots=${Math.round(m.dots.top)}`
        )
      expect(m.hOverflow, 'no horizontal overflow').toBe(false)

      // Everything stays inside the stage / on screen.
      expect(m.dots.bottom).toBeLessThanOrEqual(m.vh)
      expect(m.stage.top).toBeGreaterThan(m.tabs.bottom - 1)

      if (vp.h <= 700) {
        // Short phones: nothing clipped (the sheet may scroll, but not by
        // more than the old layout).
        expect(m.name.bottom).toBeLessThanOrEqual(m.stage.bottom + 1)
      } else {
        // Tall phones: the empty band under the pager dots (down to the
        // safe-area bottom) is at most ~8% of the viewport height.
        const empty = m.vh - m.safeBottom - m.dots.bottom
        expect(empty, `empty ${empty}px of ${m.vh}`).toBeLessThanOrEqual(
          m.vh * 0.08
        )
        expect(m.sheetScrolls, 'no scrolling on tall phones').toBe(false)
      }

      // Stage sprite keeps its aspect ratio (never distorted).
      if (m.img && m.img.nw && m.img.nh) {
        const shown = m.imgBox.w / m.imgBox.h
        const natural = m.img.nw / m.img.nh
        expect(Math.abs(shown - natural) / natural).toBeLessThan(0.02)
      }

      if (vp.w === 360 && vp.h === 640) {
        if (process.env.SHOP_BASELINE) {
          fs.writeFileSync(BASELINE, JSON.stringify(m, null, 2))
        } else {
          const base = JSON.parse(fs.readFileSync(BASELINE, 'utf8'))
          for (const k of [
            'wallet',
            'tabs',
            'stage',
            'name',
            'equip',
            'dots',
          ]) {
            for (const edge of ['top', 'bottom', 'left', 'right']) {
              expect(
                Math.abs(m[k][edge] - base[k][edge]),
                `${k}.${edge} moved`
              ).toBeLessThanOrEqual(2)
            }
          }
        }
      }
    })
  }
})
