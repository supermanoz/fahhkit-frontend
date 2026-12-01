// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { ToastProvider, useToast } from './Toast'

let api
function Grab() {
  api = useToast()
  return null
}
beforeEach(() => {
  vi.useFakeTimers()
  render(
    <ToastProvider>
      <Grab />
    </ToastProvider>
  )
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('toast', () => {
  it('shows one toast at a time (a new one replaces the old)', () => {
    act(() => {
      api.push('First')
      api.push('Second')
    })
    expect(screen.queryByText('First')).toBeNull()
    expect(screen.getByText('Second')).toBeTruthy()
  })
  it('auto-dismisses after ~2.5s', () => {
    act(() => {
      api.push('Saved to Photos', { type: 'success' })
    })
    expect(screen.getByText('Saved to Photos')).toBeTruthy()
    act(() => vi.advanceTimersByTime(2600))
    expect(screen.queryByText('Saved to Photos')).toBeNull()
  })
})
