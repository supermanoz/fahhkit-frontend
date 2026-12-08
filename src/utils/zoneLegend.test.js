// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { isZoneLegendSeen, markZoneLegendSeen } from './zoneLegend'

beforeEach(() => localStorage.clear())

describe('zone legend', () => {
  it('shows until dismissed, then never again', () => {
    expect(isZoneLegendSeen()).toBe(false)
    markZoneLegendSeen()
    expect(isZoneLegendSeen()).toBe(true)
  })
})
