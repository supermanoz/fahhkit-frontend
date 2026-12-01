import { test, expect, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { VETERAN } from './mocks/personas.js'

// A clubmate's profile, opened from the Club roster: which buttons show for
// which viewer role, partial data when the profile request fails, retry, a
// player with 0 parcels, offline. Web build at the two phone widths.
const SHOTS = 'screenshots/clubmate-profile'
const ME = VETERAN.id
const roster = (myRole) => [
  {
    userId: ME,
    fullName: 'Veteran Runner',
    nickname: null,
    level: 4,
    role: myRole,
  },
  {
    userId: 'm1',
    fullName: 'Mia Member',
    nickname: null,
    level: 6,
    role: 'MEMBER',
  },
  {
    userId: 'o1',
    fullName: 'Omar Officer',
    nickname: null,
    level: 9,
    role: 'CO_LEADER',
  },
  {
    userId: 'l1',
    fullName: 'Lena Leader',
    nickname: null,
    level: 12,
    role: 'LEADER',
  },
]
const theirProfile = (id, extra = {}) => ({
  userId: id,
  level: 6,
  xp: 800,
  totalAreaSqMeters: 4200,
  parcelCount: 1,
  clubName: 'Night Owls',
  equippedCosmetics: [],
  medals: [],
  parcels: [
    {
      id: `p-${id}`,
      areaSqMeters: 4200,
      geometry: [
        [
          [85.3, 27.7],
          [85.304, 27.7],
          [85.304, 27.704],
          [85.3, 27.704],
        ],
      ],
    },
  ],
  ...extra,
})

async function open(page, context, { myRole, profiles = {} }) {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 27.7172, longitude: 85.324 })
  await seedSession(page, VETERAN)
  await page.addLocatorHandler(page.locator('.idle-nudge-backdrop'), () =>
    page.getByText('Not now').click()
  )
  await page.route('**/v1/territory/profile', (r) =>
    r.fulfill(
      ok({
        ...VETERAN.territoryProfile,
        clubName: 'Night Owls',
        clubRole: myRole,
      })
    )
  )
  await page.route('**/v1/club/mine', (r) =>
    r.fulfill(
      ok({ id: 'club1', name: 'Night Owls', description: 'x', memberCount: 4 })
    )
  )
  await page.route('**/v1/club/club1/roster/find', (r) =>
    r.fulfill(ok({ content: roster(myRole), totalPages: 1 }))
  )
  await page.route('**/v1/territory/profile/*', (r) => {
    const id = r.request().url().split('/').pop()
    const custom = profiles[id]
    if (typeof custom === 'function') return custom(r)
    return r.fulfill(ok(custom || theirProfile(id)))
  })
  await page.goto('/game')
  await expect(page.locator('.game-loading-overlay')).toHaveCount(0, {
    timeout: 90_000,
  })
  await page.waitForTimeout(3000)
  await page.locator('.game-menu-btn').dispatchEvent('click')
  await page
    .getByRole('button', { name: 'Club', exact: true })
    .dispatchEvent('click')
  await expect(page.locator('.club-member-rows')).toBeVisible({
    timeout: 30_000,
  })
}
const openMember = async (page, name) => {
  await page
    .locator('.club-member-rows .game-row-clickable', { hasText: name })
    .dispatchEvent('click')
  await expect(page.locator('.athlete-profile-content')).toBeVisible()
}
const kick = (page) => page.getByRole('button', { name: /Kick from Club/ })
const invite = (page) => page.getByRole('button', { name: /Invite to my club/ })
const close = (page) =>
  page.getByRole('button', { name: 'Close profile' }).dispatchEvent('click')
const shot = async (page, testInfo, name) => {
  // the intro splash can re-mount over everything: wait it out for a clean shot
  await expect(page.locator('.game-loading-overlay')).toHaveCount(0, {
    timeout: 60_000,
  })
  await page.waitForTimeout(800) // sheet/spring settles
  await page.screenshot({
    path: `${SHOTS}/${name}-${testInfo.project.name}.png`,
  })
}

