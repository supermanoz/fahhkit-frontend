import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { ClubWarSquadList } from './ClubWarRoster'
import { BORDERS } from '../avatarBorders'

// jsdom never loads images; pretend every sprite finished loading.
vi.mock('../hooks/useImageStatus', () => ({
  useImageStatus: (src) => (src ? 'loaded' : 'idle'),
}))

afterEach(cleanup)

describe('roster avatar borders', () => {
  it('renders the animated sprite (not a still) for a player with avatarBorder', () => {
    const b = BORDERS.find((x) => x.file)
    const squad = [
      {
        userId: 'a',
        nickname: 'Ann',
        runId: 'r',
        avatarBorder: { name: b.name },
      },
      { userId: 'b', nickname: 'Bob', runId: null, avatarBorder: null },
    ]
    const { container } = render(
      <ClubWarSquadList
        squad={squad}
        userId="x"
        status="BATTLE"
        heroLabel={() => 'Comet'}
      />
    )
    const rows = container.querySelectorAll('.cwr-row')
    expect(rows[0].querySelector(`.ab[data-border="${b.slug}"]`)).toBeTruthy()
    expect(rows[0].querySelector(`.ab-sheet-${b.slug}`)).toBeTruthy()
    expect(rows[1].querySelector('.ab-art')).toBeNull()
  })
})
