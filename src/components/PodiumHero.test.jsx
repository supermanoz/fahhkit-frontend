// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LeaderboardPodium from './LeaderboardPodium'
import {
  MAX_PODIUM_SPRITE_BYTES,
  pickPodiumAsset,
  spriteBytes,
} from './PodiumHero'
import { podiumHeroFromCosmetics } from '../hooks/usePodiumHeroes'

vi.mock('./AnimatedSprite', () => ({
  default: ({ active }) => (
    <i data-testid="sprite" data-active={String(active)} />
  ),
}))

afterEach(cleanup)

const item = (category, name, extra = {}) => ({
  storeItem: { category, name, id: `${category}-${name}`, ...extra },
})

describe('podiumHeroFromCosmetics', () => {
  it('returns the equipped hero and its equipped emote', () => {
    const r = podiumHeroFromCosmetics(
      [
        item('HERO', 'Blaze', { heroId: 1 }),
        item('EMOTE', 'emote3', { heroId: 1 }),
      ],
      []
    )
    expect(r.heroName).toBe('Blaze')
    expect(r.emoteName).toBe('emote3')
  })

  it('no emote equipped -> emoteName null (plays idle)', () => {
    const r = podiumHeroFromCosmetics(
      [item('HERO', 'Blaze', { heroId: 1 })],
      []
    )
    expect(r).toEqual({ heroName: 'Blaze', emoteName: null })
  })

  it('no hero equipped -> no hero name (caller falls back to the default idle)', () => {
    expect(podiumHeroFromCosmetics([], []).emoteName).toBeNull()
  })
})

describe('pickPodiumAsset', () => {
  it('no emote -> the idle pose', () => {
    expect(pickPodiumAsset('blaze', null)).toBe(
      pickPodiumAsset('blaze', 'nonexistent')
    )
  })

  it('never returns a sprite bigger than the phone-safe cap unless it is idle', () => {
    for (const hero of ['blaze', 'comet', 'bolt', 'nova']) {
      for (let n = 1; n <= 12; n++) {
        const a = pickPodiumAsset(hero, `emote${n}`)
        if (a) {
          expect(spriteBytes(a)).toBeLessThanOrEqual(
            Math.max(
              MAX_PODIUM_SPRITE_BYTES,
              spriteBytes(pickPodiumAsset(hero, null))
            )
          )
        }
      }
    }
  })
})

describe('podium with heroes', () => {
  const entries = [1, 2, 3, 4].map((rank) => ({
    key: `u${rank}`,
    rank,
    name: `R${rank}`,
    area: <span>{rank}</span>,
  }))

  it('renders a hero per podium spot on the stage, none for rank 4+', () => {
    const heroes = {
      u1: { heroName: 'blaze', emoteName: null },
      u2: { heroName: 'comet', emoteName: null },
      u3: undefined,
    }
    const { container, getAllByTestId } = render(
      <LeaderboardPodium entries={entries} heroes={heroes} />
    )
    expect(getAllByTestId('lb-podium-hero')).toHaveLength(2)
    // The artwork carries the banners: no crown, no 1st/2nd/3rd pills.
    expect(container.querySelector('.lb-podium-crown')).toBeNull()
    expect(container.querySelector('.lb-podium-place')).toBeNull()
    expect(
      [...container.querySelectorAll('.lb-stage-hero')].map((n) =>
        n.getAttribute('aria-label')
      )
    ).toEqual(['2nd: R2', '1st: R1', '3rd: R3'])
    // Names sit on the page below the stage artwork, in 2nd, 1st, 3rd order.
    expect(
      [...container.querySelectorAll('.lb-stage-names .lb-stage-name')].map(
        (n) => n.textContent
      )
    ).toEqual(['R2', 'R1', 'R3'])
    expect(container.querySelector('.lb-list').textContent).toContain('R4')
  })

  it('without heroes (clubs) the podium is unchanged', () => {
    const { container } = render(<LeaderboardPodium entries={entries} />)
    expect(container.querySelector('.lb-podium-plat')).toBeNull()
  })
})
