import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./client', () => ({ getJson: vi.fn(), postJson: vi.fn() }))

import { getJson, postJson } from './client'
import { findTerritoryCities } from './territoryRollout'

const enabled = [
  { cityId: 2, cityName: 'Pokhara', enabled: true },
  { cityId: 1, cityName: 'Kathmandu', enabled: true },
  { cityId: 3, cityName: 'Lalitpur', enabled: true },
]

describe('findTerritoryCities', () => {
  beforeEach(() => vi.clearAllMocks())

  it('Enabled uses /city/enabled, never sends an enabled search field', async () => {
    getJson.mockResolvedValue(enabled)
    const page = await findTerritoryCities(1, 20, '', 'enabled')
    expect(getJson).toHaveBeenCalledWith('/v1/territory-rollout/city/enabled')
    expect(postJson).not.toHaveBeenCalled()
    expect(page.content.map((c) => c.cityName)).toEqual([
      'Kathmandu',
      'Lalitpur',
      'Pokhara',
    ])
  })

  it('Enabled searches by name and pages locally', async () => {
    getJson.mockResolvedValue(enabled)
    const hit = await findTerritoryCities(1, 20, 'pok', 'enabled')
    expect(hit.content).toHaveLength(1)
    const p2 = await findTerritoryCities(2, 2, '', 'enabled')
    expect(p2.content.map((c) => c.cityName)).toEqual(['Pokhara'])
    expect(p2.totalPages).toBe(2)
  })

  it('All and Disabled never send an enabled search field', async () => {
    postJson.mockResolvedValue({
      content: [
        { cityId: 1, enabled: true },
        { cityId: 2, enabled: false },
      ],
      totalPages: 1,
    })
    await findTerritoryCities(1, 20, 'kat', 'all')
    expect(postJson.mock.calls[0][1].search).toEqual([
      { field: 'name', value: 'kat' },
    ])
    const dis = await findTerritoryCities(1, 20, '', 'disabled')
    expect(postJson.mock.calls[1][1].search).toBeUndefined()
    expect(dis.content).toEqual([{ cityId: 2, enabled: false }])
  })
})
