// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const getJson = vi.fn()
const postJson = vi.fn()
vi.mock('../api/client', async (orig) => ({
  ...(await orig()),
  getJson: (...a) => getJson(...a),
  postJson: (...a) => postJson(...a),
}))
vi.mock('../components/Navbar', () => ({ default: () => null }))
vi.mock('../components/Footer', () => ({ default: () => null }))

import { ApiError, resolveFileUrl, setToken } from '../api/client'
import RequireRole from '../components/RequireRole'
import ReportsPage from './ReportsPage'

const report = (over = {}) => ({
  id: 'r1',
  status: 'OPEN',
  targetType: 'CHAT_MESSAGE',
  targetId: 'm9',
  targetUserId: 'u2',
  targetUserNickname: 'Rude',
  reporterId: 'u3',
  reporterNickname: 'Kind',
  reason: 'HARASSMENT',
  details: 'keeps doing it',
  contentSnapshot: 'bad words',
  ageHours: 30,
  overdue: true,
  ...over,
})

let rows
let me

function serve() {
  getJson.mockImplementation(async (path) =>
    path.includes('/user/find/logged-in')
      ? me
      : { content: rows, totalPages: 1 }
  )
}

function renderPage() {
  serve()
  return render(
    <MemoryRouter initialEntries={['/admin/reports']}>
      <Routes>
        <Route path="/" element={<h1>Home</h1>} />
        <Route
          path="/admin/reports"
          element={
            <RequireRole allow="staff">
              <ReportsPage />
            </RequireRole>
          }
        />
      </Routes>
    </MemoryRouter>
  )
}

const listCalls = () =>
  getJson.mock.calls
    .map(([p]) => p)
    .filter((p) => p.startsWith('/v1/moderator/report'))
const button = (name) => screen.getByRole('button', { name })

beforeEach(() => {
  cleanup()
  vi.clearAllMocks()
  localStorage.clear()
  setToken('t0ken')
  rows = [report()]
  me = { id: 'm1', userType: 'MODERATOR' }
  postJson.mockResolvedValue({})
})

describe('/admin/reports', () => {
  it('sends a regular player home without asking for reports', async () => {
    me = { id: 'u1', userType: 'ATHLETE' }
    renderPage()
    expect(await screen.findByText('Home')).toBeInTheDocument()
    expect(listCalls()).toHaveLength(0)
  })

  it('shows an open report to a moderator', async () => {
    renderPage()
    expect(await screen.findByText('Reported: Rude')).toBeInTheDocument()
    expect(screen.getByText('Chat message')).toBeInTheDocument()
    expect(screen.getByText('Reported by Kind')).toBeInTheDocument()
    expect(screen.getByText('Harassment or bullying')).toBeInTheDocument()
    expect(screen.getByText('bad words')).toBeInTheDocument()
    expect(screen.getByText('Overdue')).toBeInTheDocument()
    for (const name of ['Dismiss', 'Remove content', 'Warn', 'Suspend', 'Ban'])
      expect(button(name)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Restore club' })).toBeNull()
    expect(listCalls()[0]).toContain('status=OPEN&page=0')
  })

  it('switches tabs and hides the actions on a closed report', async () => {
    renderPage()
    await screen.findByText('Reported: Rude')
    rows = [report({ status: 'DISMISSED', resolution: 'DISMISS' })]
    await userEvent.click(button('Dismissed'))
    expect(await screen.findByText('Resolution: DISMISS')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Warn' })).toBeNull()
    expect(listCalls().at(-1)).toContain('status=DISMISSED')
  })

  it('sends the note and reloads after an action', async () => {
    renderPage()
    await screen.findByText('Reported: Rude')
    await userEvent.type(screen.getByRole('textbox'), 'stop it')
    rows = []
    await userEvent.click(button('Warn'))
    expect(postJson).toHaveBeenCalledWith('/v1/moderator/report/r1/resolve', {
      action: 'WARN',
      note: 'stop it',
    })
    expect(await screen.findByText('No open reports right now.')).toBeVisible()
    expect(listCalls()).toHaveLength(2)
  })

  it.each([
    ['Ban', 'BAN'],
    ['Suspend', 'SUSPEND'],
  ])('%s waits for a confirm', async (label, action) => {
    renderPage()
    await screen.findByText('Reported: Rude')
    await userEvent.click(button(label))
    await userEvent.click(button('Cancel'))
    expect(postJson).not.toHaveBeenCalled()
    await userEvent.click(button(label))
    await userEvent.click(button(`Confirm ${label.toLowerCase()}`))
    await waitFor(() => expect(postJson).toHaveBeenCalledTimes(1))
    expect(postJson.mock.calls[0][1].action).toBe(action)
  })

  it('has no Remove content for a player report', async () => {
    rows = [report({ targetType: 'USER' })]
    renderPage()
    await screen.findByText('Reported: Rude')
    expect(screen.queryByRole('button', { name: 'Remove content' })).toBeNull()
  })

  it('shows the error code and reloads when an action fails', async () => {
    postJson.mockRejectedValue(
      new ApiError(
        "Staff accounts can't be actioned from a report.",
        400,
        'CANNOT_ACTION_STAFF'
      )
    )
    renderPage()
    await screen.findByText('Reported: Rude')
    await userEvent.click(button('Warn'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'CANNOT_ACTION_STAFF'
    )
    expect(listCalls()).toHaveLength(2)
  })

  it('keeps the error visible when the report has left the list', async () => {
    postJson.mockRejectedValue(
      new ApiError('Already reviewed.', 400, 'REPORT_ALREADY_RESOLVED')
    )
    renderPage()
    await screen.findByText('Reported: Rude')
    rows = []
    await userEvent.click(button('Dismiss'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'REPORT_ALREADY_RESOLVED'
    )
  })

  it('shows a reported emblem and restores its club', async () => {
    rows = [
      report({
        targetType: 'CLUB_EMBLEM',
        targetId: 'c7',
        contentSnapshot: 'upload/emblem.png',
      }),
    ]
    renderPage()
    const img = await screen.findByAltText('Reported club emblem')
    expect(img).toHaveAttribute('src', resolveFileUrl('upload/emblem.png'))
    await userEvent.click(button('Restore club'))
    expect(postJson).toHaveBeenCalledWith(
      '/v1/moderator/report/club/c7/restore',
      { note: undefined }
    )
    await waitFor(() => expect(listCalls()).toHaveLength(2))
  })
})
