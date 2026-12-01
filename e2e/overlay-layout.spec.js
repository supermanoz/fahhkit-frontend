import { test, expect, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { VETERAN } from './mocks/personas.js'

// Layout only (no screenshots): full-screen overlays must start at the top and
// scroll up/down in ONE container, and the Territory history box scrolls on
// the full history lives in a sheet (see territory-history-sheet.spec.js). Runs at 360x640 and 390x844.
const VIEWPORTS = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
]
const ring = (x, y) => [
  [x, y],
  [x + 0.004, y],
  [x + 0.004, y + 0.004],
  [x, y + 0.004],
]
const PAGE = 5
const TOTAL_PAGES = 4 // 20 rows

async function boot(page, context) {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 27.7172, longitude: 85.324 })
  await page.addInitScript(() => {
    const fix = () => ({
      coords: { latitude: 27.7172, longitude: 85.324, accuracy: 5, speed: 0 },
      timestamp: Date.now(),
    })
    navigator.geolocation.getCurrentPosition = (ok) => ok(fix())
    let id = 1
    navigator.geolocation.watchPosition = (ok) => {
      setTimeout(() => ok(fix()), 50)
      return id++
    }
    navigator.geolocation.clearWatch = () => {}
  })
  await seedSession(page, VETERAN)
  await page.addLocatorHandler(page.locator('.idle-nudge-backdrop'), () =>
    page.getByText('Not now').click()
  )
}

// A history endpoint with 4 pages of 5; counts the pages asked for.
async function mockHistory(page, pagesAsked) {
  await page.route('**/v1/territory/history/find', (route) => {
    const body = route.request().postDataJSON() || {}
    const n = body.pageNumber || 1
    pagesAsked.push(n)
    route.fulfill(
      ok({
        content: Array.from({ length: PAGE }, (_, i) => {
          const k = (n - 1) * PAGE + i
          return {
            id: `h${k}`,
            occurredAt: '2026-11-1' + (k % 10) + 'T06:00:00',
            mode: 'TERRITORY_CAPTURE',
            distanceMeters: 4000 + k * 100,
            areaGainedSqMeters: 10000 + k,
            currentlyHeld: true,
            outline: ring(85.3 + k * 0.001, 27.7),
          }
        }),
        totalPages: TOTAL_PAGES,
      })
    )
  })
}

async function openProfile(page, context, pagesAsked) {
  await boot(page, context)
  await page.route('**/v1/leaderboard/individual/find', (route) =>
    route.fulfill(
      ok({
        content: [1, 2, 3, 4].map((r) => ({
          rank: r,
          userId: r === 4 ? 'u1' : `top${r}`,
          fullName: `Runner ${r}`,
          nickname: null,
          areaSqMeters: 99000 - r,
        })),
        totalPages: 1,
        totalElements: 4,
      })
    )
  )
  await mockHistory(page, pagesAsked)
  await page.route('**/v1/territory/profile/u1', (route) =>
    route.fulfill(
      ok({
        userId: 'u1',
        fullName: 'Runner 4',
        nickname: null,
        totalAreaSqMeters: 90000,
        parcelCount: 3,
        level: 7,
        xp: 900,
        medals: [],
        equippedCosmetics: [
          {
            id: 'o1',
            storeItem: {
              id: 's1',
              category: 'HERO',
              name: 'Nova',
              assetUrl: null,
              priceFahhcoin: 0,
            },
            equipped: true,
          },
        ],
        clubName: 'Fahh Kit',
        parcels: [0, 1, 2].map((i) => ({
          id: `p${i}`,
          ownerId: 'u1',
          areaSqMeters: 12000,
          geometry: [ring(85.3 + i * 0.01, 27.7)],
        })),
      })
    )
  )
  await page.goto('/game')
  await expect(page.locator('.game-loading-overlay')).toBeHidden({
    timeout: 60_000,
  })
  await page.locator('.game-menu-btn').click()
  await page.getByRole('button', { name: 'Leaderboard', exact: true }).click()
  await page.locator('.lb-panel .lb-row').first().tap()
  await expect(page.locator('.athlete-profile-content')).toBeVisible()
  await expect(page.getByTestId('th-row').first()).toBeVisible()
  await page.waitForTimeout(600)
}

