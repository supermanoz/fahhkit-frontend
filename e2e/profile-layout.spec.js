import { test, expect, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { VETERAN } from './mocks/personas.js'

// Player profile (opened from the Leaderboard): one vertical rhythm, nothing
// overlaps (club card vs Territory history), names ellipsise, it scrolls to
// the very end. Runs at 360 and 390 wide (the two Playwright mobile projects).
const ring = (x, y) => [
  [x, y],
  [x + 0.004, y],
  [x + 0.004, y + 0.004],
  [x, y + 0.004],
]
const parcels = [0, 1, 2].map((i) => ({
  id: `p${i}`,
  ownerId: 'u1',
  areaSqMeters: 12000 + i * 900,
  geometry: [ring(85.3 + i * 0.01, 27.7)],
}))

test('profile layout: no overlaps, even gaps, scrolls to the end', async ({
  mockedPage: page,
  context,
}) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 27.7172, longitude: 85.324 })
  await seedSession(page, VETERAN)
  await page.route('**/v1/leaderboard/individual/find', (route) =>
    route.fulfill(
      ok({
        content: [
          ...[1, 2, 3].map((r) => ({
            rank: r,
            userId: `top${r}`,
            fullName: `Top ${r}`,
            nickname: `top${r}`,
            areaSqMeters: 99000 - r,
          })),
          {
            rank: 4,
            userId: 'u1',
            fullName: 'Wolfeschlegelsteinhausenbergerdorffsmithsonianexample',
            nickname: null,
            areaSqMeters: 90000,
          },
        ],
        totalPages: 1,
        totalElements: 4,
      })
    )
  )
  await page.route('**/v1/territory/history/find', (route) =>
    route.fulfill(
      ok({
        content: [0, 1, 2].map((i) => ({
          id: `h${i}`,
          occurredAt: '2026-11-2' + i + 'T06:00:00',
          mode: 'TERRITORY_CAPTURE',
          distanceMeters: 4000 + i * 500,
          areaGainedSqMeters: 10000 + i,
          currentlyHeld: i !== 2,
          outline: ring(85.3 + i * 0.01, 27.7),
        })),
        totalPages: 1,
      })
    )
  )
  await page.route('**/v1/territory/profile/u1', (route) =>
    route.fulfill(
      ok({
        userId: 'u1',
        fullName: 'Wolfeschlegelsteinhausenbergerdorffsmithsonianexample',
        nickname: null,
        totalAreaSqMeters: 90000,
        parcelCount: 3,
        level: 7,
        xp: 900,
        medals: [],
        equippedCosmetics: [],
        clubName: 'Fahh Kit',
        parcels,
      })
    )
  )
  await page.goto('/game')
  await expect(page.locator('.game-loading-overlay')).toBeHidden({
    timeout: 60_000,
  })
  await page.locator('.game-menu-btn').click()
  await page.getByRole('button', { name: 'Leaderboard', exact: true }).click()
  await page.locator('.lb-panel .lb-row').first().click()
  await expect(page.locator('.athlete-profile-content')).toBeVisible()
  await expect(page.getByTestId('territory-history')).toBeVisible()
  await expect(page.getByTestId('th-row').first()).toBeVisible()
  await page.waitForTimeout(500)

  const m = await page.evaluate(() => {
    const root = document.querySelector('.athlete-profile-content')
    const kids = [...root.children].filter(
      (el) => el.getBoundingClientRect().height > 0
    )
    const boxes = kids.map((el) => {
      const r = el.getBoundingClientRect()
      return {
        cls: el.className.toString().split(' ')[0],
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
      }
    })
    const name = root.querySelector('.game-menu-player-name')
    const overlay = document.querySelector('.athlete-profile-overlay')
    return {
      boxes,
      vw: innerWidth,
      nameClipped:
        name.scrollWidth > name.clientWidth
          ? getComputedStyle(name).textOverflow
          : 'fits',
      rows: root.querySelectorAll('[data-testid="th-row"]').length,
      maxScroll: overlay.scrollHeight - overlay.clientHeight,
      overflowX: document.documentElement.scrollWidth > innerWidth,
    }
  })
  // no horizontal overflow, nothing wider than the viewport
  expect(m.overflowX).toBe(false)
  for (const b of m.boxes) expect(b.right).toBeLessThanOrEqual(m.vw + 0.5)
  // consecutive sections never overlap; the club card's 3px drop edge counts
  for (let i = 1; i < m.boxes.length; i++) {
    const prev = m.boxes[i - 1]
    const gap = m.boxes[i].top - prev.bottom
    const need = prev.cls === 'athlete-profile-club' ? 3 : 0
    expect(gap, `${prev.cls} -> ${m.boxes[i].cls}`).toBeGreaterThanOrEqual(need)
  }
  expect(m.nameClipped).toBe('ellipsis')
  expect(m.rows).toBe(2) // 2 entries by default on a profile

  // scrolls all the way down; the last section ends above the safe bottom
  await page.evaluate(() => {
    const o = document.querySelector('.athlete-profile-overlay')
    o.scrollTop = o.scrollHeight
  })
  const end = await page.evaluate(() => {
    const last = [
      ...document.querySelector('.athlete-profile-content').children,
    ]
      .filter((el) => el.getBoundingClientRect().height > 0)
      .pop()
    return { lastBottom: last.getBoundingClientRect().bottom, vh: innerHeight }
  })
  expect(end.lastBottom).toBeLessThanOrEqual(end.vh - 8)
})

