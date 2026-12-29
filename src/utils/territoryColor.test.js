import { describe, expect, it } from 'vitest'
import { isVeryDark, neonColors, nightDarkStyle } from './territoryColor'

describe('neonColors', () => {
  it('gives black and dark greys a silver glow, not red', () => {
    for (const color of ['#000000', '#000', '#212121', '#808080']) {
      expect(neonColors(color).glow).toBe('#d9d9d9')
      expect(neonColors(color).core).toBe('#eeeeee')
    }
  })

  it('keeps white neutral and no darker than itself', () => {
    expect(neonColors('#FFFFFF').glow).toBe('#ffffff')
  })

  it('still saturates coloured owners', () => {
    expect(neonColors('#ff0000').glow).toBe('#ff3333')
    // Hue 210, saturation pushed from 0.5 to 0.85.
    expect(neonColors('#336699').glow).toBe('#4299f0')
  })
})

describe('isVeryDark', () => {
  it('is true only for near-black fills', () => {
    expect(isVeryDark('#000000')).toBe(true)
    expect(isVeryDark('#212121')).toBe(true)
    expect(isVeryDark('#E0A537')).toBe(false)
    expect(isVeryDark('#8B0000')).toBe(false)
    expect(isVeryDark('#808080')).toBe(false)
  })
})

describe('nightDarkStyle', () => {
  it('lifts black, navy and dark brown at night', () => {
    for (const color of ['#000000', '#212121', '#000080', '#4A2C17']) {
      expect(nightDarkStyle(color, true)).toMatchObject({
        fillColor: '#3A3D46',
        color: '#D5D8DE',
      })
    }
  })

  it('leaves the day map and brighter colours alone', () => {
    expect(nightDarkStyle('#000000', false)).toBeNull()
    expect(nightDarkStyle('#E0A537', true)).toBeNull()
    expect(nightDarkStyle('#808080', true)).toBeNull()
    expect(nightDarkStyle(undefined, true)).toBeNull()
  })

  it('has a fill whose reveal glow is neutral silver', () => {
    const { fillColor } = nightDarkStyle('#000000', true)
    expect(neonColors(fillColor).glow).toBe('#d9d9d9')
  })
})
