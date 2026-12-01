import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import RoutePopup from './RoutePopup'
import { DeleteRouteConfirm } from './RouteConfirms'

afterEach(cleanup)

const route = {
  id: 1,
  name: 'Park loop',
  visibility: 'PRIVATE',
  distanceMeters: 5200,
  ownerName: 'Sam',
}
const base = { route, canRun: true, onClose() {}, onRun() {} }

describe('RoutePopup', () => {
  it('own route: run, share, delete, pills', () => {
    const onToggleShare = vi.fn()
    const onDelete = vi.fn()
    render(
      <RoutePopup
        {...base}
        isMine
        onToggleShare={onToggleShare}
        onDelete={onDelete}
      />
    )
    expect(screen.getByText('5.20 km')).toBeTruthy()
    expect(screen.getByText('Private')).toBeTruthy()
    fireEvent.click(screen.getByTestId('rp-share'))
    fireEvent.click(screen.getByTestId('rp-delete'))
    expect(onToggleShare).toHaveBeenCalled()
    expect(onDelete).toHaveBeenCalled()
  })

  it('shared route shows club name and Unshare', () => {
    render(
      <RoutePopup
        {...base}
        isMine
        route={{ ...route, visibility: 'CLUB', clubName: 'Fast Club' }}
      />
    )
    expect(screen.getByText('Fast Club')).toBeTruthy()
    expect(screen.getByText('Unshare')).toBeTruthy()
  })

  it("club member's route: owner + run only", () => {
    render(<RoutePopup {...base} isMine={false} />)
    expect(screen.getByText('by Sam')).toBeTruthy()
    expect(screen.getByTestId('rp-run')).toBeTruthy()
    expect(screen.queryByTestId('rp-share')).toBeNull()
    expect(screen.queryByTestId('rp-delete')).toBeNull()
  })
})

describe('DeleteRouteConfirm', () => {
  it('asks, then offers Retry after an error', () => {
    const { rerender } = render(
      <DeleteRouteConfirm
        name="Park loop"
        onCancel={() => {}}
        onConfirm={() => {}}
      />
    )
    expect(screen.getByText('Delete Park loop?')).toBeTruthy()
    expect(screen.getByText('Delete')).toBeTruthy()
    rerender(
      <DeleteRouteConfirm
        name="Park loop"
        error="Could not delete that route. Please try again."
        onCancel={() => {}}
        onConfirm={() => {}}
      />
    )
    expect(screen.getByText('Retry')).toBeTruthy()
  })
})