test('territory view: banner at the top, HUD faded out, map locked, Back restores', async ({
  mockedPage: page,
  context,
}) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 27.7172, longitude: 85.324 })
  await seedSession(page, VETERAN)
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
  await page.route('**/v1/territory/history/find', (route) =>
    route.fulfill(
      ok({
        content: [0, 1].map((i) => ({
          id: `h${i}`,
          occurredAt: '2026-11-20T06:00:00',
          mode: 'TERRITORY_CAPTURE',
          distanceMeters: 4000,
          areaGainedSqMeters: 10000,
          currentlyHeld: i === 0,
          outline: ring(85.3 + i * 0.01, 27.7),
        })),
        totalPages: 1,
      })
    )
  )
  await page.route('**/v1/territory/profile/u1', (route) =>
    route.fulfill(
      ok({
        userId: 'u1',
        fullName: 'Runner 4',
        totalAreaSqMeters: 90000,
        parcelCount: 1,
        level: 7,
        xp: 900,
        medals: [],
        equippedCosmetics: [],
        parcels,
      })
    )
  )
  await page.goto('/game')
  await expect(page.locator('.game-loading-overlay')).toBeHidden({
    timeout: 60_000,
  })
  await page.locator('.game-menu-btn').click()
  await page.getByRole('button', { name: 'Leaderboard', exact: true }).click()
  await page.locator('.lb-panel .lb-row').first().click()
  await page.getByTestId('th-show-on-map').first().click()

  const banner = page.getByTestId('territory-focus-banner')
  await expect(banner).toBeVisible()
  await page.waitForTimeout(1800) // fly + entrance finished
  const geo = await page.evaluate(() => {
    const r = (sel) => document.querySelector(sel)?.getBoundingClientRect()
    const b = r('.territory-focus-banner')
    // top HUD: coin pill, XP/level badge, daily chest (+ its timer badge)
    const hudEls = ['.game-hud', '.game-hud-level', '.dc-hud']
      .map((q) => document.querySelector(q))
      .filter(Boolean)
    return {
      bTop: b.top,
      bH: b.height,
      backH: r('[data-testid="territory-focus-close"]').height,
      bg: getComputedStyle(document.querySelector('.tf-name'))
        .webkitTextStrokeWidth,
      caption: document.querySelector('.tf-caption').textContent,
      bLeft: b.left,
      bRight: b.right,
      vw: innerWidth,
      hudHidden: hudEls.map((el) => {
        const cs = getComputedStyle(el)
        return cs.opacity === '0' && cs.visibility === 'hidden'
      }),
      hudCount: hudEls.length,
      fabShown: !!document.querySelector('.game-fab-wrap')?.offsetParent,
      locked: !!document.querySelector('.territory-map.is-focus-locked'),
      pane: getComputedStyle(document.querySelector('.leaflet-map-pane'))
        .transform,
    }
  })
  expect(geo.hudCount).toBeGreaterThanOrEqual(2)
  expect(geo.hudHidden.every(Boolean)).toBe(true) // HUD faded out
  expect(geo.bTop).toBeGreaterThanOrEqual(8) // top of the screen, never on the edge
  expect(geo.bTop).toBeLessThan(60)
  expect(geo.backH).toBeGreaterThanOrEqual(44) // touch target
  expect(geo.caption.toLowerCase()).toBe('viewing territory')
  expect(geo.bg).toBe('0px') // solid text on the light card
  expect(geo.bLeft).toBeGreaterThanOrEqual(12)
  expect(geo.vw - geo.bRight).toBeGreaterThanOrEqual(12)
  expect(geo.fabShown).toBe(false) // Play menu hidden
  expect(geo.locked).toBe(true)

  // pan / pinch-wheel / double tap do nothing while locked
  const box = await page.locator('.leaflet-container').boundingBox()
  const cx = box.x + box.width / 2
  const cy = box.y + box.height * 0.65
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx + 120, cy + 80, { steps: 6 })
  await page.mouse.up()
  await page.mouse.wheel(0, -400)
  await page.mouse.dblclick(cx, cy)
  await page.waitForTimeout(400)
  const after = await page.evaluate(
    () =>
      getComputedStyle(document.querySelector('.leaflet-map-pane')).transform
  )
  expect(after).toBe(geo.pane)
  await expect(
    page.locator('.game-territory-popup, .territory-popup')
  ).toHaveCount(0)

  // Back: banner leaves, profile reopens, map unlocked, Play menu returns
  await page.getByTestId('territory-focus-close').click()
  await expect(page.getByTestId('territory-focus-banner')).toHaveCount(0)
  await expect(page.locator('.athlete-profile-content')).toBeVisible()
  const restored = await page.evaluate(() => ({
    locked: !!document.querySelector('.territory-map.is-focus-locked'),
    drag: !!document.querySelector('.leaflet-dragging, .leaflet-grab'),
  }))
  expect(restored.locked).toBe(false)
  expect(restored.drag).toBe(true) // draggable again (leaflet-grab cursor class)
  // HUD fades back in
  await expect
    .poll(() =>
      page.evaluate(() => {
        const el = document.querySelector('.game-hud')
        const cs = getComputedStyle(el)
        return cs.opacity === '1' && cs.visibility === 'visible'
      })
    )
    .toBe(true)
})
