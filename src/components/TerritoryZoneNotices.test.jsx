// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import {
  ZoneOutsideChip,
  ZoneOutsideSheet,
  ZoneStartConfirm,
} from './TerritoryZoneNotices'
import ZoneExitNotice from './ZoneExitNotice'

afterEach(cleanup)

describe('ZoneOutsideChip', () => {
  it('says territory is not rolled out here and opens the sheet on tap', () => {
    const onOpen = vi.fn()
    render(<ZoneOutsideChip onOpen={onOpen} />)
    fireEvent.click(screen.getByText('Territory not rolled out here'))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })
})

describe('ZoneOutsideSheet', () => {
  it('offers the city request when not requested yet', () => {
    const onRequest = vi.fn()
    render(<ZoneOutsideSheet onRequest={onRequest} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Request my city' }))
    expect(onRequest).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Already requested')).toBeNull()
  })

  it('shows "Already requested" with the count, and no request button', () => {
    render(
      <ZoneOutsideSheet
        alreadyRequested
        requestCount={12}
        onRequest={() => {}}
        onClose={() => {}}
      />
    )
    expect(screen.getByText('Already requested')).toBeTruthy()
    expect(screen.getByTestId('zone-request-count').textContent).toMatch('12')
    expect(screen.queryByRole('button', { name: 'Request my city' })).toBeNull()
  })

  it('shows a request error', () => {
    render(
      <ZoneOutsideSheet
        submitError="No connection."
        onRequest={() => {}}
        onClose={() => {}}
      />
    )
    expect(screen.getByRole('alert').textContent).toBe('No connection.')
  })
})

describe('ZoneStartConfirm', () => {
  it('Start anyway / Cancel, with the pace-and-effort wording', () => {
    const onStart = vi.fn()
    const onCancel = vi.fn()
    render(<ZoneStartConfirm onStart={onStart} onCancel={onCancel} />)
    expect(
      screen.getByText(
        "Territory isn't available here. This run will count for pace and effort only."
      )
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Start anyway' }))
    expect(onStart).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })
})

describe('ZoneExitNotice', () => {
  it('shows the message, distance and a dismiss button - and never claims a discard', () => {
    const onDismiss = vi.fn()
    render(
      <ZoneExitNotice
        visible
        distanceMeters={430}
        bearingDeg={270}
        facingDeg={90}
        onDismiss={onDismiss}
      />
    )
    const box = screen.getByTestId('zone-exit')
    expect(box.textContent).toMatch("You're outside the territory zone")
    expect(box.textContent).toMatch('Go back to the zone to keep capturing.')
    expect(box.textContent).toMatch('430 m away')
    expect(box.textContent).not.toMatch(/discard|stopped|cancel/i)
    // Walk west while facing east: the arrow points straight behind you.
    expect(screen.getByTestId('zone-exit-arrow').style.transform).toBe(
      'rotate(180deg)'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('formats long distances in km', () => {
    render(<ZoneExitNotice visible distanceMeters={2350} bearingDeg={0} />)
    expect(screen.getByTestId('zone-exit').textContent).toMatch('2.4 km away')
  })

  it('"Back in the zone" when it clears', () => {
    render(<ZoneExitNotice visible={false} backInside />)
    expect(screen.getByTestId('zone-back').textContent).toBe('Back in the zone')
  })

  it('renders nothing otherwise', () => {
    const { container } = render(<ZoneExitNotice visible={false} />)
    expect(container.firstChild).toBeNull()
  })
})

describe('ZoneLegendChip', () => {
  it('explains the gray and can be dismissed', async () => {
    const { ZoneLegendChip } = await import('./TerritoryZoneNotices')
    const onDismiss = vi.fn()
    render(<ZoneLegendChip onDismiss={onDismiss} />)
    expect(screen.getByTestId('zone-legend').textContent).toMatch(
      'Clouds = territory not rolled out here'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })
})
