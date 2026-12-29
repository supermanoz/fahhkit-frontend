// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import ClubBadge from './ClubBadge'
import { getClubById } from '../api/club'
import { rememberClubEmblem, resetClubEmblems } from '../state/clubEmblems'

vi.mock('../api/club', () => ({ getClubById: vi.fn() }))

beforeEach(() => {
  resetClubEmblems()
  getClubById.mockReset()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const shield = (c) => c.querySelector('svg.club-badge')
const img = (c) => c.querySelector('img.club-emblem')

describe('ClubBadge', () => {
  it('draws the emblem image, same frame as the shield', () => {
    const { container } = render(
      <ClubBadge name="Pacers" emblemUrl="https://cdn.x/e.png" size={40} />
    )
    const el = img(container)
    expect(el.getAttribute('src')).toBe('https://cdn.x/e.png')
    expect(el.getAttribute('width')).toBe('40')
    expect(Number(el.getAttribute('height'))).toBeCloseTo(44.8)
    expect(shield(container)).toBeNull()
  })

  it('resolves a relative key like a profile picture', () => {
    const { container } = render(
      <ClubBadge name="Pacers" emblemUrl="clubs/emblems/1.webp" />
    )
    expect(img(container).getAttribute('src')).toMatch(
      /^https?:\/\/.+\/clubs\/emblems\/1\.webp$/
    )
  })

  it.each([null, undefined, ''])('falls back to the shield for %j', (v) => {
    const { container } = render(<ClubBadge name="Pacers" emblemUrl={v} />)
    expect(shield(container)).not.toBeNull()
    expect(img(container)).toBeNull()
  })

  it('falls back to the shield when the image fails to load', () => {
    const { container } = render(
      <ClubBadge name="Pacers" emblemUrl="https://cdn.x/broken.png" />
    )
    fireEvent.error(img(container))
    expect(img(container)).toBeNull()
    expect(shield(container)).not.toBeNull()
  })

  it('a new URL after a failed one gets a fresh try', () => {
    const { container, rerender } = render(
      <ClubBadge name="Pacers" emblemUrl="https://cdn.x/a.png" />
    )
    fireEvent.error(img(container))
    expect(shield(container)).not.toBeNull()
    rerender(<ClubBadge name="Pacers" emblemUrl="https://cdn.x/b.png" />)
    expect(img(container).getAttribute('src')).toBe('https://cdn.x/b.png')
  })

  it('an emblem uploaded this session shows on every badge of that club (by id or name)', () => {
    const { container } = render(
      <>
        <ClubBadge name="Pacers" clubId={7} emblemUrl="https://cdn.x/old.png" />
        <ClubBadge name="PACERS" />
      </>
    )
    act(() =>
      rememberClubEmblem(
        { clubId: 7, name: 'Pacers', emblemUrl: 'https://cdn.x/new.png' },
        true
      )
    )
    const srcs = [...container.querySelectorAll('img.club-emblem')].map((i) =>
      i.getAttribute('src')
    )
    expect(srcs).toEqual(['https://cdn.x/new.png', 'https://cdn.x/new.png'])
  })

  it('a name-only badge picks up an emblem another screen already saw', () => {
    render(
      <ClubBadge
        name="Everest Runners"
        clubId={3}
        emblemUrl="https://cdn.x/er.png"
      />
    )
    const { container } = render(<ClubBadge name="Everest Runners" />)
    expect(img(container).getAttribute('src')).toBe('https://cdn.x/er.png')
    expect(screen.getAllByRole('img')).toHaveLength(2)
  })
})

describe('ClubBadge war lookup', () => {
  const badge = <ClubBadge name="Rivals" clubId={9} war />

  it('fetches once for several badges and shows the emblem whole', async () => {
    getClubById.mockResolvedValue({
      name: 'Rivals',
      emblemUrl: 'https://cdn.x/r.png',
    })
    const { container } = render(
      <>
        {badge}
        {badge}
      </>
    )
    await act(async () => {})
    expect(getClubById).toHaveBeenCalledTimes(1)
    expect(container.querySelectorAll('img.club-emblem.is-war')).toHaveLength(2)
  })

  it('asks again only after the TTL', async () => {
    vi.useFakeTimers()
    getClubById.mockResolvedValue({ name: 'Rivals', emblemUrl: null })
    const { rerender } = render(badge)
    await act(async () => {})
    rerender(<ClubBadge name="Rivals" clubId={9} war />)
    expect(getClubById).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(5 * 60 * 1000 + 1)
    rerender(<ClubBadge name="Rivals" clubId={9} war />)
    expect(getClubById).toHaveBeenCalledTimes(2)
  })

  it('keeps the shield when the lookup fails', async () => {
    getClubById.mockRejectedValue(new Error('offline'))
    const { container } = render(badge)
    await act(async () => {})
    expect(shield(container)).not.toBeNull()
  })

  it('does not fetch outside war screens', () => {
    render(<ClubBadge name="Rivals" clubId={9} />)
    expect(getClubById).not.toHaveBeenCalled()
  })

  it('an upload that kept the same URL is cache-busted', () => {
    const emblemUrl = 'https://cdn.x/same.png'
    const { container } = render(
      <ClubBadge name="Rivals" clubId={9} emblemUrl={emblemUrl} />
    )
    act(() =>
      rememberClubEmblem({ clubId: 9, name: 'Rivals', emblemUrl }, true)
    )
    expect(img(container).getAttribute('src')).toMatch(/same\.png\?v=\d+$/)
  })
})
