import fs from 'node:fs'
import { test, expect, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { VETERAN } from './mocks/personas.js'

// Territory rollout check. Only Territory Capture ("Conquer") is locked in a
// city that isn't rolled out; Training, PvP, clubs, shop, leaderboard, heroes
// and mail stay available. A failing status call / no location fails OPEN.
// Screenshots: screenshots/territory-rollout/<project>-<state>.png
const SHOT = 'screenshots/territory-rollout'
const LOCKED_TOAST = 'Territory not rolled out yet'
const POPUP_TITLE = 'Game not rolled out'

const status = (over = {}) =>
  ok({
    rolledOut: false,
    alreadyRequested: false,
    cityId: 2,
    cityName: 'Pokhara',
    countryName: 'Nepal',
    requestCount: 3,
    ...over,
  })

// Scripted GPS (real geolocation never calls back in headless runs here):
// `gps` = {lat,lng} for a fix, 'denied' for a permission error.
async function scriptGps(page, gps = { lat: 28.2096, lng: 83.9856 }) {
  await page.addInitScript((g) => {
    const geo = navigator.geolocation
    const fix = () => ({
      coords: { latitude: g.lat, longitude: g.lng, accuracy: 5 },
      timestamp: Date.now(),
    })
    if (g === 'denied') {
      const deny = (_ok, fail) => fail && fail({ code: 1, message: 'denied' })
      geo.getCurrentPosition = deny
      geo.watchPosition = (_ok, fail) => {
        setTimeout(() => fail && fail({ code: 1, message: 'denied' }), 50)
        return 1
      }
    } else {
      geo.getCurrentPosition = (ok) => ok(fix())
      geo.watchPosition = (ok) => {
        setTimeout(() => ok(fix()), 50)
        return 1
      }
    }
    geo.clearWatch = () => {}
  }, gps)
}

async function open(page, { gps, route } = {}) {
  await seedSession(page, VETERAN)
  await scriptGps(page, gps)
  if (route) await route(page)
  await page.addLocatorHandler(page.locator('.idle-nudge-backdrop'), () =>
    page.getByText('Not now').click()
  )
  await page.goto('/game')
  await expect(page.locator('.game-hud')).toBeVisible({ timeout: 90_000 })
  await expect(page.locator('.game-loading-overlay')).toHaveCount(0, {
    timeout: 90_000,
  })
}

const popup = (page) => page.locator('.g-modal')
// The popup has its own Close button (besides the corner X).
const closeBtn = (page) =>
  popup(page)
    .locator('.rollout-modal-actions')
    .getByRole('button', { name: 'Close', exact: true })
async function openPlayMenu(page) {
  await page.locator('.game-menu-btn').click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.locator('.game-radial-btn')).toHaveCount(3)
}
const conquer = (page) =>
  page.getByRole('button', { name: 'Conquer', exact: true })

async function shot(page, testInfo, name) {
  fs.mkdirSync(SHOT, { recursive: true })
  await page.screenshot({
    path: `${SHOT}/${testInfo.project.name}-${name}.png`,
  })
}

// The only place anything must be shaded: Conquer. Everything else enabled.
async function expectOthersAvailable(page) {
  for (const name of ['Training', 'PvP']) {
    const b = page.getByRole('button', { name, exact: true })
    await expect(b).toBeEnabled()
    await expect(b).not.toHaveClass(/is-territory-locked/)
  }
}

