import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import BossPortrait from './BossPortrait'
import { resolveFileUrl } from '../../api/client'
import {
  PHANTOM_HEAD,
  headBackgroundSize,
  headFramePosition,
} from '../../utils/phantomHead'

afterEach(cleanup)

const show = (portraitUrl) =>
  render(<BossPortrait boss={{ portraitUrl }} alt="Frost" />)

describe('BossPortrait', () => {
  it.each([null, undefined, '', '   '])('falls back for %j', (url) => {
    show(url)
    expect(screen.getByTestId('boss-phantom')).toBeTruthy()
    expect(document.querySelector('img')).toBeNull()
  })

  it.each([
    'https://example.com/boss.png',
    'uploads/raid-bosses/boss.png',
    'blob:https://localhost/abc',
  ])('shows %s', (url) => {
    show(url)
    const want = url.startsWith('uploads') ? resolveFileUrl(url) : url
    expect(screen.getByAltText('Frost').getAttribute('src')).toBe(want)
    expect(screen.queryByTestId('boss-phantom')).toBeNull()
  })

  it.each(['https://example.com/404.png', 'uploads/missing.png'])(
    'falls back when %s fails to load, then tries a new one',
    (url) => {
      const view = show(url)
      fireEvent.error(screen.getByAltText('Frost'))
      expect(screen.getByTestId('boss-phantom')).toBeTruthy()
      view.rerender(
        <BossPortrait boss={{ portraitUrl: 'other.png' }} alt="Frost" />
      )
      expect(screen.queryByTestId('boss-phantom')).toBeNull()
    }
  )

  it('crops the head at any size', () => {
    const sheet = { cols: 17, rows: 2 }
    const cell = { w: 240, h: 295 }
    expect(headBackgroundSize(sheet, cell, PHANTOM_HEAD)).toMatch(/^2914\.28/)
    // Frame 17 is the first of the second row.
    const [x, y] = headFramePosition(17, sheet, cell, PHANTOM_HEAD)
      .split(' ')
      .map(parseFloat)
    expect(x).toBeCloseTo((50 / (4080 - 140)) * 100)
    expect(y).toBeCloseTo((301 / (590 - 140)) * 100)
  })
})
