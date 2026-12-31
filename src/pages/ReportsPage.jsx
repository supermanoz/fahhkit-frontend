/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, resolveFileUrl } from '../api/client'
import {
  findContentReports,
  resolveContentReport,
  restoreReportedClub,
} from '../api/moderation'
import { REPORT_REASONS } from '../api/ugc'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import './ModeratorsPage.css'
import './FraudFlagsPage.css'
import './ReportsPage.css'

const PAGE_SIZE = 20
const NOTE_MAX = 500
const STATUS_TABS = [
  { id: 'OPEN', label: 'Open' },
  { id: 'ACTIONED', label: 'Actioned' },
  { id: 'DISMISSED', label: 'Dismissed' },
  { id: 'ALL', label: 'All' },
]
const TARGET_LABELS = {
  USER: 'Player',
  CHAT_MESSAGE: 'Chat message',
  PROFILE_PHOTO: 'Profile photo',
  NICKNAME: 'Nickname',
  CLUB: 'Club',
  CLUB_EMBLEM: 'Club emblem',
}
const ACTIONS = [
  { id: 'DISMISS', label: 'Dismiss' },
  { id: 'REMOVE_CONTENT', label: 'Remove content' },
  { id: 'WARN', label: 'Warn' },
  {
    id: 'SUSPEND',
    label: 'Suspend',
    confirm:
      'Suspend this account? It stays locked until an admin enables it again.',
  },
  {
    id: 'BAN',
    label: 'Ban',
    confirm:
      'Ban this account? It is locked, the reported content is removed and all of its club chat messages are deleted.',
  },
]

const isClubReport = (r) =>
  r.targetType === 'CLUB' || r.targetType === 'CLUB_EMBLEM'
const hasImage = (r) =>
  r.targetType === 'PROFILE_PHOTO' || r.targetType === 'CLUB_EMBLEM'

// Staff see the server's error code (CANNOT_ACTION_STAFF, ...) with its text.
function errorText(err, fallback) {
  if (!(err instanceof ApiError)) return fallback
  return err.errorCode ? `${err.errorCode}: ${err.message}` : err.message
}

function reasonLabel(reason) {
  return REPORT_REASONS.find((r) => r.id === reason)?.label || reason
}

function formatAge(hours) {
  if (hours == null) return '—'
  if (hours < 1) return 'under 1 h'
  return hours < 48 ? `${hours} h` : `${Math.floor(hours / 24)} d`
}

function Snapshot({ report }) {
  const [broken, setBroken] = useState(false)
  const value = report.contentSnapshot
  if (!value) return null
  if (!hasImage(report))
    return <blockquote className="reports-snapshot">{value}</blockquote>
  if (broken)
    return <p className="reports-meta">The image is no longer available.</p>
  const url = resolveFileUrl(value)
  return (
    <a href={url} target="_blank" rel="noreferrer">
      <img
        className="reports-image"
        src={url}
        alt={`Reported ${TARGET_LABELS[report.targetType].toLowerCase()}`}
        onError={() => setBroken(true)}
      />
    </a>
  )
}

function ReportCard({ report, busy, error, onResolve, onRestore }) {
  const [note, setNote] = useState('')
  const [confirming, setConfirming] = useState(null)
  const open = report.status === 'OPEN'
  const club = isClubReport(report)
  const player = report.targetUserNickname || report.targetUserId || '—'
  const actions = ACTIONS.filter(
    (a) => !(a.id === 'REMOVE_CONTENT' && report.targetType === 'USER')
  )

  return (
    <li className="fraud-flag-card reports-card">
      <div className="reports-tags">
        <span className="fraud-status-pill">
          {TARGET_LABELS[report.targetType] || report.targetType}
        </span>
        {!open && (
          <span
            className={`fraud-status-pill status-${report.status?.toLowerCase()}`}
          >
            {report.status}
          </span>
        )}
        {report.overdue && <span className="reports-overdue">Overdue</span>}
        <span className="reports-meta">
          {open ? 'Waiting' : 'Took'} {formatAge(report.ageHours)}
        </span>
      </div>

      <div>
        <p className="reports-target">
          {club
            ? `Club ${report.targetId} (captain: ${player})`
            : `Reported: ${player}`}
        </p>
        <p className="reports-meta">
          Reported by {report.reporterNickname || report.reporterId || '—'}
        </p>
      </div>

      <p className="reports-text">
        <strong>{reasonLabel(report.reason)}</strong>
        {report.details ? ` — ${report.details}` : ''}
      </p>
      <Snapshot report={report} />

      {!open && report.resolution && (
        <p className="reports-meta">
          Resolution: {report.resolution}
          {report.resolutionNote ? ` — ${report.resolutionNote}` : ''}
        </p>
      )}

      {open && (
        <label className="reports-note">
          <span className="reports-meta">
            Note (Warn sends it to the player)
          </span>
          <textarea
            rows={2}
            maxLength={NOTE_MAX}
            value={note}
            disabled={busy}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
      )}

      {confirming ? (
        <div
          className="reports-confirm"
          role="alertdialog"
          aria-label={`Confirm ${confirming.label.toLowerCase()}`}
        >
          <p className="reports-text">{confirming.confirm}</p>
          <div className="reports-actions">
            <button
              type="button"
              className="reports-btn"
              disabled={busy}
              onClick={() => setConfirming(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="reports-btn is-danger-fill"
              disabled={busy}
              onClick={async () => {
                await onResolve(report, confirming.id, note)
                setConfirming(null)
              }}
            >
              {busy ? 'Working…' : `Confirm ${confirming.label.toLowerCase()}`}
            </button>
          </div>
        </div>
      ) : (
        (open || club) && (
          <div className="reports-actions">
            {open &&
              actions.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={`reports-btn ${a.confirm ? 'is-danger' : ''}`}
                  disabled={busy}
                  onClick={() =>
                    a.confirm ? setConfirming(a) : onResolve(report, a.id, note)
                  }
                >
                  {a.label}
                </button>
              ))}
            {club && (
              <button
                type="button"
                className="reports-btn"
                disabled={busy}
                onClick={() => onRestore(report, note)}
              >
                Restore club
              </button>
            )}
          </div>
        )
      )}

      {error && (
        <div className="banner error" role="alert">
          {error}
        </div>
      )}
    </li>
  )
}

