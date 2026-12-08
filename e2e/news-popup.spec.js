import { test, seedSession } from './fixtures/base.js'
import { ok } from './fixtures/mockApi.js'
import { VETERAN } from './mocks/personas.js'

const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString()
const OLD = {
  id: 1,
  type: 'MAILBOX_ONLY',
  title: 'Old news',
  body: 'x',
  publishedAt: iso(3 * 86400000),
  readAt: null,
}
const NEW = {
  id: 2,
  type: 'MAILBOX_ONLY',
  title: 'Weekend double-XP',
  body: 'Run any distance this weekend and earn double XP. Details in the Mailbox.',
  publishedAt: iso(60000),
  readAt: null,
}

test('news popup shows once a new post appears', async ({
  mockedPage: page,
  context,
}) => {
  let list = [OLD]
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 27.7172, longitude: 85.324 })
  await seedSession(page, VETERAN)
  await page.route('**/v1/mail/find', (r) =>
    r.fulfill(ok({ content: [], totalPages: 1 }))
  )
  await page.route('**/v1/mail/broadcast/find', (r) =>
    r.fulfill(ok({ content: list, totalPages: 1 }))
  )
  await page.route('**/v1/mail/broadcast/notices/pending', (r) =>
    r.fulfill(ok([]))
  )
  await page.goto('/game')
  await page.waitForTimeout(8000)
  // The weather banner is itself a blocking popup; the news waits behind it.
  await page
    .getByRole('button', { name: /close|dismiss/i })
    .first()
    .click({ timeout: 3000 })
    .catch(() => {})
  await page.waitForTimeout(1000)
  list = [NEW, OLD]
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      value: true,
    })
    document.dispatchEvent(new Event('visibilitychange'))
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      value: false,
    })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.locator('.bcast-card').waitFor({ timeout: 15000 })
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'screenshots/news-popup/mobile-390.png' })
})
