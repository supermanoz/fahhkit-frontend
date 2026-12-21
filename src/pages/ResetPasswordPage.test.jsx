// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const api = vi.hoisted(() => ({ postJson: vi.fn() }))
vi.mock('../api/client', async (orig) => ({
  ...(await orig()),
  postJson: (...a) => api.postJson(...a),
}))
vi.mock('../components/Navbar', () => ({ default: () => null }))
vi.mock('../components/Footer', () => ({ default: () => null }))

import { ApiError } from '../api/client'
import ResetPasswordPage from './ResetPasswordPage'

function mount(search) {
  window.history.replaceState(null, '', `/reset-password${search}`)
  return render(
    <MemoryRouter initialEntries={[`/reset-password${search}`]}>
      <Routes>
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/forgot-password" element={<div>forgot page</div>} />
        <Route path="/login" element={<div>login page</div>} />
      </Routes>
    </MemoryRouter>
  )
}

async function fill(a, b = a) {
  await userEvent.type(screen.getByLabelText('New Password'), a)
  await userEvent.type(screen.getByLabelText('Confirm New Password'), b)
  await userEvent.click(screen.getByRole('button', { name: 'Update Password' }))
}

beforeEach(() => api.postJson.mockReset())

// Only the reset call fails; any stray postJson (e.g. client error reporting
// triggered by the failure) must not throw out of the test.
function failReset(error) {
  api.postJson.mockImplementation((url) => {
    if (url === '/v1/user/reset-password') return Promise.reject(error)
    return Promise.resolve({})
  })
}
afterEach(cleanup)

describe('ResetPasswordPage', () => {
  it('shows invalid-link state without a token', async () => {
    mount('')
    expect(screen.getByText('This reset link is invalid')).toBeTruthy()
    await userEvent.click(
      screen.getByRole('button', { name: 'Request a new link' })
    )
    expect(screen.getByText('forgot page')).toBeTruthy()
  })

  it('strips the token from the address bar', () => {
    mount('?token=secret123&x=1')
    expect(window.location.search).toBe('?x=1')
    expect(window.location.href).not.toContain('secret123')
  })

  it('rejects bad passwords without calling the API', async () => {
    mount('?token=abc')
    await fill('short')
    expect(screen.getByRole('alert').textContent).toMatch(/8-72/)
    cleanup()
    mount('?token=abc')
    await fill('longenough1', 'different11')
    expect(screen.getByRole('alert').textContent).toMatch(/do not match/)
    expect(api.postJson).not.toHaveBeenCalled()
  })

  it('submits and shows success, then goes to login', async () => {
    api.postJson.mockResolvedValue({})
    mount('?token=abc')
    await fill('goodpassword1')
    await waitFor(() => screen.getByText('Password updated'))
    expect(api.postJson).toHaveBeenCalledWith('/v1/user/reset-password', {
      token: 'abc',
      newPassword: 'goodpassword1',
    })
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))
    expect(screen.getByText('login page')).toBeTruthy()
  })

  it('shows expired state on PASSWORD_RESET_TOKEN_INVALID', async () => {
    failReset(new ApiError('x', 400, 'PASSWORD_RESET_TOKEN_INVALID'))
    mount('?token=abc')
    await fill('goodpassword1')
    await waitFor(() =>
      screen.getByText('This link has expired or was already used')
    )
    expect(
      screen.getByRole('button', { name: 'Request a new link' })
    ).toBeTruthy()
  })

  it('shows other errors plainly', async () => {
    failReset(new ApiError('Server exploded', 500))
    mount('?token=abc')
    await fill('goodpassword1')
    await waitFor(() => screen.getByText('Server exploded'))
  })
})
