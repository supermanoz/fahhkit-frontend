// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import PlayerNameRow from './PlayerNameRow'

// jsdom has no layout: fake widths by element class. Row = 320px (a 360px
// phone minus padding); the name is as wide as its text * 8px; the aside is
// the pill widths we are testing with.
function fakeWidths(asideW) {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(320)
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(
    function () {
      if (this.classList.contains('game-menu-player-name-aside')) return asideW
      if (this.classList.contains('game-menu-player-name-text'))
        return this.textContent.length * 8
      return 0
    }
  )
}

beforeEach(() => vi.restoreAllMocks())
afterEach(cleanup)

const layout = (c) =>
  c.querySelector('.game-menu-player-name-row').dataset.layout

describe('PlayerNameRow at 360px', () => {
  it('short name + small badge: name centred', () => {
    fakeWidths(40)
    const { container } = render(
      <PlayerNameRow name="Joe">
        <i />
      </PlayerNameRow>
    )
    expect(layout(container)).toBe('centered')
  })

  it('"joe_in_hoe" + "Strong Amateur" pill: pill wraps under the name', () => {
    fakeWidths(170)
    const { container } = render(
      <PlayerNameRow name="joe_in_hoe_the_runner">
        <i />
      </PlayerNameRow>
    )
    expect(layout(container)).toBe('stacked')
    expect(container.querySelector('.game-menu-player-name-aside')).toBeTruthy()
  })

  it('medium name + pill fit on one line but not symmetrically: inline', () => {
    fakeWidths(130)
    const { container } = render(
      <PlayerNameRow name="joe_in_hoe">
        <i />
      </PlayerNameRow>
    )
    expect(layout(container)).toBe('inline')
  })
})
