// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { MAP_ROTATION_ENABLED } from '../config/features'
import { getRotateWhileRunning } from './mapRotationSetting'

// The heading-up map rotation is switched off by one flag. With it off a
// stored "on" value must be ignored (the map stays north-up).
describe('map rotation feature flag', () => {
  beforeEach(() => localStorage.clear())

  it('is on by default', () => {
    expect(MAP_ROTATION_ENABLED).toBe(true)
  })

  it('the setting defaults to on and can be switched off', () => {
    expect(getRotateWhileRunning()).toBe(true)
    localStorage.setItem('fahhkit_map_rotate_while_running', 'false')
    expect(getRotateWhileRunning()).toBe(false)
  })
})
