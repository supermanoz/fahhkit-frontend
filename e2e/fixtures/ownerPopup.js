import { expect } from '@playwright/test'
import { ok } from './mockApi.js'

// The territory view opens ONLY from a Territory history row inside the
// Territory owner popup, so specs that exercise it need that popup: a rival
// parcel is mocked 120 m north of the player (the map opens on the player,
// and the avatar's marker swallows taps right on it) and tapped.
export const PLAYER = { latitude: 27.7172, longitude: 85.324 }

export function parcelNorthOfPlayer(
  id,
  ownerId,
  { meters = 200, name = 'Rival' } = {}
) {
  const dLat = meters / 2 / 111_320
  const dLng =
    meters / 2 / (111_320 * Math.cos((PLAYER.latitude * Math.PI) / 180))
  const cLat = PLAYER.latitude + 120 / 111_320
  const lng = PLAYER.longitude
  return {
    id,
    ownerId,
    ownerName: name,
    areaSqMeters: meters * meters,
    geometry: [
      [
        [lng - dLng, cLat - dLat],
        [lng + dLng, cLat - dLat],
        [lng + dLng, cLat + dLat],
        [lng - dLng, cLat + dLat],
        [lng - dLng, cLat - dLat],
      ],
    ],
  }
}

export async function mockNearParcels(page, parcels) {
  await page.route('**/v1/territory/parcel/near**', (route) =>
    route.fulfill(ok(parcels))
  )
}

// Taps the parcel and waits for the owner popup (retrying while the intro
// overlay / idle nudge modal is still in the way).
export async function openOwnerPopup(page) {
  const popup = page.getByTestId('territory-popup')
  await expect(async () => {
    const nudge = page.getByRole('button', { name: 'Not now' })
    if (await nudge.isVisible().catch(() => false)) await nudge.click()
    const box = await page.locator('.territory-map').boundingBox()
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 - 112)
    await expect(popup).toBeVisible({ timeout: 1500 })
  }).toPass({ timeout: 40_000 })
  return popup
}
