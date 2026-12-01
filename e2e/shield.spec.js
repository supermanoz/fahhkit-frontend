import { test, expect, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { VETERAN, STORE_CATALOG } from './mocks/personas.js'

// Territory shields: buy, inventory, apply, badges, expiry, offline.
// The backend is mocked with a small STATEFUL fake (coins, inventory, parcel
// shield) that also records every API call; the list is attached to the report
// and printed. Screenshots: ./screenshots/shield/.

const SHOT = (testInfo, name) =>
  `screenshots/shield/${testInfo.project.name}-${name}.png`
const TIERS = [
  { id: 'sh-s', name: 'Small Shield', size: 500, price: 100 },
  { id: 'sh-m', name: 'Medium Shield', size: 1_000_000 / 1, price: 250 },
  { id: 'sh-l', name: 'Large Shield', size: 5_000_000, price: 600 },
].map((t) => ({
  id: t.id,
  category: 'SHIELD',
  name: t.name,
  priceFahhcoin: t.price,
  shieldMaxAreaSqMeters: t.size,
  shieldDurationHours: 24,
}))
const SQUARE = [
  [
    [85.321, 27.714],
    [85.327, 27.714],
    [85.327, 27.72],
    [85.321, 27.72],
    [85.321, 27.714],
  ],
]
// The backend sends zone-less LocalDateTime strings on the Asia/Kathmandu wall clock.
const kathmandu = (ms) =>
  new Date(ms + (5 * 60 + 45) * 60_000).toISOString().slice(0, 19)

function makeBackend({ coins = 2500, inventory = {}, parcel } = {}) {
  const s = {
    coins,
    inventory: { ...inventory },
    calls: [],
    parcel: { shieldedUntil: null, ...parcel },
    applyError: null,
  }
  return s
}

async function install(page, s, { clock } = {}) {
  const now = () => (clock ? clock() : Date.now())
  const parcelJson = () => ({
    id: 9001,
    ownerId: s.parcel.ownerId ?? VETERAN.id,
    ownerName: s.parcel.ownerName ?? VETERAN.fullName,
    areaSqMeters: s.parcel.areaSqMeters ?? 400,
    currentScore: 50,
    geometry: SQUARE,
    shieldedUntil: s.parcel.shieldedUntil,
  })
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (u.pathname.includes('/v1/'))
      s.calls.push(`${r.method()} ${u.pathname.replace(/^.*?(\/v1\/)/, '$1')}`)
  })
  await page.route('**/v1/store/catalog/find', (r) =>
    r.fulfill(
      ok({
        content: [...STORE_CATALOG, ...TIERS],
        totalElements: STORE_CATALOG.length + 3,
      })
    )
  )
  await page.route('**/v1/territory/profile', (r) =>
    r.fulfill(ok({ ...VETERAN.territoryProfile, fahhcoinBalance: s.coins }))
  )
  await page.route('**/v1/store/purchase', (r) => {
    const { storeItemId } = r.request().postDataJSON()
    const t = TIERS.find((x) => x.id === storeItemId)
    if (s.coins < t.priceFahhcoin) {
      return r.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 400,
          errorMessage: 'Not enough Fahhcoin',
          errorCode: 'INSUFFICIENT_BALANCE',
        }),
      })
    }
    s.coins -= t.priceFahhcoin
    s.inventory[t.id] = (s.inventory[t.id] || 0) + 1
    return r.fulfill(ok({ id: `own-${t.id}`, storeItem: t }))
  })
  await page.route('**/v1/store/shields/inventory', (r) =>
    r.fulfill(
      ok(
        TIERS.filter((t) => s.inventory[t.id] > 0).map((t) => ({
          storeItem: t,
          quantity: s.inventory[t.id],
        }))
      )
    )
  )
  await page.route('**/v1/territory/parcel/near**', (r) =>
    r.fulfill(ok([parcelJson()]))
  )
  await page.route('**/v1/territory/parcel/*/shield', (r) => {
    const { storeItemId } = r.request().postDataJSON()
    const t = TIERS.find((x) => x.id === storeItemId)
    const fail = (errorCode) =>
      r.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ status: 400, errorMessage: 'nope', errorCode }),
      })
    if (s.applyError) return fail(s.applyError)
    if (!s.inventory[t.id]) return fail('SHIELD_NOT_IN_INVENTORY')
    if ((s.parcel.areaSqMeters ?? 400) > t.shieldMaxAreaSqMeters)
      return fail('SHIELD_PARCEL_TOO_LARGE')
    s.inventory[t.id] -= 1
    const base = Math.max(
      now(),
      s.parcel.shieldedUntil ? Date.parse(s.parcel.shieldedUntil + '+05:45') : 0
    )
    s.parcel.shieldedUntil = kathmandu(base + 24 * 3_600_000)
    return r.fulfill(
      ok({
        parcelId: 9001,
        shieldedUntil: s.parcel.shieldedUntil,
        remainingQuantity: s.inventory[t.id],
      })
    )
  })
}

