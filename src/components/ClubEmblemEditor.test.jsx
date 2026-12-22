// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'

const api = vi.hoisted(() => ({ uploadClubEmblem: vi.fn() }))
vi.mock('../api/club', () => api)

import ClubEmblemEditor from './ClubEmblemEditor'
import { clubEmblemFor, resetClubEmblems } from '../state/clubEmblems'

const CLUB = { id: 7, name: 'Pacers', emblemUrl: null }
const png = (size = 1000, type = 'image/png') => {
  const f = new File(['x'], 'e.png', { type })
  Object.defineProperty(f, 'size', { value: size })
  return f
}

beforeEach(() => {
  vi.clearAllMocks()
  resetClubEmblems()
  URL.createObjectURL = vi.fn(() => 'blob:preview')
  URL.revokeObjectURL = vi.fn()
})
afterEach(cleanup)

const open = () => fireEvent.click(screen.getByLabelText('Change club emblem'))
const pick = (f) =>
  fireEvent.change(screen.getByTestId('emblem-input'), {
    target: { files: [f] },
  })

describe('ClubEmblemEditor: role gating', () => {
  it('members see no button', () => {
    const { container } = render(
      <ClubEmblemEditor club={CLUB} canEdit={false} />
    )
    expect(container.firstChild).toBeNull()
    expect(screen.queryByText('Emblem')).toBeNull()
  })
  it('leader / co-leader see the Emblem button', () => {
    render(<ClubEmblemEditor club={CLUB} canEdit />)
    expect(screen.getByText('Emblem')).toBeTruthy()
  })
})

describe('ClubEmblemEditor: picking', () => {
  it('shows a preview for a valid file and enables Upload', () => {
    render(<ClubEmblemEditor club={CLUB} canEdit />)
    open()
    expect(screen.getByTestId('emblem-upload').disabled).toBe(true)
    pick(png())
    expect(screen.getByTestId('emblem-preview').getAttribute('src')).toBe(
      'blob:preview'
    )
    expect(screen.getByTestId('emblem-upload').disabled).toBe(false)
  })
  it('rejects a wrong type and an oversize file plainly, without calling the API', () => {
    render(<ClubEmblemEditor club={CLUB} canEdit />)
    open()
    pick(png(1000, 'image/gif'))
    expect(screen.getByTestId('emblem-error').textContent).toBe(
      'Use a PNG, WebP or JPG under 3 MB'
    )
    pick(png(3 * 1024 * 1024 + 1))
    expect(screen.getByTestId('emblem-error').textContent).toMatch(/3 MB/)
    expect(screen.getByTestId('emblem-upload').disabled).toBe(true)
    expect(api.uploadClubEmblem).not.toHaveBeenCalled()
  })
})

describe('ClubEmblemEditor: chosen state', () => {
  it('shows the file name and size, hides the native input', () => {
    render(<ClubEmblemEditor club={CLUB} canEdit />)
    open()
    expect(screen.getByTestId('emblem-input').style.display).toBe('none')
    pick(png(412 * 1024))
    expect(screen.getByText('e.png')).toBeTruthy()
    expect(screen.getByText('412 KB')).toBeTruthy()
    expect(screen.getByText('Change')).toBeTruthy()
  })
})

describe('ClubEmblemEditor: upload', () => {
  it('success: sends the file, hands the club back, remembers the emblem, closes', async () => {
    const updated = { ...CLUB, emblemUrl: 'https://cdn.x/new.png' }
    api.uploadClubEmblem.mockResolvedValue(updated)
    const onUploaded = vi.fn()
    render(<ClubEmblemEditor club={CLUB} canEdit onUploaded={onUploaded} />)
    open()
    const f = png()
    pick(f)
    fireEvent.click(screen.getByTestId('emblem-upload'))
    await waitFor(() => expect(onUploaded).toHaveBeenCalledWith(updated))
    expect(api.uploadClubEmblem).toHaveBeenCalledWith(7, f)
    expect(clubEmblemFor({ clubId: 7 })).toBe('https://cdn.x/new.png')
    await waitFor(() =>
      expect(screen.queryByTestId('club-emblem-editor')).toBeNull()
    )
  })

  it('NOT_AUTHORIZED_TO_EDIT_EMBLEM shows a plain message and keeps the dialog', async () => {
    api.uploadClubEmblem.mockRejectedValue(
      Object.assign(new Error('forbidden'), {
        errorCode: 'NOT_AUTHORIZED_TO_EDIT_EMBLEM',
      })
    )
    const onUploaded = vi.fn()
    render(<ClubEmblemEditor club={CLUB} canEdit onUploaded={onUploaded} />)
    open()
    pick(png())
    fireEvent.click(screen.getByTestId('emblem-upload'))
    await waitFor(() =>
      expect(screen.getByTestId('emblem-error').textContent).toMatch(
        /captain or a vice-captain/
      )
    )
    expect(onUploaded).not.toHaveBeenCalled()
    expect(screen.getByTestId('club-emblem-editor')).toBeTruthy()
  })

  it('any other error shows its message', async () => {
    api.uploadClubEmblem.mockRejectedValue(
      new Error('Could not reach the server.')
    )
    render(<ClubEmblemEditor club={CLUB} canEdit />)
    open()
    pick(png())
    fireEvent.click(screen.getByTestId('emblem-upload'))
    await waitFor(() =>
      expect(screen.getByTestId('emblem-error').textContent).toBe(
        'Could not reach the server.'
      )
    )
  })

  it('Cancel closes without uploading', async () => {
    render(<ClubEmblemEditor club={CLUB} canEdit />)
    open()
    pick(png())
    fireEvent.click(screen.getByText('Cancel'))
    await waitFor(() =>
      expect(screen.queryByTestId('club-emblem-editor')).toBeNull()
    )
    expect(api.uploadClubEmblem).not.toHaveBeenCalled()
  })
})
