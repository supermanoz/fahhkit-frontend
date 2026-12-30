// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  __resetMaintenanceForTests,
  checkMaintenance,
  getMaintenanceWindow,
  maintenancePhase,
  parseWindow,
  setMaintenanceUrlProvider,
} from './maintenanceWindow'

const data = {
  startsAtEpochMillis: 10_000,
  endsAtEpochMillis: 20_000,
  serverTimeEpochMillis: 5_000,
  message: ' Upgrading ',
}
const reply = (body, ok = true) =>
  vi.fn().mockResolvedValue({ ok, json: async () => body })

describe('maintenance window', () => {
  beforeEach(() => setMaintenanceUrlProvider(() => '/v1/maintenance'))
  afterEach(() => {
    __resetMaintenanceForTests()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('works in server time when the phone clock is wrong', () => {
    // The phone is 1 000 000 ms ahead of the server.
    const win = parseWindow(data, 1_005_000)
    expect(win.message).toBe('Upgrading')
    expect(maintenancePhase(win, 1_005_000)).toBe('UPCOMING')
    expect(maintenancePhase(win, 1_010_000)).toBe('ACTIVE')
    expect(maintenancePhase(win, 1_020_000)).toBeNull()
  })

  it('keeps the window when a later read fails, drops it on "none"', async () => {
    vi.stubGlobal('fetch', reply({ status: 200, data }))
    await checkMaintenance()
    expect(getMaintenanceWindow().endsAt).toBe(20_000)

    vi.stubGlobal('fetch', reply(null, false))
    await checkMaintenance()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    await checkMaintenance()
    expect(getMaintenanceWindow().endsAt).toBe(20_000)

    vi.stubGlobal('fetch', reply({ status: 200, data: null }))
    await checkMaintenance()
    expect(getMaintenanceWindow()).toBeNull()
  })
})
