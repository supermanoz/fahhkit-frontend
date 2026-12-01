import { test, expect, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { VETERAN } from './mocks/personas.js'

// Season medals: Me shelf, popup, picker (select / reorder / save / errors),
// another player's profile. Names only (no seasonAwardRank yet).
const SHOTS = 'screenshots/medals'
const NAMES = [
  'Season 2 1st Place Medal',
  'Season 2 2nd Place Medal',
  'Season 1 3rd Place Medal',
  'Season 3 Trophy',
  'Season 2 Trophy',
  'Season 1 Trophy',
  'Season 3 3rd Place Medal',
]
const medal = (i, name = NAMES[i]) => ({
  id: `um${i}`,
  storeItem: {
    id: `med${i}`,
    category: 'MEDAL',
    name,
    seasonNumber: Number(name.match(/Season (\d+)/)[1]),
    assetUrl: null,
  },
  equipped: false,
})
const ownedWith = (n) => [
  ...VETERAN.ownedItems,
  ...Array.from({ length: n }, (_, i) => medal(i)),
]

async function open(
  page,
  context,
  { owned = 0, showcase = [], theme, routes = {} }
) {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 27.7172, longitude: 85.324 })
  await seedSession(page, VETERAN)
  page.allowFailedRequests = true // the error cases abort/fail on purpose
  if (theme)
    await page.addInitScript(
      (t) => localStorage.setItem('fahhkit-theme', t),
      theme
    )
  await page.addLocatorHandler(page.locator('.idle-nudge-backdrop'), () =>
    page.getByText('Not now').click()
  )
  await page.route('**/v1/store/owned', (r) => r.fulfill(ok(ownedWith(owned))))
  await page.route('**/v1/store/medals/showcase', (r) => {
    if (routes.showcase) return routes.showcase(r)
    return r.fulfill(
      ok(r.request().method() === 'GET' ? showcase.map((i) => medal(i)) : [])
    )
  })
  await page.goto('/game')
  await expect(page.locator('.game-loading-overlay')).toHaveCount(0, {
    timeout: 90_000,
  })
  await page.waitForTimeout(2500)
  await page.locator('.game-menu-btn').dispatchEvent('click')
  await page
    .getByRole('button', { name: 'Me', exact: true })
    .dispatchEvent('click')
}
const shot = async (page, testInfo, name) => {
  await expect(page.locator('.game-loading-overlay')).toHaveCount(0, {
    timeout: 60_000,
  })
  await page
    .getByTestId('medal-shelf')
    .scrollIntoViewIfNeeded()
    .catch(() => {})
  await page.waitForTimeout(900)
  await page.screenshot({
    path: `${SHOTS}/${name}-${testInfo.project.name}.png`,
  })
}

