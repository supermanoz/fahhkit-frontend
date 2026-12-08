// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PendingRunsList from './PendingRunsList'

afterEach(cleanup)
const NOW = Date.parse('2026-03-10T12:00:00Z')
const ago = (h) => new Date(NOW - h * 3600 * 1000).toISOString()
const rec = (id, status, over = {}, extra = {}) => ({
  clientRunId: id,
  status,
  summary: {
    mode: 'training',
    distance: 3000,
    duration: 900,
    startedAt: ago(2),
    endedAt: ago(1.7),
    ...over,
  },
  ...extra,
})
const handlers = () => ({
  onRetry: vi.fn(),
  onDelete: vi.fn(),
  onSync: vi.fn(),
})

describe('PendingRunsList', () => {
  it('renders nothing when the outbox is empty', () => {
    const { container } = render(<PendingRunsList runs={[]} now={NOW} />)
    expect(container.firstChild).toBeNull()
  })
  it('Sync now appears for waiting runs and calls the flush', async () => {
    const h = handlers()
    render(<PendingRunsList runs={[rec('a', 'waiting')]} now={NOW} {...h} />)
    await userEvent.click(screen.getByTestId('pending-sync'))
    expect(h.onSync).toHaveBeenCalledTimes(1)
  })
  it('a waiting run is one plain row: no Delete, no Export GPX', () => {
    render(
      <PendingRunsList runs={[rec('a', 'waiting')]} now={NOW} {...handlers()} />
    )
    expect(screen.queryByText('Delete')).toBeNull()
    expect(screen.queryByText(/Export/)).toBeNull()
    expect(screen.getByText('Waiting for internet')).toBeTruthy()
  })
  it('a failed run opens a popup with the reason; Retry and Delete live there', async () => {
    const h = handlers()
    render(
      <PendingRunsList
        runs={[rec('f', 'failed', {}, { error: { message: 'Pace too fast' } })]}
        now={NOW}
        {...h}
      />
    )
    expect(screen.queryByText('Retry')).toBeNull()
    expect(screen.queryByText('Pace too fast')).toBeNull()
    await userEvent.click(screen.getByTestId('pending-failed-row'))
    expect(screen.getByTestId('pending-fail-why').textContent).toBe(
      'Pace too fast'
    )
    await userEvent.click(screen.getByTestId('pending-retry'))
    expect(h.onRetry).toHaveBeenCalledWith('f')
    await userEvent.click(screen.getByTestId('pending-failed-row'))
    await userEvent.click(screen.getByTestId('pending-delete'))
    expect(h.onDelete).toHaveBeenCalledWith('f')
  })
  it('a too-old failed run can only be deleted', async () => {
    const r = rec(
      'o',
      'failed',
      {},
      { error: { message: 'Too old', errorCode: 'RUN_TOO_OLD' } }
    )
    render(<PendingRunsList runs={[r]} now={NOW} {...handlers()} />)
    await userEvent.click(screen.getByTestId('pending-failed-row'))
    expect(screen.queryByTestId('pending-retry')).toBeNull()
    expect(screen.getByTestId('pending-delete').textContent).toBe('Discard')
    expect(screen.getByTestId('pending-failed-row').textContent).toMatch(
      /Couldn't upload/
    )
  })
  it('a queued run at 13+ days says "Upload soon"', () => {
    const r = rec('s', 'waiting', {
      endedAt: new Date(NOW - 13.2 * 864e5).toISOString(),
    })
    render(<PendingRunsList runs={[r]} now={NOW} {...handlers()} />)
    expect(screen.getByTestId('pending-run-late').textContent).toBe(
      "Upload soon - runs older than 14 days can't be saved"
    )
  })
  it('an uploading run has nothing to press', () => {
    render(
      <PendingRunsList
        runs={[rec('u', 'uploading')]}
        now={NOW}
        {...handlers()}
      />
    )
    expect(screen.queryByRole('button')).toBeNull()
  })
  it('shows the upload deadline when it is close (14-day limit)', () => {
    render(
      <PendingRunsList
        runs={[rec('a', 'waiting', { endedAt: ago(12 * 24 + 2) })]}
        now={NOW}
        {...handlers()}
      />
    )
    expect(screen.getByTestId('pending-run-late').textContent).toMatch(
      /Expires in 2 days/
    )
  })
})