// Moderator/admin review queue for player reports. The route guard
// (RequireRole allow="staff" in WebShell) and the server both check the role.
export default function ReportsPage() {
  const [status, setStatus] = useState('OPEN')
  const [page, setPage] = useState(0)
  const [reports, setReports] = useState([])
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [notice, setNotice] = useState(null)
  // Only the newest request may fill the list (tabs switched mid-load).
  const latest = useRef(0)
  // The tab and page on screen, for the reload after an action.
  const view = useRef({ status, page })
  view.current = { status, page }

  const load = useCallback(async (nextStatus, nextPage) => {
    const id = ++latest.current
    setError(null)
    try {
      const data = await findContentReports(nextStatus, nextPage, PAGE_SIZE)
      if (id !== latest.current) return
      const rows = data?.content || []
      // The action emptied the last page: step back one.
      if (rows.length === 0 && nextPage > 0) {
        setPage(nextPage - 1)
        return
      }
      setReports(rows)
      setTotalPages(data?.totalPages || 1)
    } catch (err) {
      if (id !== latest.current) return
      setReports([])
      setError(errorText(err, 'Could not load reports.'))
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    setLoading(true)
    setActionError(null)
    load(status, page)
  }, [status, page, load])

  function selectTab(id) {
    setStatus(id)
    setPage(0)
    setNotice(null)
  }

  // The list reloads after a failure too: REPORT_ALREADY_RESOLVED and the like
  // mean what is on screen is stale.
  async function act(report, run, done) {
    setBusyId(report.id)
    setActionError(null)
    setNotice(null)
    try {
      await run()
      setNotice(done)
    } catch (err) {
      const text = errorText(err, 'Could not update that report.')
      setActionError({ id: report.id, text })
    }
    await load(view.current.status, view.current.page)
    setBusyId(null)
  }

  const resolve = (report, action, note) =>
    act(
      report,
      () => resolveContentReport(report.id, action, note),
      'Report resolved.'
    )
  const restore = (report, note) =>
    act(
      report,
      () => restoreReportedClub(report.targetId, note),
      'Club restored.'
    )

  // An error whose report has left the list is shown above it instead.
  const orphanError =
    actionError && !reports.some((r) => r.id === actionError.id)

  return (
    <div className="fraud-page">
      <Navbar />
      <div className="fraud-wrap">
        <header className="moderators-header" data-aos="fade-down">
          <div>
            <h1>Reports</h1>
            <p>Review player reports, oldest first. Aim to act within 24 h.</p>
          </div>
        </header>

        <div className="fraud-status-tabs">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`fraud-status-tab ${status === tab.id ? 'active' : ''}`}
              aria-pressed={status === tab.id}
              onClick={() => selectTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {notice && <div className="banner success">{notice}</div>}
        {error && <div className="banner error">{error}</div>}
        {orphanError && (
          <div className="banner error" role="alert">
            {actionError.text}
          </div>
        )}
        {loading ? (
          <p className="moderators-muted">Loading reports…</p>
        ) : reports.length === 0 ? (
          !error && (
            <p className="moderators-muted">
              No {status === 'ALL' ? '' : `${status.toLowerCase()} `}reports
              right now.
            </p>
          )
        ) : (
          <ul className="fraud-flag-list">
            {reports.map((report) => (
              <ReportCard
                key={report.id}
                report={report}
                busy={busyId !== null}
                error={actionError?.id === report.id ? actionError.text : null}
                onResolve={resolve}
                onRestore={restore}
              />
            ))}
          </ul>
        )}

        {totalPages > 1 && (
          <div className="fraud-pager">
            <button
              type="button"
              className="btn btn-outline"
              disabled={page <= 0}
              onClick={() => setPage(page - 1)}
            >
              ← Prev
            </button>
            <span className="fraud-pager-label">
              Page {page + 1} of {totalPages}
            </span>
            <button
              type="button"
              className="btn btn-outline"
              disabled={page >= totalPages - 1}
              onClick={() => setPage(page + 1)}
            >
              Next →
            </button>
          </div>
        )}
      </div>
      <Footer />
    </div>
  )
}
