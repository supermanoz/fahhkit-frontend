// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import MedalGrid from './MedalGrid'

afterEach(cleanup)
const catalog = [
  { id: 1, name: 'Starter', category: 'MEDAL', assetUrl: null },
  { id: 2, name: 'Hat', category: 'HAT' },
]
const owned = [{ storeItem: { id: 1, category: 'MEDAL' } }]

describe('MedalGrid visibility', () => {
  it('renders nothing with no medals', () => {
    const { container } = render(
      <MedalGrid catalog={catalog} ownedItems={[]} seasonMedals={[]} />
    )
    expect(container.innerHTML).toBe('')
  })
  it('renders nothing while loading or with an empty catalog', () => {
    expect(
      render(<MedalGrid catalog={[]} ownedItems={[]} loading />).container
        .innerHTML
    ).toBe('')
    cleanup()
    expect(
      render(<MedalGrid catalog={catalog} ownedItems={owned} loading />)
        .container.innerHTML
    ).toBe('')
  })
  it('shows the section with an owned medal', () => {
    const { container } = render(
      <MedalGrid catalog={catalog} ownedItems={owned} seasonMedals={[]} />
    )
    expect(container.textContent).toContain('Medals')
    expect(container.textContent).toContain('Starter')
  })
  it('shows the section with a season medal', () => {
    const { container } = render(
      <MedalGrid
        catalog={[]}
        ownedItems={[]}
        seasonMedals={[{ id: 9, seasonNumber: 2, rankPosition: 1 }]}
      />
    )
    expect(container.textContent).toContain('Season 2')
  })
})
