/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  getGrowthAcquisition,
  getGrowthActivity,
  getGrowthGame,
  getGrowthOverview,
  getGrowthRetention,
} from '../api/growthReport'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import {
  PRESETS,
  downloadCsv,
  formatCount,
  formatNpr,
  formatRate,
  formatRateCell,
  growthErrorMessage,
  heatStyle,
  presetRange,
  toCsv,
  validateRange,
} from '../utils/growthReport'
import './GrowthReportPage.css'

const TABS = [
  { id: 'activity', label: 'Activity' },
  { id: 'retention', label: 'Retention' },
  { id: 'acquisition', label: 'Acquisition' },
  { id: 'game', label: 'Game' },
]
const C = {
  a: '#e8590c',
  b: '#2b6cb0',
  c: '#2e7d32',
  d: '#8e44ad',
}

function Skeleton({ h = 220 }) {
  return (
    <div
      className="growth-skeleton"
      style={{ height: h }}
      aria-busy="true"
      aria-label="Loading"
    />
  )
}

function Empty() {
  return <p className="growth-empty">No data for this range.</p>
}

function Kpi({ label, value, sub }) {
  return (
    <div className="growth-kpi">
      <div className="growth-kpi-label">{label}</div>
      <div className="growth-kpi-value">{value}</div>
      {sub && <div className="growth-kpi-sub">{sub}</div>}
    </div>
  )
}

function Overview({ data, loading, error }) {
  if (error)
    return (
      <p className="growth-error" role="alert">
        {error}
      </p>
    )
  if (loading || !data) {
    return (
      <div className="growth-kpis">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} h={72} />
        ))}
      </div>
    )
  }
  return (
    <div className="growth-kpis">
      <Kpi label="Total players" value={formatCount(data.totalPlayers)} />
      <Kpi label="New today" value={formatCount(data.newPlayersToday)} />
      <Kpi label="New 7d" value={formatCount(data.newPlayersLast7Days)} />
      <Kpi label="New 30d" value={formatCount(data.newPlayersLast30Days)} />
      <Kpi label="DAU" value={formatCount(data.dau)} />
      <Kpi label="WAU" value={formatCount(data.wau)} />
      <Kpi label="MAU" value={formatCount(data.mau)} />
      <Kpi label="Stickiness (DAU/MAU)" value={formatRate(data.stickiness)} />
      <Kpi label="D1 retention" value={formatRate(data.d1Retention)} />
      <Kpi label="D7 retention" value={formatRate(data.d7Retention)} />
      <Kpi label="D30 retention" value={formatRate(data.d30Retention)} />
      <Kpi
        label="Revenue (30d)"
        value={formatNpr(data.revenueNprLast30Days)}
        sub={`${formatCount(data.paidPurchasesLast30Days)} purchases · ${formatCount(
          data.payersLast30Days
        )} payers`}
      />
    </div>
  )
}

function ChartCard({ title, children }) {
  return (
    <section className="growth-card">
      <h3>{title}</h3>
      <div className="growth-chart">
        <ResponsiveContainer width="100%" height="100%">
          {children}
        </ResponsiveContainer>
      </div>
    </section>
  )
}

const axisProps = { tick: { fontSize: 11 }, minTickGap: 24 }

function ActivityTab({ rows }) {
  const data = rows.map((r) => ({
    ...r,
    stickinessPct: Math.round((r.stickiness ?? 0) * 1000) / 10,
  }))
  return (
    <>
      <ChartCard title="Active players and new signups">
        <ComposedChart data={data}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="date" {...axisProps} />
          <YAxis allowDecimals={false} width={40} />
          <Tooltip />
          <Legend />
          <Bar
            dataKey="newPlayers"
            name="New players"
            fill={C.d}
            opacity={0.5}
          />
          <Line dataKey="dau" name="DAU" stroke={C.a} dot={false} />
          <Line dataKey="wau" name="WAU" stroke={C.b} dot={false} />
          <Line dataKey="mau" name="MAU" stroke={C.c} dot={false} />
        </ComposedChart>
      </ChartCard>
      <ChartCard title="Runs and distance">
        <ComposedChart data={data}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="date" {...axisProps} />
          <YAxis yAxisId="l" allowDecimals={false} width={40} />
          <YAxis yAxisId="r" orientation="right" width={40} />
          <Tooltip />
          <Legend />
          <Bar yAxisId="l" dataKey="runs" name="Runs" fill={C.b} />
          <Line
            yAxisId="r"
            dataKey="distanceKm"
            name="Distance (km)"
            stroke={C.a}
            dot={false}
          />
        </ComposedChart>
      </ChartCard>
      <ChartCard title="Stickiness (DAU / MAU, %)">
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="date" {...axisProps} />
          <YAxis unit="%" width={44} />
          <Tooltip formatter={(v) => `${v}%`} />
          <Line
            dataKey="stickinessPct"
            name="Stickiness"
            stroke={C.c}
            dot={false}
          />
        </LineChart>
      </ChartCard>
    </>
  )
}

