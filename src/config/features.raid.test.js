import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseRaidFlag } from './features'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('RAID_ENABLED (on by default, VITE_RAID=false is the kill switch)', () => {
  it.each([
    [undefined, true],
    ['', true],
    ['true', true],
    ['TRUE', true],
    ['1', true],
    ['anything else', true],
    ['false', false],
    ['FALSE', false],
    [' false ', false],
  ])('VITE_RAID=%j -> %s', (value, on) => {
    expect(parseRaidFlag(value)).toBe(on)
  })

  it('the exported flag is ON when VITE_RAID is not set', async () => {
    vi.stubEnv('VITE_RAID', '')
    vi.resetModules()
    expect((await import('./features')).RAID_ENABLED).toBe(true)
  })
  it('VITE_RAID=false turns it off', async () => {
    vi.stubEnv('VITE_RAID', 'false')
    vi.resetModules()
    expect((await import('./features')).RAID_ENABLED).toBe(false)
  })
  it('VITE_RAID=true keeps it on', async () => {
    vi.stubEnv('VITE_RAID', 'true')
    vi.resetModules()
    expect((await import('./features')).RAID_ENABLED).toBe(true)
  })
})