async function openGame(page, context) {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 27.7172, longitude: 85.324 })
  await seedSession(page, VETERAN)
  await page.goto('/game')
  await expect(page.locator('.game-menu-btn')).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('.game-loading-overlay')).toBeHidden({
    timeout: 30_000,
  })
  await page
    .getByRole('button', { name: 'Not now' })
    .click({ timeout: 1500 })
    .catch(() => {})
}

// Shield and Inventory are tabs in the Shop's category row.
async function openShopTab(page, label) {
  await page.locator('.game-menu-btn').click()
  await page.getByRole('button', { name: 'Shop', exact: true }).click()
  await page
    .locator('.game-shop-tabs')
    .getByRole('button', { name: label, exact: true })
    .click()
}

async function tapParcel(page) {
  await expect(async () => {
    const map = await page.locator('.leaflet-container').first().boundingBox()
    await page.mouse.click(
      map.x + map.width / 2 - 90,
      map.y + map.height / 2 - 140
    )
    await expect(page.locator('.game-territory-popup')).toBeVisible({
      timeout: 1500,
    })
  }).toPass({ timeout: 20_000 })
}

const tier = (page, name) =>
  page.getByTestId('shield-tier').filter({ hasText: name })

test.afterEach(async (_fixtures, testInfo) => {
  const s = testInfo.backend
  if (!s) return
  const list = s.calls.filter(
    (c) =>
      !/GET \/v1\/(store\/(owned|equipped)|user|club|partner|rollout|season|quests|daily|mail|announce)/.test(
        c
      )
  )
  await testInfo.attach('api-calls.txt', { body: list.join('\n') })
  console.log(`API calls [${testInfo.title}]:\n  ` + list.join('\n  '))
})

