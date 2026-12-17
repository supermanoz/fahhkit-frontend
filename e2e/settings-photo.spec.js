import { test, expect, seedSession } from './fixtures/base.js'
import { VETERAN } from './mocks/personas.js'
import { ok } from './fixtures/mockApi.js'

// Settings -> Personal information (top card): picking a photo POSTs it to
// /v1/user/upload-profile-picture and confirms with a toast.
test('Settings: change profile picture card is first and uploads', async ({
  mockedPage: page,
  context,
}) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 27.7172, longitude: 85.324 })
  let uploaded = false
  await page.route('**/v1/user/upload-profile-picture', (r) => {
    uploaded = true
    return r.fulfill(ok({ ...VETERAN.user, profilePictureUrl: null }))
  })
  await seedSession(page, VETERAN)
  await page.goto('/game')
  await expect(page.locator('.game-menu-btn')).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('.game-loading-overlay')).toBeHidden({
    timeout: 60_000,
  })
  await page.locator('.game-menu-btn').click()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const first = page.locator('.set-page .set-card').first()
  await expect(first).toHaveAttribute('data-testid', 'settings-photo')
  await page.getByTestId('photo-input').setInputFiles({
    name: 'me.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    ),
  })
  await expect(page.getByText('Profile picture updated')).toBeVisible()
  expect(uploaded).toBe(true)
})
