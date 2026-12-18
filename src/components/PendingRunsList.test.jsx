// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PendingRunsList from './PendingRunsList'

const copyRunData = vi.hoisted(() => vi.fn(async () => true))
const sendRunDataToSupport = vi.hoisted(() => vi.fn(async () => 'shared'))
vi.mock('../utils/runDataExport', () => ({ copyRunData, sendRunDataToSupport }))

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
  it('a waiting run that failed for a real reason says so, not "Waiting for internet"', () => {
    const r = rec(
      'x',
      'waiting',
      {},
      {
        attempts: 1,
        error: {
          status: 0,
          kind: 'timeout',
          timeoutMs: 120_000,
          bytes: 3_800_000,
        },
      }
    )
    render(<PendingRunsList runs={[r]} now={NOW} {...handlers()} />)
    expect(screen.queryByText('Waiting for internet')).toBeNull()
    expect(screen.getByText('Retrying')).toBeTruthy()
    expect(screen.getByTestId('pending-run-reason').textContent).toBe(
      'Timeout after 120 s · 3.6 MB · try 1/3'
    )
  })
  it('a stuck run explains itself and offers Retry, Copy run data and Send to support', async () => {
    const h = handlers()
    const r = rec(
      'st',
      'failed',
      {},
      { attempts: 3, error: { status: 502, stuck: true, message: 'x' } }
    )
    render(<PendingRunsList runs={[r]} now={NOW} {...h} />)
    expect(screen.getByTestId('pending-failed-row').textContent).toMatch(
      /Upload stopped/
    )
    await userEvent.click(screen.getByTestId('pending-failed-row'))
    expect(screen.getByTestId('pending-fail-why').textContent).toMatch(
      /still saved on this phone/
    )
    expect(screen.getByTestId('pending-fail-reason').textContent).toBe(
      'Server error 502 · gave up after 3 tries'
    )
    await userEvent.click(screen.getByTestId('pending-copy-data'))
    expect(copyRunData).toHaveBeenCalledWith(r)
    expect(screen.getByTestId('pending-export-note').textContent).toBe(
      'Run data copied.'
    )
    await userEvent.click(screen.getByTestId('pending-send-support'))
    expect(sendRunDataToSupport).toHaveBeenCalledWith(r)
    expect(screen.getByTestId('pending-retry')).toBeTruthy()
  })
})

describe('PendingRunsList boss-raid run', () => {
  const raidFailed = () =>
    rec(
      'r',
      'failed',
      { mode: 'raid', eventId: 'e1' },
      { error: { message: 'Server busy', stuck: true } }
    )

  it('a failed raid run offers Retry but never Delete', async () => {
    const h = handlers()
    render(<PendingRunsList runs={[raidFailed()]} now={NOW} {...h} />)
    await userEvent.click(screen.getByTestId('pending-failed-row'))
    expect(await screen.findByTestId('pending-retry')).toBeTruthy()
    expect(screen.queryByTestId('pending-delete')).toBeNull()
    expect(screen.getByTestId('pending-raid-note').textContent).toMatch(
      /boss attack for the day/i
    )
    // Copy / send to support stay: the run data is never lost either way.
    expect(screen.getByTestId('pending-copy-data')).toBeTruthy()
  })

  it('a failed plain run still has Delete (unchanged)', async () => {
    render(
      <PendingRunsList
        runs={[rec('f', 'failed', {}, { error: { message: 'Pace too fast' } })]}
        now={NOW}
        {...handlers()}
      />
    )
    await userEvent.click(screen.getByTestId('pending-failed-row'))
    expect(await screen.findByTestId('pending-delete')).toBeTruthy()
    expect(screen.queryByTestId('pending-raid-note')).toBeNull()
  })

  const raidWith = (error, status = 'failed') =>
    rec('r', status, { mode: 'raid', eventId: 'e1' }, { error })

  it.each([
    'PAID_REGISTRATION_REQUIRED',
    'EVENT_TYPE_NOT_RUN_LOGGABLE',
    'EVENT_NON_EXISTENT',
  ])(
    'a raid run refused with %s can be discarded, behind a confirm',
    async (errorCode) => {
      const h = handlers()
      render(
        <PendingRunsList
          runs={[raidWith({ message: 'no', errorCode })]}
          now={NOW}
          {...h}
        />
      )
      await userEvent.click(screen.getByTestId('pending-failed-row'))
      expect(screen.queryByTestId('pending-delete')).toBeNull()
      await userEvent.click(await screen.findByTestId('pending-raid-discard'))
      // Asked first: nothing is deleted yet, and the wording says nothing was spent.
      expect(h.onDelete).not.toHaveBeenCalled()
      expect(
        (await screen.findByTestId('raid-rejected-discard-text')).textContent
      ).toBe('This run was rejected and did not use your fight.')
      await userEvent.click(screen.getByTestId('raid-rejected-discard-confirm'))
      expect(h.onDelete).toHaveBeenCalledWith('r')
    }
  )

  it('"Keep it" leaves the run alone', async () => {
    const h = handlers()
    render(
      <PendingRunsList
        runs={[raidWith({ errorCode: 'EVENT_NON_EXISTENT' })]}
        now={NOW}
        {...h}
      />
    )
    await userEvent.click(screen.getByTestId('pending-failed-row'))
    await userEvent.click(await screen.findByTestId('pending-raid-discard'))
    await userEvent.click(
      await screen.findByRole('button', { name: 'Keep it' })
    )
    expect(h.onDelete).not.toHaveBeenCalled()
  })

  it.each([
    ['network', { status: 0, message: 'offline' }],
    ['5xx', { status: 503, message: 'busy' }],
    ['cheat check', { errorCode: 'CHEAT_DETECTED', message: 'x' }],
    ['already exists', { errorCode: 'RUN_ALREADY_EXISTS', message: 'x' }],
    ['no code', { message: 'weird' }],
  ])('a raid run failed by %s can never be discarded', async (_n, error) => {
    render(
      <PendingRunsList runs={[raidWith(error)]} now={NOW} {...handlers()} />
    )
    await userEvent.click(screen.getByTestId('pending-failed-row'))
    expect(await screen.findByTestId('pending-raid-note')).toBeTruthy()
    expect(screen.queryByTestId('pending-raid-discard')).toBeNull()
    expect(screen.queryByTestId('pending-delete')).toBeNull()
  })
})