for (const vp of VIEWPORTS) {
  test.describe(`${vp.width}x${vp.height}`, () => {
    test.setTimeout(150_000)
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize(vp)
    })

    test('profile: top (hero stage + close) is reachable and scrolls', async ({
      mockedPage: page,
      context,
    }) => {
      await openProfile(page, context, [])
      const m = () =>
        page.evaluate(() => {
          const o = document.querySelector('.athlete-profile-overlay')
          const hero = document.querySelector(
            '.athlete-profile-content .game-menu-hero'
          )
          const close = document.querySelector('.athlete-profile-close')
          const first = document.querySelector('.athlete-profile-content')
          const r = (el) => el.getBoundingClientRect()
          return {
            scrollTop: o.scrollTop,
            canScroll: o.scrollHeight > o.clientHeight,
            overlayTop: r(o).top,
            overlayH: r(o).height,
            vh: innerHeight,
            contentTop: r(first).top,
            heroTop: hero ? r(hero).top : null,
            closeTop: r(close).top,
            closeBottom: r(close).bottom,
            cs: getComputedStyle(o),
            overflowY: getComputedStyle(o).overflowY,
            overscroll: getComputedStyle(o).overscrollBehaviorY,
            // anything painted above the overlay's scroll origin?
            aboveOrigin: [...o.querySelectorAll('*')].some(
              (el) => r(el).bottom < r(o).top - 1 && r(el).height > 4
            ),
          }
        })
      const top = await m()
      expect(top.scrollTop).toBe(0) // opens at the top
      expect(top.overlayTop).toBe(0)
      expect(top.overlayH).toBeGreaterThanOrEqual(top.vh - 1) // full height
      expect(top.overflowY).toBe('auto')
      expect(top.overscroll).toBe('contain')
      expect(top.contentTop).toBeGreaterThanOrEqual(0)
      // the whole hero (stage box AND sprite) is inside the scrollable area
      const hero = await page.evaluate(() => {
        const r = (s) =>
          document.querySelector(s)?.getBoundingClientRect() || null
        const o = r('.athlete-profile-overlay')
        const stage = r('.athlete-profile-content .hero-stage')
        const sprite = r('.athlete-profile-content .hero-stage-figure > *')
        return { o, stage, sprite }
      })
      expect(hero.stage.height).toBeGreaterThan(100) // not collapsed to 0
      expect(hero.sprite.height).toBeGreaterThan(100)
      expect(hero.sprite.top).toBeGreaterThanOrEqual(hero.o.top)
      expect(hero.sprite.bottom).toBeLessThanOrEqual(hero.stage.bottom + 1)
      expect(top.heroTop).toBeGreaterThanOrEqual(0)
      expect(top.closeTop).toBeGreaterThanOrEqual(0)
      expect(top.aboveOrigin).toBe(false)

      // down to the end, then the close button is still on screen (sticky)
      await page.evaluate(() => {
        const o = document.querySelector('.athlete-profile-overlay')
        o.scrollTop = o.scrollHeight
      })
      const bottom = await m()
      if (top.canScroll) expect(bottom.scrollTop).toBeGreaterThan(0)
      expect(bottom.closeTop).toBeGreaterThanOrEqual(0)
      expect(bottom.closeBottom).toBeLessThanOrEqual(bottom.vh)

      // and all the way back up: the hero stage is fully reachable
      await page.evaluate(() => {
        document.querySelector('.athlete-profile-overlay').scrollTop = 0
      })
      const back = await m()
      expect(back.scrollTop).toBe(0)
      expect(back.heroTop).toBeGreaterThanOrEqual(0)
    })
  })
}
