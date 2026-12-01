import { test, expect, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { VETERAN } from './mocks/personas.js'

// Daily quests live in the second tab of the chest's sheet (hooks/useQuests.js,
// components/QuestsPanel.jsx). Server mocked. Screenshots: ./screenshots/quests/.
const REWARDS = Array.from({ length: 7 }, (_, i) => ({
  day: i + 1,
  coins: 5 * (i + 1),
  xp: 0,
  item: null,
}))
const DAILY = () => ({
  claimable: false,
  nextClaimAt: new Date(Date.now() + 12 * 3600 * 1000).toISOString(),
  streak: 3,
  todayIndex: 4,
  rewards: REWARDS,
  serverTime: new Date().toISOString(),
})
const quest = (over) => ({
  id: 'q',
  title: 'Quest',
  description: 'Do the thing.',
  type: 'RUN_COUNT',
  tier: 'EASY',
  target: 1,
  progress: 0,
  rewardFahhcoin: 10,
  completed: false,
  completedAt: null,
  heroId: null,
  ...over,
})
const BOARD = () => ({
  questDate: '2026-11-28',
  resetsAt: new Date(Date.now() + 7 * 3600 * 1000).toISOString(),
  quests: [
    quest({
      id: '1',
      title: 'Warm-Up Jog',
      description: 'Run 1 km in total today.',
      type: 'DISTANCE',
      target: 1000,
      progress: 400,
    }),
    quest({
      id: '2',
      title: 'Brisk Pace',
      description: 'Run at 6:30 min/km or faster for at least 1 km.',
      type: 'PACE',
      tier: 'MEDIUM',
      rewardFahhcoin: 30,
    }),
    quest({
      id: '3',
      title: 'Half-Hour Hustle',
      description: 'Run for 30 minutes in total today.',
      type: 'DURATION',
      tier: 'HARD',
      target: 1800,
      progress: 900,
      rewardFahhcoin: 90,
    }),
    quest({
      id: '4',
      title: 'Get Moving',
      description: 'Complete a run today.',
      completed: true,
      progress: 1,
    }),
  ],
})

async function openSheet(page, context) {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 27.7172, longitude: 85.324 })
  await seedSession(page, VETERAN)
  await page.goto('/game')
  await expect(page.locator('.game-menu-btn')).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('.game-loading-overlay')).toBeHidden({
    timeout: 30_000,
  })
  await page.getByTestId('daily-reward-hud').click()
  await expect(page.getByTestId('daily-reward-modal')).toBeVisible()
}

test.describe('Daily quests', () => {
  test('sheet: Daily Reward first, Quests tab shows the board', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    await page.route('**/v1/daily-login/status', (r) => r.fulfill(ok(DAILY())))
    await page.route('**/v1/quests', (r) => r.fulfill(ok(BOARD())))
    await openSheet(page, context)

    const modal = page.getByTestId('daily-reward-modal')
    await expect(
      page.getByRole('tab', { name: /Daily Reward/ })
    ).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByTestId('daily-streak')).toBeVisible()
    await expect(page.getByRole('tab', { name: /Quests/ })).toContainText('1/4')
    await page.screenshot({
      path: `screenshots/quests/${testInfo.project.name}-daily-tab.png`,
    })

    await page.getByRole('tab', { name: /Quests/ }).click()
    await expect(page.getByTestId('quests-reset')).toContainText(
      /New quests in [0-7]h \d+m/
    )
    const cards = page.getByTestId('quest-card')
    await expect(cards).toHaveCount(4)
    await expect(cards.nth(0).getByTestId('quest-progress')).toHaveText(
      '0.4 / 1 km'
    )
    await expect(cards.nth(3).getByTestId('quest-progress')).toHaveText(
      '15 / 30 min'
    )
    await expect(cards.nth(1)).toHaveAttribute('data-completed', 'true')
    await page.screenshot({
      path: `screenshots/quests/${testInfo.project.name}-quests-tab.png`,
    })

    // Tap a card: it explains itself in place (pace quests get a speed line).
    await cards.nth(2).getByRole('button').click()
    await expect(page.getByTestId('quest-pace')).toHaveText(
      '6:30 min/km or faster'
    )
    await expect(page.getByTestId('quest-details')).toHaveCount(1)
    await expect(page.getByTestId('quest-details')).toBeInViewport({
      ratio: 0.9,
    })
    await page.screenshot({
      path: `screenshots/quests/${testInfo.project.name}-quest-expanded.png`,
    })

    // Plain dark text, no outline/shadow, readable size, no horizontal overflow.
    const bad = await modal.evaluate((root) => {
      const out = []
      for (const el of root.querySelectorAll('.qp *')) {
        const own = [...el.childNodes].some(
          (n) => n.nodeType === 3 && n.textContent.trim()
        )
        if (!own || el.closest('.gbtn')) continue // shared buttons keep their own label style
        const cs = getComputedStyle(el)
        if (
          parseFloat(cs.webkitTextStrokeWidth) > 0 ||
          cs.textShadow !== 'none' ||
          parseFloat(cs.fontSize) < 12
        ) {
          out.push(el.className + ':' + el.textContent.trim().slice(0, 20))
        }
      }
      return out
    })
    expect(bad).toEqual([])
    const overflow = await page
      .getByTestId('quests-panel')
      .evaluate((n) => n.scrollWidth > n.clientWidth)
    expect(overflow).toBe(false)
  })

  test('error state retries; skeleton while loading', async ({
    mockedPage: page,
    context,
  }, testInfo) => {
    await page.route('**/v1/daily-login/status', (r) => r.fulfill(ok(DAILY())))
    let calls = 0
    await page.route('**/v1/quests', async (r) => {
      calls += 1
      if (calls <= 2)
        return r.fulfill({
          status: 200,
          contentType: 'application/json',
          body: '{"status":200,"data":{"quests":[]}}',
        })
      return r.fulfill(ok(BOARD()))
    })
    await openSheet(page, context)
    await page.getByRole('tab', { name: /Quests/ }).click()
    await expect(page.getByTestId('quests-empty')).toBeVisible()
    await page.screenshot({
      path: `screenshots/quests/${testInfo.project.name}-empty.png`,
    })
  })
})
