// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

const canvas = vi.hoisted(() => ({
  drawShareCard: vi.fn(async () => {}),
  exportShareCardBlob: vi.fn(async () => new Blob(['x'])),
}))
vi.mock('../utils/shareCanvas', () => ({
  SHARE_VARIANTS: {
    HERO_POSTER: 'hero',
    TRANSPARENT: 't',
    OVERLAY: 'o',
    GRADIENT: 'g',
    MAP: 'm',
  },
  cardSize: () => ({ w: 100, h: 100 }),
  downloadBlob: vi.fn(),
  ...canvas,
}))
vi.mock('../utils/saveImage', () => ({
  openAppSettings: vi.fn(),
  outcomeFromSave: vi.fn(),
  saveImageToPhotos: vi.fn(),
  shareImageFile: vi.fn(),
}))
vi.mock('../utils/heroPoster', () => ({ resolveHeroKey: () => null }))
globalThis.ResizeObserver ??= class {
  observe() {}
  disconnect() {}
}
HTMLCanvasElement.prototype.getContext = () => ({
  setTransform() {},
  scale() {},
})

import ShareRunCarousel from './ShareRunCarousel'

afterEach(() => {
  cleanup()
  localStorage.clear()
  canvas.exportShareCardBlob.mockClear()
})
const run = (extra) => ({
  id: 'r1',
  points: [],
  distance: 1,
  duration: 1,
  avgPace: 1,
  ...extra,
})

describe('ShareRunCarousel export guard', () => {
  it("another player's run: preview only - no Download / Share buttons, nothing generated", () => {
    localStorage.setItem('fahhkit_user', JSON.stringify({ id: 'me' }))
    render(<ShareRunCarousel run={run({ userId: 'someone-else' })} />)
    expect(screen.queryByTestId('download-hero')).toBeNull()
    expect(screen.queryByText(/^Download/)).toBeNull()
    expect(screen.queryByText('Share')).toBeNull()
    expect(canvas.exportShareCardBlob).not.toHaveBeenCalled()
    expect(document.querySelector('canvas').getAttribute('draggable')).toBe(
      'false'
    )
  })
  it('own run: Download is offered', () => {
    localStorage.setItem('fahhkit_user', JSON.stringify({ id: 'me' }))
    render(<ShareRunCarousel run={run({ userId: 'me' })} />)
    expect(screen.getByTestId('download-hero')).toBeTruthy()
  })
})