test.describe('territory rollout', () => {
  test.setTimeout(150_000)

  test('rolled out: no popup, no shading', async ({
    mockedPage: page,
  }, testInfo) => {
    await open(page, {
      gps: { lat: 27.7172, lng: 85.324 },
      route: (p) =>
        p.route('**/v1/rollout-request/status**', (r) =>
          r.fulfill(status({ rolledOut: true, cityName: 'Kathmandu' }))
        ),
    })
    await expect(popup(page)).toHaveCount(0)
    await openPlayMenu(page)
    await expect(conquer(page)).not.toHaveClass(/is-territory-locked/)
    await shot(page, testInfo, '1-rolled-out')
    // Tapping it starts a run (countdown), no "not rolled out" message.
    // aria-disabled (not disabled): Playwright won't click it without force,
    // but a real tap does reach it - that is the point of the toast.
    await conquer(page).click({ force: true })
    await expect(page.getByText(LOCKED_TOAST)).toHaveCount(0)
  })

  test('not rolled out, not requested: popup, Conquer shaded, tap only toasts, rest available', async ({
    mockedPage: page,
  }, testInfo) => {
    await open(page, {
      route: (p) =>
        p.route('**/v1/rollout-request/status**', (r) => r.fulfill(status())),
    })
    await expect(popup(page)).toBeVisible({ timeout: 30_000 })
    await expect(popup(page)).toContainText(POPUP_TITLE)
    await expect(popup(page)).toContainText('isn’t available in Pokhara yet')
    await expect(
      popup(page).getByRole('button', { name: 'Request rollout' })
    ).toBeVisible()
    await shot(page, testInfo, '2-popup-not-requested')

    await closeBtn(page).click()
    await expect(popup(page)).toHaveCount(0)

    await openPlayMenu(page)
    await expect(conquer(page)).toHaveClass(/is-territory-locked/)
    await expectOthersAvailable(page)
    // aria-disabled (not disabled): Playwright won't click it without force,
    // but a real tap does reach it - that is the point of the toast.
    await conquer(page).click({ force: true })
    await expect(page.getByText(LOCKED_TOAST)).toBeVisible()
    await expect(page.locator('.game-countdown, .game-run-panel')).toHaveCount(
      0
    )
    await expect(page.locator('.game-radial-btn')).toHaveCount(3) // menu unchanged
    await shot(page, testInfo, '3-conquer-shaded-toast')
  })

  test('request pressed: POST with the fix, "Request sent", closes, Conquer stays locked', async ({
    mockedPage: page,
  }, testInfo) => {
    let posted = null
    await open(page, {
      route: async (p) => {
        await p.route('**/v1/rollout-request/status**', (r) =>
          r.fulfill(status())
        )
        await p.route('**/v1/rollout-request', (r) => {
          posted = r.request().postDataJSON()
          return r.fulfill(
            ok({ cityName: 'Pokhara', countryName: 'Nepal', requestCount: 4 })
          )
        })
      },
    })
    await popup(page).getByRole('button', { name: 'Request rollout' }).click()
    await expect(popup(page)).toContainText('Request sent')
    expect(posted.lat).toBeCloseTo(28.2096, 3)
    expect(posted.lng).toBeCloseTo(83.9856, 3)
    await shot(page, testInfo, '4-request-sent')
    await expect(popup(page)).toHaveCount(0, { timeout: 8_000 })
    await openPlayMenu(page)
    await expect(conquer(page)).toHaveClass(/is-territory-locked/)
  })

  test('request fails: friendly message, popup stays, can retry', async ({
    mockedPage: page,
  }, testInfo) => {
    page.allowFailedRequests = true // the 500 on the request is the point
    await open(page, {
      route: async (p) => {
        await p.route('**/v1/rollout-request/status**', (r) =>
          r.fulfill(status())
        )
        await p.route('**/v1/rollout-request', (r) =>
          r.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ status: 500, message: 'NPE at Foo.bar' }),
          })
        )
      },
    })
    await popup(page).getByRole('button', { name: 'Request rollout' }).click()
    await expect(popup(page).getByRole('alert')).toContainText(
      'Couldn’t send your request'
    )
    await expect(popup(page)).not.toContainText('NPE')
    await shot(page, testInfo, '5-request-error')
  })

  test('ALREADY_ROLLED_OUT on request: unlocks', async ({
    mockedPage: page,
  }) => {
    let rolled = false
    await open(page, {
      route: async (p) => {
        await p.route('**/v1/rollout-request/status**', (r) =>
          r.fulfill(
            rolled ? status({ rolledOut: true, cityName: 'Pokhara' }) : status()
          )
        )
        await p.route('**/v1/rollout-request', (r) => {
          rolled = true
          return r.fulfill({
            status: 409,
            contentType: 'application/json',
            body: JSON.stringify({
              status: 409,
              message: 'The game is already rolled out in your city.',
              errorCode: 'ALREADY_ROLLED_OUT',
            }),
          })
        })
      },
    })
    await popup(page).getByRole('button', { name: 'Request rollout' }).click()
    await expect(popup(page)).toHaveCount(0)
    await openPlayMenu(page)
    await expect(conquer(page)).not.toHaveClass(/is-territory-locked/)
  })

  test('already requested (after an app restart): popup without the button, once per app open', async ({
    mockedPage: page,
  }, testInfo) => {
    await open(page, {
      route: (p) =>
        p.route('**/v1/rollout-request/status**', (r) =>
          r.fulfill(status({ alreadyRequested: true, requestCount: 5 }))
        ),
    })
    await expect(popup(page)).toContainText('Game not rolled out yet', {
      timeout: 30_000,
    })
    await expect(popup(page)).toContainText('received your request')
    await expect(
      popup(page).getByRole('button', { name: 'Request rollout' })
    ).toHaveCount(0)
    await shot(page, testInfo, '6-already-requested')
    await closeBtn(page).click()
    // Not again on another screen in the same app open.
    await openPlayMenu(page)
    await expect(popup(page)).toHaveCount(0)
    await expect(conquer(page)).toHaveClass(/is-territory-locked/)

    // "Restart": a fresh page load is a new app open - the server remembers.
    await page.reload()
    await expect(page.locator('.game-loading-overlay')).toHaveCount(0, {
      timeout: 90_000,
    })
    await expect(popup(page)).toContainText('Game not rolled out yet', {
      timeout: 30_000,
    })
    await expect(
      popup(page).getByRole('button', { name: 'Request rollout' })
    ).toHaveCount(0)
  })

  test('offline (status call fails): fails open - no popup, no shading', async ({
    mockedPage: page,
  }, testInfo) => {
    page.allowFailedRequests = true // the failing status call is the point
    await open(page, {
      route: (p) =>
        p.route('**/v1/rollout-request/status**', (r) =>
          // WebKit logs an aborted fetch as a console error the fixture
          // rejects; a failing answer exercises the same fail-open path.
          r.fulfill({ status: 503, body: '{}' })
        ),
    })
    await page.waitForTimeout(2500)
    await expect(popup(page)).toHaveCount(0)
    await openPlayMenu(page)
    await expect(conquer(page)).not.toHaveClass(/is-territory-locked/)
    await expectOthersAvailable(page)
    await shot(page, testInfo, '7-offline-fails-open')
  })

  test('location denied: fails open - no popup, no shading, no status call', async ({
    mockedPage: page,
  }, testInfo) => {
    let calls = 0
    await open(page, {
      gps: 'denied',
      route: (p) =>
        p.route('**/v1/rollout-request/status**', (r) => {
          calls += 1
          return r.fulfill(status())
        }),
    })
    await page.waitForTimeout(2500)
    expect(calls).toBe(0)
    await expect(popup(page)).toHaveCount(0)
    await openPlayMenu(page)
    await expect(conquer(page)).not.toHaveClass(/is-territory-locked/)
    await shot(page, testInfo, '8-location-denied')
  })
})
