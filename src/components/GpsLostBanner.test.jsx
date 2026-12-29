// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import GpsLostBanner from './GpsLostBanner'

const tick = (ms) => act(() => vi.advanceTimersByTime(ms))
const banner = () => screen.queryByTestId('gps-lost')

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('GpsLostBanner', () => {
  it('shows after 30 s without a point and clears when points resume', () => {
    const { rerender } = render(
      <GpsLostBanner active lastPointAt={Date.now()} />
    )
    tick(29_000)
    expect(banner()).toBeNull()
    tick(1000)
    expect(banner().textContent).toBe('GPS signal lost, keep the app open')
    rerender(<GpsLostBanner active lastPointAt={Date.now()} />)
    expect(banner()).toBeNull()
  })

  it('shows when the first point never arrives', () => {
    render(<GpsLostBanner active />)
    tick(30_000)
    expect(banner()).not.toBeNull()
  })

  it('stays hidden when paused, and waits again after resume', () => {
    const old = Date.now()
    const { rerender } = render(
      <GpsLostBanner active={false} lastPointAt={old} />
    )
    tick(120_000)
    expect(banner()).toBeNull()
    rerender(<GpsLostBanner active lastPointAt={old} />)
    expect(banner()).toBeNull()
    tick(30_000)
    expect(banner()).not.toBeNull()
  })
})
