// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import RaidChip from './RaidChip'

afterEach(cleanup)

const NOW = Date.parse('2026-12-16T10:00:00Z')
const raid = (o = {}) => ({
  eventId: 'e1',
  boss: { id: 'b1', name: 'Frost Wyrm', portraitUrl: null },
  targetScore: 5000,
  currentScore: 2000,
  endsAt: '2026-12-18T15:00:00Z', // 2d 5h
  defeated: false,
  iAmRegistered: true,
  iHaveFought: false,
  ...o,
})
const chip = () => screen.getByTestId('raid-chip')
const fill = () => chip().querySelector('.raid-chip-fill')

describe('RaidChip', () => {
  it('live, not fought: title, time left and the HP bar', () => {
    render(<RaidChip raid={raid()} now={NOW} onOpen={() => {}} />)
    expect(screen.getByText('BOSS RAID')).toBeTruthy()
    expect(screen.getByText('Ends in 2d 5h')).toBeTruthy()
    // 3000 of 5000 HP left
    expect(fill().style.transform).toBe('scaleX(0.6)')
    expect(screen.queryByText('Fought')).toBeNull()
  })

  it('live and not registered: the subtitle reads "Not registered"', () => {
    render(
      <RaidChip
        raid={raid({ iAmRegistered: false })}
        now={NOW}
        onOpen={() => {}}
      />
    )
    expect(screen.getByText('Not registered')).toBeTruthy()
    expect(screen.queryByText(/Ends in/)).toBeNull()
    expect(chip().getAttribute('aria-label')).toMatch(/Not registered/)
  })

  it('tapping it opens the raid screen', () => {
    const onOpen = vi.fn()
    render(<RaidChip raid={raid()} now={NOW} onOpen={onOpen} />)
    fireEvent.click(chip())
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('attacked today: "Attacked today" with a tick (server flag), no crown', () => {
    render(
      <RaidChip
        raid={raid({ iHaveFought: true, attackedToday: true })}
        now={NOW}
        onOpen={() => {}}
      />
    )
    expect(screen.getByText('Attacked today')).toBeTruthy()
    expect(chip().querySelector('.raid-chip-check')).toBeTruthy()
    expect(chip().querySelector('.raid-chip-crown')).toBeNull()
    expect(screen.queryByText(/Ends in/)).toBeNull()
    expect(chip().classList.contains('is-fought')).toBe(true)
  })

  it('attacked today per the phone (a run started today): same subtitle', () => {
    render(
      <RaidChip
        raid={raid({ iHaveFought: true })}
        attackedToday
        now={NOW}
        onOpen={() => {}}
      />
    )
    expect(screen.getByText('Attacked today')).toBeTruthy()
  })

  describe('the raid ends before the next attack', () => {
    const local = new Date(2026, 11, 16, 15, 0, 0).getTime()
    const midnight = new Date(2026, 11, 17, 0, 0, 0).getTime()
    const att = (endsAtMs) =>
      raid({
        iHaveFought: true,
        attackedToday: true,
        endsAt: new Date(endsAtMs).toISOString(),
      })
    it('"Attack used" (not "Attacked today") when it ends before midnight', () => {
      render(
        <RaidChip raid={att(midnight - 3600e3)} now={local} onOpen={() => {}} />
      )
      expect(screen.getByText('Attack used')).toBeTruthy()
      expect(screen.queryByText('Attacked today')).toBeNull()
      expect(chip().querySelector('.raid-chip-check')).toBeTruthy()
    })
    it('the boundary: ends exactly at midnight is "Attack used"', () => {
      render(<RaidChip raid={att(midnight)} now={local} onOpen={() => {}} />)
      expect(screen.getByText('Attack used')).toBeTruthy()
    })
    it('one ms later (still live at midnight): "Attacked today"', () => {
      render(
        <RaidChip raid={att(midnight + 1)} now={local} onOpen={() => {}} />
      )
      expect(screen.getByText('Attacked today')).toBeTruthy()
    })
  })

  it('fought on an earlier day only: back to the countdown (once a day)', () => {
    render(
      <RaidChip
        raid={raid({ iHaveFought: true, attackedToday: false })}
        now={NOW}
        onOpen={() => {}}
      />
    )
    expect(screen.getByText('Ends in 2d 5h')).toBeTruthy()
    expect(screen.queryByText('Attacked today')).toBeNull()
    expect(screen.queryByText('Fought')).toBeNull()
    expect(chip().classList.contains('is-live')).toBe(true)
  })

  it('defeated and fought: gold crown, "Fought", empty HP bar', () => {
    render(
      <RaidChip
        raid={raid({ defeated: true, currentScore: 5000, iHaveFought: true })}
        now={NOW}
        onOpen={() => {}}
      />
    )
    expect(chip().classList.contains('is-defeated')).toBe(true)
    expect(chip().querySelector('.raid-chip-crown')).toBeTruthy()
    expect(screen.getByText('Fought')).toBeTruthy()
    expect(fill().style.transform).toBe('scaleX(0)')
  })

  it('an ended raid that I fought still shows, with no countdown', () => {
    render(
      <RaidChip
        raid={raid({ endsAt: '2026-12-15T10:00:00Z', iHaveFought: true })}
        now={NOW}
        onOpen={() => {}}
      />
    )
    expect(screen.getByText('Fought')).toBeTruthy()
    // The raid is over, so the bar is greyed - but the label is still "Fought".
    expect(chip().classList.contains('is-over')).toBe(true)
  })

  it('has an accessible name with the boss and its state', () => {
    render(<RaidChip raid={raid()} now={NOW} onOpen={() => {}} />)
    expect(chip().getAttribute('aria-label')).toMatch(
      /Frost Wyrm.*Ends in 2d 5h/
    )
  })

  it('no portrait: the Phantom head; a real url: one <img> that falls back if it breaks', () => {
    const { rerender } = render(
      <RaidChip raid={raid()} now={NOW} onOpen={() => {}} />
    )
    expect(chip().querySelector('img')).toBeNull()
    expect(chip().querySelector('.boss-phantom.raid-chip-art')).toBeTruthy()
    rerender(
      <RaidChip
        raid={raid({
          boss: { name: 'W', portraitUrl: 'https://x.test/w.webp' },
        })}
        now={NOW}
        onOpen={() => {}}
      />
    )
    const img = chip().querySelector('img')
    expect(img.getAttribute('src')).toBe('https://x.test/w.webp')
    fireEvent.error(img)
    expect(chip().querySelector('img')).toBeNull()
    expect(chip().querySelector('.boss-phantom.raid-chip-art')).toBeTruthy()
  })
})
