import { render, screen, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import {
  formatNepalTime,
  raidAction,
  serverMs,
  RAID_ACTION,
} from '../../utils/raidState'
import RaidChip from './RaidChip'

afterEach(cleanup)

// Nepal wall clock, no zone, as the backend writes it.
const START = '2027-01-02T18:00:00'
const NOW = Date.UTC(2027, 0, 1, 12, 15) // 18:00 on 1 Jan in Nepal
const raid = (extra) => ({
  eventId: 'e1',
  boss: { name: 'Frost Wyrm' },
  targetScore: 1000,
  currentScore: 0,
  startsAt: START,
  endsAt: '2027-01-04T18:00:00',
  iAmRegistered: true,
  ...extra,
})

describe('an upcoming raid', () => {
  it('reads the backend times as Nepal time, whatever the phone says', () => {
    expect(serverMs(START)).toBe(Date.UTC(2027, 0, 2, 12, 15))
    expect(formatNepalTime(START)).toMatch(/Sat,? 2 Jan,? 18:00/)
  })

  it('waits for the start when registered or entered', () => {
    expect(raidAction(raid(), { now: NOW })).toBe(RAID_ACTION.UPCOMING)
    const entered = raid({ iAmRegistered: false, entered: true })
    expect(raidAction(entered, { now: NOW })).toBe(RAID_ACTION.UPCOMING)
    expect(raidAction(raid({ iAmRegistered: false }), { now: NOW })).toBe(
      RAID_ACTION.JOIN
    )
    expect(raidAction(raid(), { now: serverMs(START) + 1 })).toBe(
      RAID_ACTION.FIGHT
    )
  })

  it('the chip counts down to the start', () => {
    render(<RaidChip raid={raid()} now={NOW} onOpen={() => {}} />)
    expect(screen.getByTestId('raid-chip').textContent).toContain(
      'Starts in 1d 0h'
    )
    expect(document.body.textContent).not.toMatch(/coming/i)
  })
})
