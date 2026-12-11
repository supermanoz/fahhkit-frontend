// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { OVERRIDE_KEY, initSeason } from './season'
import { GiftBox, HollyRing, MenuHeaderArt, SnowDrift } from './seasonArt'
import { GameModal } from '../game/ui/GameModal'

describe('season art', () => {
  afterEach(() => {
    cleanup()
    localStorage.removeItem(OVERRIDE_KEY)
    document.documentElement.className = ''
  })

  it('initSeason tags <html> only when the season is active', () => {
    localStorage.setItem(OVERRIDE_KEY, 'off')
    initSeason()
    expect(document.documentElement.classList.contains('season-winter')).toBe(
      false
    )
    localStorage.setItem(OVERRIDE_KEY, 'on')
    initSeason()
    expect(document.documentElement.classList.contains('season-winter')).toBe(
      true
    )
  })

  it('ring toggles its open state; gift renders', () => {
    const { container, rerender } = render(<HollyRing open={false} />)
    expect(container.querySelector('.season-ring.is-open')).toBeNull()
    rerender(<HollyRing open />)
    expect(container.querySelector('.season-ring.is-open')).toBeTruthy()
    expect(
      render(<GiftBox className="x" />).container.querySelector('svg.x')
    ).toBeTruthy()
  })

  it('menu header art renders the snow drift and the holly sprig', () => {
    const { container } = render(<MenuHeaderArt />)
    expect(container.querySelector('.season-snow-header')).toBeTruthy()
    expect(container.querySelectorAll('.season-holly circle')).toHaveLength(3)
  })

  it('popup ribbon shows the snow drift only while the season is active', () => {
    localStorage.setItem(OVERRIDE_KEY, 'off')
    const off = render(<GameModal title="Hi">x</GameModal>)
    expect(document.querySelector('.gm-ribbon')).toBeTruthy()
    expect(document.querySelector('.season-snow')).toBeNull()
    off.unmount()
    localStorage.setItem(OVERRIDE_KEY, 'on')
    render(<GameModal title="Hi">x</GameModal>)
    expect(document.querySelector('.gm-ribbon .season-snow')).toBeTruthy()
    expect(render(<SnowDrift />).container.querySelector('svg')).toBeTruthy()
  })
})
