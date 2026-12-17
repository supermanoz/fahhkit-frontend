// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import ServerStatusGate from './ServerStatusGate'
import {
  FAILURES_TO_DOWN,
  __resetForTests,
  __setServerStateForTests,
  reportApiFailure,
  reportApiResponse,
  setRunActive,
} from '../utils/serverStatus'

vi.mock('./GameLoadingBackdrop', () => ({
  default: () => <div data-testid="backdrop" />,
}))

beforeEach(() => {
  __resetForTests()
  Object.defineProperty(navigator, 'onLine', {
    value: true,
    configurable: true,
  })
})
afterEach(() => {
  cleanup()
  __resetForTests()
})

const goDown = () =>
  act(() => {
    for (let i = 0; i < FAILURES_TO_DOWN; i++) reportApiFailure()
  })

describe('ServerStatusGate', () => {
  it('renders nothing while the server answers', () => {
    render(<ServerStatusGate />)
    expect(screen.queryByText('Under maintenance')).toBeNull()
  })

  it('shows the maintenance screen with only logo, title and one line', () => {
    render(<ServerStatusGate />)
    goDown()
    expect(screen.getByText('Under maintenance')).toBeTruthy()
    expect(
      screen.getByText(
        "We're making Run Conquest better. Please check back soon."
      )
    ).toBeTruthy()
    expect(screen.getByAltText('Run Conquest')).toBeTruthy()
    expect(screen.getByTestId('backdrop')).toBeTruthy()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('lifts when the server answers again', () => {
    render(<ServerStatusGate />)
    goDown()
    act(() => reportApiResponse(200))
    expect(screen.queryByText('Under maintenance')).toBeNull()
  })

  it('never covers a run in progress - only a small notice', () => {
    render(<ServerStatusGate />)
    act(() => setRunActive(true))
    goDown()
    expect(screen.queryByText('Under maintenance')).toBeNull()
    expect(screen.getByRole('status').textContent).toMatch(
      /saved on this device/
    )
    // run ends while still down -> now the full screen may show
    act(() => setRunActive(false))
    expect(screen.getByText('Under maintenance')).toBeTruthy()
  })

  it('shows the server maintenance message and the loading backdrop', () => {
    render(<ServerStatusGate />)
    act(() => {
      __setServerStateForTests({
        down: true,
        since: 1,
        message: 'Back at 6 pm',
      })
    })
    expect(screen.getByText('Back at 6 pm')).toBeInTheDocument()
    expect(screen.getByTestId('backdrop')).toBeInTheDocument()
    expect(screen.queryByText(/check back soon/i)).toBeNull()
  })
})