test.describe('Shield shop + inventory', () => {
  test('Shield and Inventory are Shop tabs (not in the menu); buy 1, then several', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    const s = (testInfo.backend = makeBackend())
    await install(page, s)
    await openGame(page, context)
    // The main menu is unchanged: no Shield / Inventory buttons there.
    await page.locator('.game-menu-btn').click()
    await expect(
      page.getByRole('button', { name: 'Shop', exact: true })
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Shield', exact: true })
    ).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: 'Inventory', exact: true })
    ).toHaveCount(0)
    await page.screenshot({ path: SHOT(testInfo, 'menu') })
    await page.getByRole('button', { name: 'Shop', exact: true }).click()
    await page.screenshot({ path: SHOT(testInfo, 'shop-tabs') })
    const tabs = page.locator('.game-shop-tabs')
    await expect(tabs.getByRole('button')).toHaveCount(5)
    expect(
      await tabs.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      'tab row fits'
    ).toBe(true)
    await tabs.getByRole('button', { name: 'Shield', exact: true }).click()

    const rows = page.getByTestId('shield-tier')
    await expect(rows).toHaveCount(3)
    await expect(rows.nth(0)).toContainText('Small Shield')
    await expect(rows.nth(0)).toContainText('0.0005 km²')
    await expect(rows.nth(1)).toContainText('1.00 km²')
    await expect(rows.nth(2)).toContainText('5.00 km²')
    await expect(rows.nth(0)).toContainText('24h')
    await page.screenshot({ path: SHOT(testInfo, 'shop') })

    // Buy 1.
    await tier(page, 'Small Shield').getByTestId('shield-buy').click()
    await expect(
      tier(page, 'Small Shield').getByTestId('shield-result')
    ).toHaveText('Bought 1 of 1.')
    expect(s.coins).toBe(2400)

    // Buy several: stepper to 3 -> 3 separate purchase calls.
    const medium = tier(page, 'Medium Shield')
    await medium.getByRole('button', { name: /More Medium/ }).click()
    await medium.getByRole('button', { name: /More Medium/ }).click()
    await expect(medium.getByTestId('shield-qty')).toHaveText('3')
    await expect(medium.getByTestId('shield-buy')).toContainText('750')
    await medium.getByTestId('shield-buy').click()
    await expect(medium.getByTestId('shield-result')).toHaveText(
      'Bought 3 of 3.'
    )
    expect(s.coins).toBe(1650)
    expect(s.calls.filter((c) => c === 'POST /v1/store/purchase')).toHaveLength(
      4
    )
    // HUD (the shared coin store) follows.
    await expect(page.locator('.game-hud .coin-amount')).toHaveText('1,650', {
      timeout: 10_000,
    })
    // Min 1.
    await expect(
      medium.getByRole('button', { name: /Fewer Medium/ })
    ).toBeEnabled()
    await medium.getByRole('button', { name: /Fewer Medium/ }).click()
    await medium.getByRole('button', { name: /Fewer Medium/ }).click()
    await expect(
      medium.getByRole('button', { name: /Fewer Medium/ })
    ).toBeDisabled()
    await page.screenshot({ path: SHOT(testInfo, 'bought') })

    // Inventory shows what was bought.
    await page
      .locator('.game-shop-tabs')
      .getByRole('button', { name: 'Inventory', exact: true })
      .click()
    const inv = page.getByTestId('inventory-row')
    await expect(inv).toHaveCount(2)
    await expect(inv.nth(0).getByTestId('inventory-qty')).toHaveText('×1')
    await expect(inv.nth(1).getByTestId('inventory-qty')).toHaveText('×3')
    await page.screenshot({ path: SHOT(testInfo, 'inventory') })
  })

  test('not enough coins: Buy disabled over balance; mid-way failure reports how many', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    const s = (testInfo.backend = makeBackend({ coins: 250 }))
    await install(page, s)
    await openGame(page, context)
    await openShopTab(page, 'Shield')
    const small = tier(page, 'Small Shield')
    // 2 x 100 fits, 3 x 100 does not.
    await small.getByRole('button', { name: /More Small/ }).click()
    await expect(small.getByTestId('shield-buy')).toBeEnabled()
    await small.getByRole('button', { name: /More Small/ }).click()
    await expect(small.getByTestId('shield-buy')).toBeDisabled()
    await expect(small.getByTestId('shield-poor')).toBeVisible()
    await page.screenshot({ path: SHOT(testInfo, 'not-enough') })

    // Balance changes behind our back (server rejects the 2nd of 2): the run
    // stops at the first error and says how many went through.
    await small.getByRole('button', { name: /Fewer Small/ }).click()
    s.coins = 150
    await small.getByTestId('shield-buy').click()
    await expect(small.getByTestId('shield-result')).toContainText(
      'Bought 1 of 2.'
    )
    await expect(small.getByTestId('shield-result')).toContainText(
      'Not enough Fahhcoin'
    )
    expect(s.calls.filter((c) => c === 'POST /v1/store/purchase')).toHaveLength(
      2
    )
    await page.screenshot({ path: SHOT(testInfo, 'partial') })
  })

  test('empty inventory: "No shields yet" with a Shield button', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    const s = (testInfo.backend = makeBackend())
    await install(page, s)
    await openGame(page, context)
    await openShopTab(page, 'Inventory')
    await expect(page.getByTestId('shield-empty')).toContainText(
      'No shields yet'
    )
    await page.screenshot({ path: SHOT(testInfo, 'inventory-empty') })
    await page
      .getByTestId('shield-empty')
      .getByRole('button', { name: 'Shield' })
      .click()
    await expect(page.getByTestId('shield-tier')).toHaveCount(3)
  })

  test('offline: friendly state, Buy disabled', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    const s = (testInfo.backend = makeBackend())
    page.allowFailedRequests = true
    await install(page, s)
    await openGame(page, context)
    // Open the Shield tab while online (the Shop itself is offline-locked)...
    await openShopTab(page, 'Shield')
    await expect(page.getByTestId('shield-tier')).toHaveCount(3)
    // ...then every API call fails like a dead connection.
    await page.route('**/v1/**', (r) => r.abort('internetdisconnected'))
    await page.evaluate(() => window.dispatchEvent(new Event('offline')))
    await expect(page.locator('html')).toHaveAttribute('data-offline', '1', {
      timeout: 15_000,
    })
    await expect(page.getByTestId('shield-tier')).toHaveCount(3) // catalog was cached
    await expect(page.getByTestId('shield-buy').first()).toBeDisabled()
    await page.screenshot({ path: SHOT(testInfo, 'offline') })
  })
})