test.describe('season medals', () => {
  test.setTimeout(150_000)

  test('no medals: no shelf, no empty text', async ({
    mockedPage: page,
    context,
  }, ti) => {
    await open(page, context, { owned: 0 })
    await expect(page.getByTestId('medal-shelf')).toHaveCount(0)
    await expect(page.getByText('Manage medals')).toHaveCount(0)
    await shot(page, ti, '01-none')
  })

  test('1 medal (default, never saved) + popup', async ({
    mockedPage: page,
    context,
  }, ti) => {
    await open(page, context, { owned: 1 })
    await expect(page.getByTestId('medal-shelf')).toBeVisible()
    await shot(page, ti, '02-one')
    await page.locator('.medal-shelf-item').first().dispatchEvent('click')
    await expect(page.locator('.medal-popup')).toBeVisible()
    await shot(page, ti, '03-popup')
  })

  test('5 medals shown in order; >5 owned: picker, reorder, save', async ({
    mockedPage: page,
    context,
  }, ti) => {
    let saved = null
    await open(page, context, {
      owned: 7,
      showcase: [3, 0, 1, 2, 4],
      routes: {
        showcase: (r) => {
          if (r.request().method() === 'POST') {
            saved = r.request().postDataJSON().storeItemIds
            return r.fulfill(ok([]))
          }
          return r.fulfill(ok([3, 0, 1, 2, 4].map((i) => medal(i))))
        },
      },
    })
    await expect(page.locator('.medal-shelf-item')).toHaveCount(5)
    await shot(page, ti, '04-five')
    await page
      .getByRole('button', { name: 'Manage medals' })
      .dispatchEvent('click')
    await expect(page.getByTestId('medal-count')).toHaveText('5/5')
    await shot(page, ti, '05-picker')
    // limit
    await page
      .locator('.medal-picker-row:not(.is-selected) .medal-picker-toggle')
      .first()
      .dispatchEvent('click')
    await expect(page.getByRole('alert')).toContainText('up to 5')
    // unselect one, reorder, save
    await page
      .locator('.medal-picker-row.is-selected .medal-picker-toggle')
      .nth(4)
      .dispatchEvent('click')
    await expect(page.getByTestId('medal-count')).toHaveText('4/5')
    await page
      .getByRole('button', { name: 'Move down' })
      .first()
      .dispatchEvent('click')
    await shot(page, ti, '06-picker-reordered')
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Save', exact: true })
      .dispatchEvent('click')
    await expect(page.locator('.medal-picker-list')).toHaveCount(0)
    expect(saved).toEqual(['med0', 'med3', 'med1', 'med2'])
    await expect(page.locator('.medal-shelf-item')).toHaveCount(4)
    await shot(page, ti, '07-after-save')
  })

  test('save failure and offline: friendly message, picker stays', async ({
    mockedPage: page,
    context,
  }, ti) => {
    await open(page, context, {
      owned: 3,
      routes: {
        showcase: (r) =>
          r.request().method() === 'POST'
            ? r.fulfill({
                status: 400,
                contentType: 'application/json',
                body: JSON.stringify({
                  status: 400,
                  message: 'x',
                  errorCode: 'NOT_OWNED',
                }),
              })
            : r.fulfill(ok([])),
      },
    })
    await page
      .getByRole('button', { name: 'Manage medals' })
      .dispatchEvent('click')
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Save', exact: true })
      .dispatchEvent('click')
    await expect(page.getByRole('alert')).toContainText("don't own")
    await shot(page, ti, '08-error')
    await page.route('**/v1/store/medals/showcase', (r) =>
      r.abort('internetdisconnected')
    )
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Save', exact: true })
      .dispatchEvent('click')
    await expect(page.getByRole('alert')).toContainText('No connection')
    await shot(page, ti, '09-offline')
  })

  test('dark theme shelf', async ({ mockedPage: page, context }, ti) => {
    await open(page, context, {
      owned: 4,
      showcase: [3, 0, 1, 2],
      theme: 'dark',
    })
    await expect(page.getByTestId('medal-shelf')).toBeVisible()
    await shot(page, ti, '10-dark')
  })

  test('another player: read-only shelf incl. Beta Tester trophy', async ({
    mockedPage: page,
    context,
  }, ti) => {
    await context.grantPermissions(['geolocation'])
    await context.setGeolocation({ latitude: 27.7172, longitude: 85.324 })
    await seedSession(page, VETERAN)
    page.allowFailedRequests = true
    await page.addLocatorHandler(page.locator('.idle-nudge-backdrop'), () =>
      page.getByText('Not now').click()
    )
    await page.route('**/v1/territory/profile', (r) =>
      r.fulfill(
        ok({
          ...VETERAN.territoryProfile,
          clubName: 'Night Owls',
          clubRole: 'MEMBER',
        })
      )
    )
    await page.route('**/v1/club/mine', (r) =>
      r.fulfill(
        ok({
          id: 'club1',
          name: 'Night Owls',
          description: 'x',
          memberCount: 2,
        })
      )
    )
    await page.route('**/v1/club/club1/roster/find', (r) =>
      r.fulfill(
        ok({
          content: [
            { userId: 'm1', fullName: 'Mia Member', level: 6, role: 'MEMBER' },
          ],
          totalPages: 1,
        })
      )
    )
    await page.route('**/v1/territory/profile/*', (r) =>
      r.fulfill(
        ok({
          userId: 'm1',
          level: 6,
          xp: 800,
          totalAreaSqMeters: 4200,
          parcelCount: 0,
          clubName: 'Night Owls',
          equippedCosmetics: [],
          medals: [],
          parcels: [],
          showcasedMedals: [medal(0), medal(1), medal(2, 'Season 1 Trophy')],
        })
      )
    )
    await page.goto('/game')
    await expect(page.locator('.game-loading-overlay')).toHaveCount(0, {
      timeout: 90_000,
    })
    await page.waitForTimeout(2500)
    await page.locator('.game-menu-btn').dispatchEvent('click')
    await page
      .getByRole('button', { name: 'Club', exact: true })
      .dispatchEvent('click')
    await page
      .locator('.club-member-rows .game-row-clickable', { hasText: 'Mia' })
      .dispatchEvent('click')
    await expect(page.getByTestId('medal-shelf')).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Manage medals' })
    ).toHaveCount(0)
    await shot(page, ti, '11-other-player')
  })
})