function RetentionTab({ report }) {
  const cohorts = report.cohorts || []
  const cell = (n, rate) => (
    <td style={heatStyle(rate)}>
      {rate == null ? '-' : `${n} · ${formatRateCell(rate)}`}
    </td>
  )
  return (
    <>
      <div className="growth-kpis growth-kpis-small">
        <Kpi label="Overall D1" value={formatRate(report.d1Rate)} />
        <Kpi label="Overall D7" value={formatRate(report.d7Rate)} />
        <Kpi label="Overall D30" value={formatRate(report.d30Rate)} />
        <Kpi label="Signups" value={formatCount(report.totalSignups)} />
      </div>
      {cohorts.length === 0 ? (
        <Empty />
      ) : (
        <div className="growth-table-scroll">
          <table className="growth-table">
            <thead>
              <tr>
                <th>Cohort</th>
                <th>Signups</th>
                <th>Ran on signup day</th>
                <th>D1</th>
                <th>D7</th>
                <th>D30</th>
              </tr>
            </thead>
            <tbody>
              {cohorts.map((c) => (
                <tr key={c.cohortDate}>
                  <td>{c.cohortDate}</td>
                  <td>{c.signups}</td>
                  <td style={heatStyle(c.ranOnSignupDayRate)}>
                    {c.ranOnSignupDay} · {formatRateCell(c.ranOnSignupDayRate)}
                  </td>
                  {cell(c.d1Retained, c.d1Rate)}
                  {cell(c.d7Retained, c.d7Rate)}
                  {cell(c.d30Retained, c.d30Rate)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

function AcquisitionTab({ report }) {
  const days = report.days || []
  const sum = (k) => days.reduce((s, d) => s + (d[k] || 0), 0)
  return (
    <>
      <div className="growth-kpis growth-kpis-small">
        <Kpi
          label="Signups in range"
          value={formatCount(report.signupsInRange)}
        />
        <Kpi label="Local" value={formatCount(sum('local'))} />
        <Kpi label="Google" value={formatCount(sum('google'))} />
        <Kpi label="Apple" value={formatCount(sum('apple'))} />
        <Kpi
          label="Total players at end"
          value={formatCount(report.totalPlayersAtEnd)}
        />
      </div>
      <ChartCard title="Signups per day by method">
        <BarChart data={days}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="date" {...axisProps} />
          <YAxis allowDecimals={false} width={40} />
          <Tooltip />
          <Legend />
          <Bar dataKey="local" name="Local" stackId="s" fill={C.a} />
          <Bar dataKey="google" name="Google" stackId="s" fill={C.b} />
          <Bar dataKey="apple" name="Apple" stackId="s" fill={C.d} />
        </BarChart>
      </ChartCard>
    </>
  )
}

function GameTab({ rows }) {
  const data = rows.map((r) => ({ ...r, revenue: Number(r.revenueNpr) || 0 }))
  return (
    <>
      <ChartCard title="Clubs, wars and territory captures">
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="date" {...axisProps} />
          <YAxis allowDecimals={false} width={40} />
          <Tooltip />
          <Legend />
          <Bar dataKey="clubsCreated" name="Clubs created" fill={C.a} />
          <Bar dataKey="warsCompleted" name="Wars completed" fill={C.b} />
          <Bar dataKey="territoryCaptures" name="Captures" fill={C.c} />
        </BarChart>
      </ChartCard>
      <ChartCard title="Revenue (NPR) and payers">
        <ComposedChart data={data}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="date" {...axisProps} />
          <YAxis yAxisId="l" width={48} />
          <YAxis
            yAxisId="r"
            orientation="right"
            allowDecimals={false}
            width={32}
          />
          <Tooltip />
          <Legend />
          <Bar yAxisId="l" dataKey="revenue" name="Revenue (NPR)" fill={C.c} />
          <Line
            yAxisId="r"
            dataKey="payers"
            name="Payers"
            stroke={C.d}
            dot={false}
          />
        </ComposedChart>
      </ChartCard>
    </>
  )
}

// CSV for whatever the active tab shows.
function csvFor(tab, d) {
  const n = (k) => (r) => r[k]
  if (tab === 'activity')
    return toCsv(
      [
        ['date'],
        ['newPlayers'],
        ['dau'],
        ['wau'],
        ['mau'],
        ['stickiness'],
        ['runs'],
        ['distanceKm'],
        ['runsPerActivePlayer'],
      ].map(([k]) => ({ header: k, value: n(k) })),
      d.activity || []
    )
  if (tab === 'retention')
    return toCsv(
      [
        'cohortDate',
        'signups',
        'ranOnSignupDay',
        'ranOnSignupDayRate',
        'd1Retained',
        'd1Rate',
        'd7Retained',
        'd7Rate',
        'd30Retained',
        'd30Rate',
      ].map((k) => ({ header: k, value: n(k) })),
      d.retention?.cohorts || []
    )
  if (tab === 'acquisition')
    return toCsv(
      ['date', 'total', 'local', 'google', 'apple'].map((k) => ({
        header: k,
        value: n(k),
      })),
      d.acquisition?.days || []
    )
  return toCsv(
    [
      'date',
      'clubsCreated',
      'warsCompleted',
      'territoryCaptures',
      'paidPurchases',
      'payers',
      'revenueNpr',
    ].map((k) => ({ header: k, value: n(k) })),
    d.game || []
  )
}

function isEmpty(tab, d) {
  if (tab === 'activity') return !d.activity?.length
  if (tab === 'acquisition') return !d.acquisition?.days?.length
  if (tab === 'game') return !d.game?.length
  return false
}

// Staff-only (WebShell staffOnly -> RequireRole allow="staff"; the endpoints
// are role-checked server-side too).
export default function GrowthReportPage() {
  const [preset, setPreset] = useState('30d')
  const [range, setRange] = useState(() => presetRange('30d'))
  const [custom, setCustom] = useState(range)
  const [rangeError, setRangeError] = useState(null)
  const [tab, setTab] = useState('activity')

  const [overview, setOverview] = useState(null)
  const [overviewError, setOverviewError] = useState(null)
  const [overviewLoading, setOverviewLoading] = useState(true)

  const [data, setData] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    let live = true
    getGrowthOverview()
      .then((o) => live && setOverview(o))
      .catch((e) => live && setOverviewError(growthErrorMessage(e)))
      .finally(() => live && setOverviewLoading(false))
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    let live = true
    setLoading(true)
    setError(null)
    const { from, to } = range
    Promise.all([
      getGrowthActivity(from, to),
      getGrowthRetention(from, to),
      getGrowthAcquisition(from, to),
      getGrowthGame(from, to),
    ])
      .then(([activity, retention, acquisition, game]) => {
        if (live) setData({ activity, retention, acquisition, game })
      })
      .catch((e) => live && setError(growthErrorMessage(e)))
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }, [range])

  const choosePreset = useCallback((id) => {
    setPreset(id)
    setRangeError(null)
    if (id !== 'custom') {
      const r = presetRange(id)
      setRange(r)
      setCustom(r)
    }
  }, [])

  function applyCustom(e) {
    e.preventDefault()
    const msg = validateRange(custom.from, custom.to)
    setRangeError(msg)
    if (!msg) setRange({ ...custom })
  }

  const empty = useMemo(() => isEmpty(tab, data), [tab, data])

  function exportCsv() {
    downloadCsv(
      `growth-${tab}-${range.from}_${range.to}.csv`,
      csvFor(tab, data)
    )
  }

  return (
    <div className="growth-page">
      <Navbar />
      <main className="growth-wrap">
        <header className="growth-head">
          <h1>Growth Report</h1>
          <div className="growth-range" role="group" aria-label="Date range">
            {[...PRESETS, { id: 'custom', label: 'Custom' }].map((p) => (
              <button
                key={p.id}
                type="button"
                className={`growth-chip${preset === p.id ? ' active' : ''}`}
                aria-pressed={preset === p.id}
                onClick={() => choosePreset(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </header>
        {preset === 'custom' && (
          <form className="growth-custom" onSubmit={applyCustom}>
            <label>
              From
              <input
                type="date"
                value={custom.from}
                onChange={(e) => setCustom({ ...custom, from: e.target.value })}
              />
            </label>
            <label>
              To
              <input
                type="date"
                value={custom.to}
                onChange={(e) => setCustom({ ...custom, to: e.target.value })}
              />
            </label>
            <button type="submit" className="growth-chip active">
              Apply
            </button>
          </form>
        )}
        {rangeError && (
          <p className="growth-error" role="alert">
            {rangeError}
          </p>
        )}
        <p className="growth-note">
          Active = at least one run that day. Kathmandu days. Bots, admins and
          moderators excluded.
        </p>

        <Overview
          data={overview}
          loading={overviewLoading}
          error={overviewError}
        />

        <div className="growth-tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`growth-chip${tab === t.id ? ' active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
          <button
            type="button"
            className="growth-chip growth-export"
            onClick={exportCsv}
            disabled={loading || !!error || empty}
          >
            Export CSV
          </button>
        </div>

        <div className="growth-panel" role="tabpanel">
          {error ? (
            <p className="growth-error" role="alert">
              {error}
            </p>
          ) : loading ? (
            <Skeleton h={320} />
          ) : empty ? (
            <Empty />
          ) : tab === 'activity' ? (
            <ActivityTab rows={data.activity} />
          ) : tab === 'retention' ? (
            <RetentionTab report={data.retention || {}} />
          ) : tab === 'acquisition' ? (
            <AcquisitionTab report={data.acquisition} />
          ) : (
            <GameTab rows={data.game} />
          )}
        </div>
      </main>
      <Footer />
    </div>
  )
}