test.describe('Apply shield', () => {
  test('own small parcel: pick, confirm, new expiry ~24h, badge on the popup', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    const s = (testInfo.backend = makeBackend({
      inventory: { 'sh-s': 1, 'sh-m': 2 },
      parcel: { areaSqMeters: 400 },
    }))
    await install(page, s)
    await openGame(page, context)
    await tapParcel(page)
    await expect(page.getByTestId('shield-badge')).toHaveCount(0)
    await page.screenshot({ path: SHOT(testInfo, 'own-popup') })
    await page.getByTestId('tp-apply-shield').click()
    const picks = page.getByTestId('shield-pick')
    await expect(picks).toHaveCount(2)
    await expect(picks.nth(0)).toHaveAttribute('data-disabled', 'false')
    await page.screenshot({ path: SHOT(testInfo, 'picker') })
    await picks.nth(0).click()
    await expect(page.getByTestId('shield-confirm')).toHaveText(
      'Use 1 Small Shield?'
    )
    await page.screenshot({ path: SHOT(testInfo, 'confirm') })
    await page.getByTestId('shield-confirm-yes').click()
    await expect(page.getByTestId('shield-applied')).toContainText(
      'Protected until'
    )
    await page.screenshot({ path: SHOT(testInfo, 'applied') })
    await page.getByRole('button', { name: 'Done' }).click()
    // Popup now shows ~24h (23h 5x m / 24h 0m), read from the zone-less value.
    await expect(page.getByTestId('shield-badge')).toContainText(
      /Shielded · (23h 5\d|24h 0)m/
    )
    await page.screenshot({ path: SHOT(testInfo, 'own-shielded') })
    expect(s.calls).toContain('POST /v1/territory/parcel/9001/shield')
    expect(s.inventory['sh-s']).toBe(0)
  })

  test('already shielded: says applying adds time; expiry extends by 24h', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    const s = (testInfo.backend = makeBackend({
      inventory: { 'sh-m': 1 },
      parcel: {
        areaSqMeters: 400,
        shieldedUntil: kathmandu(Date.now() + 5 * 3_600_000),
      },
    }))
    await install(page, s)
    await openGame(page, context)
    await tapParcel(page)
    await expect(page.getByTestId('shield-badge')).toContainText(
      /Shielded · 4h 5\dm|5h 0m/
    )
    await page.getByTestId('tp-apply-shield').click()
    await expect(
      page.getByText(/applying another adds more time/)
    ).toBeVisible()
    await page.getByTestId('shield-pick').click()
    await expect(page.getByText(/adds 24h more time/)).toBeVisible()
    await page.screenshot({ path: SHOT(testInfo, 'already-shielded') })
    await page.getByTestId('shield-confirm-yes').click()
    await page.getByRole('button', { name: 'Done' }).click()
    await expect(page.getByTestId('shield-badge')).toContainText(
      /Shielded · (28|29)h/
    )
  })

  test('large parcel: too-small shields disabled with a reason; big one works', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    const s = (testInfo.backend = makeBackend({
      inventory: { 'sh-s': 1, 'sh-m': 1 },
      parcel: { areaSqMeters: 800_000 },
    }))
    await install(page, s)
    await openGame(page, context)
    await tapParcel(page)
    await page.getByTestId('tp-apply-shield').click()
    const picks = page.getByTestId('shield-pick')
    await expect(picks.nth(0)).toHaveAttribute('data-disabled', 'true')
    await expect(picks.nth(0)).toContainText('Too small')
    await expect(picks.nth(1)).toHaveAttribute('data-disabled', 'false')
    await picks.nth(0).click({ force: true }) // disabled: nothing happens
    await expect(page.getByTestId('shield-confirm')).toHaveCount(0)
    await page.screenshot({ path: SHOT(testInfo, 'picker-too-small') })
    await picks.nth(1).click()
    await page.getByTestId('shield-confirm-yes').click()
    await expect(page.getByTestId('shield-applied')).toBeVisible()
  })

  test('server rejects (too large / not owner): friendly message, back on the picker', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    const s = (testInfo.backend = makeBackend({
      inventory: { 'sh-m': 1 },
      parcel: { areaSqMeters: 400 },
    }))
    await install(page, s)
    await openGame(page, context)
    await tapParcel(page)
    await page.getByTestId('tp-apply-shield').click()
    s.applyError = 'SHIELD_PARCEL_TOO_LARGE'
    await page.getByTestId('shield-pick').click()
    await page.getByTestId('shield-confirm-yes').click()
    await expect(page.getByTestId('shield-error')).toHaveText(
      'This territory is too big for that shield. Pick a bigger one.'
    )
    await page.screenshot({ path: SHOT(testInfo, 'apply-error') })
    s.applyError = 'NOT_PARCEL_OWNER'
    await page.getByTestId('shield-pick').click()
    await page.getByTestId('shield-confirm-yes').click()
    await expect(page.getByTestId('shield-error')).toHaveText(
      'You can only shield your own territory.'
    )
    expect(s.inventory['sh-m']).toBe(1) // rejected = nothing used
  })

  test('no shields: offer to go to Shield', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    const s = (testInfo.backend = makeBackend())
    await install(page, s)
    await openGame(page, context)
    await tapParcel(page)
    await page.getByTestId('tp-apply-shield').click()
    await expect(page.getByTestId('shield-none')).toBeVisible()
    await page.screenshot({ path: SHOT(testInfo, 'apply-none') })
    await page.getByRole('button', { name: 'Go to Shield' }).click()
    await expect(page.getByTestId('shield-tier')).toHaveCount(3)
  })
})

