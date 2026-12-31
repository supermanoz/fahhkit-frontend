import { vi } from 'vitest'

// GET /v1/raid/current for tests that script /latest only: the same answer,
// less the raids /current never returns (defeated ones). Read after the store
// has made both calls, so /latest's call counts stay as each test wrote them.
export const raidApiExtras = (getLatestRaid) => ({
  getCurrentRaid: vi.fn(async () => {
    await null
    const raid = await getLatestRaid.mock.results.at(-1)?.value
    return raid?.defeated ? null : raid
  }),
  getEvent: vi.fn().mockResolvedValue({}),
  getMyRaidChoices: vi.fn().mockResolvedValue([]),
})