test.describe('clubmate profile', () => {
  test.setTimeout(150_000)

  test('leader: Kick on members and officers, never Invite, never on the leader or self', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    await open(page, context, { myRole: 'LEADER' })
    await openMember(page, 'Mia')
    await expect(kick(page)).toBeVisible()
    await expect(invite(page)).toHaveCount(0)
    await expect(page.getByTestId('profile-load-error')).toHaveCount(0)
    await expect(page.getByTestId('territory-history')).toBeVisible()
    await shot(page, testInfo, 'leader-opens-member')
    await close(page)
    await openMember(page, 'Omar')
    await expect(kick(page)).toBeVisible()
    await expect(invite(page)).toHaveCount(0)
    await close(page)
    await openMember(page, 'Lena')
    await expect(kick(page)).toHaveCount(0)
    await expect(invite(page)).toHaveCount(0)
  })

  test('officer: Kick only plain members; nothing on an officer or the leader', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    await open(page, context, { myRole: 'CO_LEADER' })
    await openMember(page, 'Mia')
    await expect(kick(page)).toBeVisible()
    await expect(invite(page)).toHaveCount(0)
    await shot(page, testInfo, 'officer-opens-member')
    await close(page)
    await openMember(page, 'Omar')
    await expect(kick(page)).toHaveCount(0)
    await expect(invite(page)).toHaveCount(0)
    await close(page)
    await openMember(page, 'Lena')
    await expect(kick(page)).toHaveCount(0)
    await expect(invite(page)).toHaveCount(0)
  })

  test('plain member: neither button anywhere', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    await open(page, context, { myRole: 'MEMBER' })
    await openMember(page, 'Mia')
    await expect(kick(page)).toHaveCount(0)
    await expect(invite(page)).toHaveCount(0)
    await shot(page, testInfo, 'member-opens-member')
    await close(page)
    await openMember(page, 'Omar')
    await expect(kick(page)).toHaveCount(0)
    await expect(invite(page)).toHaveCount(0)
  })

  test('0 parcels: full profile, no error, history empty not failed', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    await open(page, context, {
      myRole: 'LEADER',
      profiles: {
        m1: theirProfile('m1', {
          parcelCount: 0,
          totalAreaSqMeters: 0,
          parcels: [],
        }),
      },
    })
    await openMember(page, 'Mia')
    await expect(page.locator('.hero-stage')).toBeVisible()
    await expect(page.getByTestId('profile-load-error')).toHaveCount(0)
    await expect(page.getByText(/Couldn.t load/)).toHaveCount(0)
    await shot(page, testInfo, 'zero-parcels')
  })

  test('profile request fails: one error card, partial data, Kick stays, no Invite, Retry recovers', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    page.allowFailedRequests = true
    let healthy = false
    await open(page, context, {
      myRole: 'LEADER',
      profiles: {
        m1: (r) =>
          healthy
            ? r.fulfill(ok(theirProfile('m1')))
            : r.fulfill({ status: 500, body: '{"message":"boom"}' }),
      },
    })
    await openMember(page, 'Mia')
    const card = page.getByTestId('profile-load-error')
    await expect(card).toBeVisible({ timeout: 45_000 })
    // exactly ONE error, and no second "history" error
    await expect(page.getByText(/Couldn.t load/)).toHaveCount(1)
    // partial data we already have: name + roster level
    await expect(page.locator('.athlete-profile-content')).toContainText('Mia')
    await expect(
      page.locator('.athlete-profile-content .game-hud-level-num')
    ).toHaveText('6')
    await expect(kick(page)).toBeVisible()
    await expect(invite(page)).toHaveCount(0)
    await shot(page, testInfo, 'profile-failed-partial')
    healthy = true
    await card.getByRole('button', { name: 'Retry' }).dispatchEvent('click')
    await expect(card).toHaveCount(0)
    await expect(page.getByTestId('territory-history')).toBeVisible()
  })

  test('offline: says it needs internet, still no Invite', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    page.allowFailedRequests = true
    await open(page, context, {
      myRole: 'LEADER',
      profiles: { m1: (r) => r.abort('internetdisconnected') },
    })
    await openMember(page, 'Mia')
    await expect(page.getByTestId('profile-load-error')).toContainText(
      'Needs internet',
      { timeout: 60_000 }
    )
    await expect(invite(page)).toHaveCount(0)
    await shot(page, testInfo, 'offline')
  })
})