test.describe("Other players' territory", () => {
  const other = {
    ownerId: 'user-other',
    ownerName: 'Other Runner',
    areaSqMeters: 5000,
  }

  test('shielded: badge + disabled "can\'t be captured"; no badge when not', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    const s = (testInfo.backend = makeBackend({
      parcel: {
        ...other,
        shieldedUntil: kathmandu(Date.now() + (5 * 60 + 12) * 60_000 + 30_000),
      },
    }))
    await install(page, s)
    await openGame(page, context)
    await tapParcel(page)
    await expect(page.getByTestId('shield-badge')).toContainText(
      'Shielded · 5h 1'
    )
    const btn = page.getByTestId('tp-run-shielded')
    await expect(btn).toBeDisabled()
    await expect(btn).toContainText(/Shielded: can’t be captured for 5h 1\dm/)
    await expect(page.getByTestId('tp-run')).toHaveCount(0)
    await expect(page.getByTestId('tp-apply-shield')).toHaveCount(0)
    await page.screenshot({ path: SHOT(testInfo, 'other-shielded') })
  })

  test('not shielded (null or past): no badge, Run enabled', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    const s = (testInfo.backend = makeBackend({
      parcel: { ...other, shieldedUntil: kathmandu(Date.now() - 3_600_000) },
    }))
    await install(page, s)
    await openGame(page, context)
    await tapParcel(page)
    await expect(page.getByTestId('tp-run')).toBeEnabled()
    await expect(page.getByTestId('shield-badge')).toHaveCount(0)
    await expect(page.getByTestId('tp-run-shielded')).toHaveCount(0)
  })

  test('expiry while the popup is open: badge clears, Run comes back, no requests', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    const s = (testInfo.backend = makeBackend({
      parcel: { ...other, shieldedUntil: kathmandu(Date.now() + 150_000) },
    }))
    await install(page, s)
    await page.clock.install()
    await openGame(page, context)
    await tapParcel(page)
    await expect(page.getByTestId('shield-badge')).toContainText(
      /Shielded · 3m|2m/
    )
    const before = s.calls.length
    await page.clock.fastForward(61_000)
    await expect(page.getByTestId('shield-badge')).toContainText(
      /Shielded · (2|1)m/
    )
    await page.clock.fastForward(100_000)
    await expect(page.getByTestId('shield-badge')).toHaveCount(0)
    await expect(page.getByTestId('tp-run')).toBeEnabled()
    await page.screenshot({ path: SHOT(testInfo, 'expired') })
    const extra = s.calls.slice(before).filter((c) => /shield|parcel/.test(c))
    expect(extra, 'countdown must not hit the API').toEqual([])
  })
})
