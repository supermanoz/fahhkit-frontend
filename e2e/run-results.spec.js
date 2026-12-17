import fs from 'node:fs'
import { test, expect } from './fixtures/base.js'

// Run result messages: every outcome / state / upload code shows a plain,
// final-sounding result (title + why + what to do + buttons) - never
// "checking" or "check back later". Renders the real RunResultCard via
// e2e/previews/post-run.html, mocked data only. One screenshot per scenario
// in screenshots/run-results/.
const OUT = 'screenshots/run-results'
const ring = (n = 24) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2
    return {
      lat: 27.7172 + Math.sin(a) * 0.004,
      lng: 85.324 + Math.cos(a) * 0.005,
    }
  })
const RUN = {
  id: 7,
  points: ring(),
  distance: 5230,
  duration: 1800,
  avgPace: 5.73,
}
const training = { ...RUN, isTraining: true }
const war = { ...RUN, isWar: true }

const loop = (rejectionReason, extra = {}) => ({
  outcome: 'LOOP_NOT_CLOSED',
  rejectionReason,
  ...extra,
})

// [file, runResult, run, text that must show, buttons that must show]
const SCENARIOS = [
  [
    '01-success',
    { outcome: { outcome: 'SUCCESS' } },
    RUN,
    /Territory claimed/,
    ['OK'],
  ],
  [
    '02-no-capture',
    { outcome: { outcome: 'SUCCESS_NO_CAPTURE' } },
    RUN,
    /stronger score/,
    ['OK'],
  ],
  [
    '03-loop-not-enough-points',
    { outcome: loop('NOT_ENOUGH_POINTS') },
    RUN,
    /Not enough points/,
    ['OK'],
  ],
  [
    '04-loop-not-closed',
    { outcome: loop('LOOP_NOT_CLOSED', { loopClosureGapMeters: 63 }) },
    RUN,
    /63 m from the start/,
    ['OK'],
  ],
  [
    '05-loop-area-too-small',
    { outcome: loop('AREA_TOO_SMALL', { enclosedAreaSqMeters: 800 }) },
    RUN,
    /Your loop\s+0\.0008\s*km²/i,
    ['OK'],
  ],
  [
    '06-loop-crossed-itself',
    { outcome: loop('INVALID_GEOMETRY_AFTER_REPAIR') },
    RUN,
    /crossed itself/,
    ['OK'],
  ],
  [
    '07-cheat-detected',
    { outcome: { outcome: 'CHEAT_DETECTED' } },
    RUN,
    /vehicle/,
    ['OK'],
  ],
  [
    '08-training-scored',
    { outcome: { outcome: 'NON_TERRITORY_SCORED' }, mode: 'training' },
    training,
    /Training run scored/,
    ['OK'],
  ],
  [
    '09-raid-scored',
    { outcome: { outcome: 'NON_TERRITORY_SCORED' }, mode: 'raid' },
    RUN,
    /Raid run scored/,
    ['OK'],
  ],
  [
    '10-club-war-scored',
    { outcome: { outcome: 'NON_TERRITORY_SCORED' }, mode: 'club_war' },
    war,
    /Club war run scored/,
    ['OK'],
  ],
  [
    '11-not-rolled-out',
    { outcome: { outcome: 'TERRITORY_NOT_ROLLED_OUT' } },
    RUN,
    /Not live in your area/,
    ['OK'],
  ],
  [
    '12-late-upload',
    { outcome: { outcome: 'LATE_NO_TERRITORY' } },
    RUN,
    /XP only/,
    ['OK'],
  ],
  ['13-processing', { phase: 'processing' }, RUN, /Scoring your run/, []],
  [
    '14-processing-slow',
    { phase: 'slow' },
    RUN,
    /Taking longer than usual/,
    ['OK'],
  ],
  [
    '15-failed',
    { phase: 'failed' },
    RUN,
    /Couldn't score this run/,
    ['Contact support', 'OK'],
  ],
  ['16-offline-queued', { queued: 3 }, RUN, /3 runs waiting/, ['OK']],
  ['17-retry-no-signal', { retry: true }, RUN, /No signal, run kept/, ['OK']],
  [
    '18-upload-run-too-old',
    { upload: 'RUN_TOO_OLD' },
    null,
    /14 days/,
    ['Discard', 'OK'],
  ],
  [
    '19-upload-clock-wrong',
    { upload: 'RUN_TIME_IN_FUTURE' },
    null,
    /date and time|automatic/,
    ['Try again', 'Discard', 'OK'],
  ],
  [
    '20-upload-gps-weak',
    { upload: 'NO_ACCURATE_POINTS' },
    null,
    /too weak/,
    ['Discard', 'OK'],
  ],
  [
    '21-upload-already-logged',
    { upload: 'RUN_ALREADY_EXISTS' },
    null,
    /already/i,
    ['OK'],
  ],
  [
    '22-unknown-outcome',
    { outcome: { outcome: 'SOMETHING_NEW' } },
    RUN,
    /Run saved/,
    ['OK'],
  ],
  [
    '23-unknown-upload-code',
    { upload: 'SOMETHING_NEW' },
    null,
    /Your run is saved/,
    ['Try again', 'Discard', 'OK'],
  ],
]

const FORBIDDEN = /check back|checking|later today/i

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-390', '390x844 only')
  fs.mkdirSync(OUT, { recursive: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/e2e/previews/post-run.html')
  await page.waitForFunction(() => window.__ready)
})

for (const [file, runResult, run, match, buttons] of SCENARIOS) {
  test(file, async ({ page }) => {
    await page.evaluate((p) => window.__result(p), { runResult, run })
    const card = page.locator('.run-result-card')
    await expect(card).toBeVisible()
    await page.waitForTimeout(250)
    const text = await card.innerText()
    expect(text).toMatch(match)
    expect(text).not.toMatch(FORBIDDEN)
    // A raw code only ever lives in the small copyable Details line.
    const body = await card.locator('.run-result-note').allInnerTexts()
    for (const t of body) expect(t).not.toMatch(/\b[A-Z]{3,}_[A-Z_]{2,}\b/)
    for (const name of buttons) {
      await expect(card.getByRole('button', { name })).toBeVisible()
    }
    if (buttons.length === 0) {
      await expect(
        card.getByRole('button', { name: /^(OK|Nice)$/ })
      ).toHaveCount(0)
    }
    await page.screenshot({ path: `${OUT}/${file}.png` })
  })
}

test('OK closes; Try again and a confirmed Discard call back', async ({
  page,
}) => {
  await page.evaluate((p) => window.__result(p), {
    runResult: { upload: 'RUN_TIME_IN_FUTURE' },
    run: null,
  })
  const card = page.locator('.run-result-card')
  await card.getByRole('button', { name: 'Try again' }).click()
  expect(await page.evaluate(() => window.__retried)).toBe(1)
  await card.getByRole('button', { name: 'Discard' }).click()
  expect(await page.evaluate(() => window.__discarded || 0)).toBe(0) // asks first
  await card.getByRole('button', { name: 'Discard?' }).click()
  expect(await page.evaluate(() => window.__discarded)).toBe(1)
  await card.getByRole('button', { name: 'OK' }).click()
  expect(await page.evaluate(() => window.__closed)).toBe(1)
})
