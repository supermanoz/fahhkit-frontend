// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const getJson = vi.fn()
vi.mock('../api/client', async (orig) => ({
  ...(await orig()),
  getJson: (...a) => getJson(...a),
}))
vi.mock('../components/Navbar', () => ({ default: () => null }))
vi.mock('../components/Footer', () => ({ default: () => null }))
vi.mock('recharts', () => {
  const Null = () => null
  return {
    Bar: Null,
    BarChart: Null,
    CartesianGrid: Null,
    ComposedChart: Null,
    Legend: Null,
    Line: Null,
    LineChart: Null,
    ResponsiveContainer: Null,
    Tooltip: Null,
    XAxis: Null,
    YAxis: Null,
  }
})

import { setToken } from '../api/client'
import RequireRole from '../components/RequireRole'
import GrowthReportPage from './GrowthReportPage'

function renderRoute(user) {
  getJson.mockImplementation(async (path) => {
    if (path.includes('/user/find/logged-in')) return user
    if (path.includes('/overview'))
      return { totalPlayers: 5, d1Retention: null }
    if (path.includes('/retention')) return { cohorts: [], totalSignups: 0 }
    if (path.includes('/acquisition')) return { days: [] }
    return []
  })
  return render(
    <MemoryRouter initialEntries={['/admin/growth']}>
      <Routes>
        <Route path="/" element={<h1>Home</h1>} />
        <Route
          path="/admin/growth"
          element={
            <RequireRole allow="staff">
              <GrowthReportPage />
            </RequireRole>
          }
        />
      </Routes>
    </MemoryRouter>
  )
}

const growthCalls = () =>
  getJson.mock.calls.filter(([p]) => p.includes('/report/growth'))

beforeEach(() => {
  cleanup()
  vi.clearAllMocks()
  localStorage.clear()
  setToken('t0ken')
})

describe('/admin/growth role guard', () => {
  it('a regular player is sent home and no report API is called', async () => {
    renderRoute({ id: 'u1', userType: 'ATHLETE' })
    expect(await screen.findByText('Home')).toBeInTheDocument()
    expect(screen.queryByText('Growth Report')).toBeNull()
    expect(growthCalls()).toHaveLength(0)
  })

  it('a moderator sees the page and it fetches all five endpoints', async () => {
    renderRoute({ id: 'm1', userType: 'MODERATOR' })
    expect(await screen.findByText('Growth Report')).toBeInTheDocument()
    expect((await screen.findAllByText('n/a yet')).length).toBeGreaterThan(0)
    expect(growthCalls()).toHaveLength(5)
  })
})
