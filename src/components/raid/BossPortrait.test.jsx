import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import BossPortrait from './BossPortrait'
import { resolveFileUrl } from '../../api/client'
import { isHiddenEmote } from '../../utils/emotes'
import { getHero } from '../../utils/heroManifest'
import {
  BOSS_FALLBACK,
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

  it('uses the head tilt, the 5th emote on the hero screen', () => {
    const { hero, emote } = BOSS_FALLBACK
    const shown = Object.keys(getHero(hero).emotes)
      .filter((k) => k !== 'idle' && !isHiddenEmote(hero, k))
      .sort()
    // emote1 is the idle slide, so it leads the list.
    expect(shown.indexOf(emote)).toBe(4)
    expect(shown[0]).toBe('emote1')
  })

  it('keeps the crop inside one sheet cell, at any size', () => {
    const { hero, emote, sheet: index, head } = BOSS_FALLBACK
    const art = getHero(hero).emotes[emote]
    const sheet = art.sheets[index]
    const cell = { w: art.sheetFrameWidth, h: art.sheetFrameHeight }
    // Every frame is in this one sheet.
    expect(sheet.frames).toBe(art.frameCount)
    expect(head.x + head.w).toBeLessThanOrEqual(cell.w)
    expect(head.y + head.w).toBeLessThanOrEqual(cell.h)
    const width = sheet.cols * cell.w
    const height = sheet.rows * cell.h
    expect(headBackgroundSize(sheet, cell, head)).toBe(
      `${(width / head.w) * 100}% ${(height / head.w) * 100}%`
    )
    // The first frame of the second row.
    const [x, y] = headFramePosition(sheet.cols, sheet, cell, head)
      .split(' ')
      .map(parseFloat)
    expect(x).toBeCloseTo((head.x / (width - head.w)) * 100)
    expect(y).toBeCloseTo(((cell.h + head.y) / (height - head.w)) * 100)
  })
})
