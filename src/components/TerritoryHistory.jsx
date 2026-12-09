/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTerritoryHistory } from '../hooks/useTerritoryHistory'
import {
  formatDistanceKm,
  hasOutline,
  modeLabel,
  outlinePath,
  rowTitleLabel,
  rowsForTapped,
} from '../utils/territoryHistory'
import RunModeIcon from './RunModeIcon'
import AreaText from './AreaText'
import { formatArea } from '../utils/formatArea'
import { playerName } from '../utils/playerName'
import { NON_EXPORTABLE_PROPS } from '../utils/runExportGuard'
import { IconChevronLeft, IconChevronRight } from './GameIcons'
import GameButton from './ui/GameButton'
import './TerritoryHistory.css'

// Territory outline drawn in-app as SVG (never an image URL). Deliberately
// non-exportable: not draggable/selectable, no context menu, no image request.
function Outline({ points }) {
  const d = outlinePath(points)
  return (
    <svg
      className="th-outline"
      viewBox="0 0 56 56"
      aria-hidden="true"
      focusable="false"
      data-testid="th-outline"
      {...NON_EXPORTABLE_PROPS}
    >
      {d ? <path d={d} /> : <circle cx="28" cy="28" r="3" />}
    </svg>
  )
}

function Row({ row, isOwn, onOpenRun, onShowOnMap, mapBlocked }) {
  const dist = formatDistanceKm(row.distanceMeters)
  const mode = modeLabel(row.mode)
  // The ONLY export entry point, and only for the player's own run.
  const canOpenImage = isOwn && row.runId && onOpenRun
  // "Show on map" needs a real outline; without one the affordance is hidden.
  const canShow = onShowOnMap && hasOutline(row)
  const body = (
    <>
      <Outline points={row.outline} />
      <div className="th-main">
        <AreaText className="th-area" value={row.areaSqMeters} />
        <span className="th-meta">{rowTitleLabel(row)}</span>
        {(dist || mode) && (
          <span className="th-meta">
            <RunModeIcon mode={row.mode} />
            {[dist, mode].filter(Boolean).join(' · ')}
          </span>
        )}
        {row.capturedFrom && (
          <span className="th-meta">
            Taken from {playerName(row.capturedFrom, '')}
          </span>
        )}
      </div>
    </>
  )
  return (
    <li className="th-row" data-testid="th-row">
      {canShow ? (
        <button
          type="button"
          className={`th-row-btn${mapBlocked ? ' is-blocked' : ''}`}
          aria-label={`Show ${formatArea(row.areaSqMeters)} territory on map`}
          data-testid="th-show-on-map"
          onClick={() => onShowOnMap(row)}
        >
          {body}
          <IconChevronRight className="th-chevron" aria-hidden="true" />
        </button>
      ) : (
        <div className="th-row-btn is-static">{body}</div>
      )}
      {canOpenImage && (
        <GameButton
          variant="neutral"
          size="sm"
          data-testid="th-run-image"
          onClick={() => onOpenRun(row.runId)}
        >
          Run image
        </GameButton>
      )}
    </li>
  )
}

// The full list: ONE plain vertical scroll container under a fixed header (no
// inner scroll boxes, no fades/overlays that could cover a row). Height is
// 100dvh; the list's bottom padding is the safe-area inset + 24px so the
// last row is always fully reachable. Pages itself near the end.
function TerritoryHistorySheet({
  h,
  isOwn,
  onOpenRun,
  onShowOnMap,
  mapBlocked,
  onClose,
}) {
  const listRef = useRef(null)
  const { more, hasMore, loadingMore, moreError } = h
  const maybeLoadMore = useCallback(() => {
    const el = listRef.current
    if (!el || !hasMore || loadingMore || moreError) return
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 160) more()
  }, [hasMore, loadingMore, moreError, more])
  // A short first page can leave no scrollbar at all: keep filling.
  useEffect(() => {
    maybeLoadMore()
  }, [maybeLoadMore, h.rows.length])
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div
      className="ths-sheet"
      role="dialog"
      aria-modal="true"
      aria-label="Territories"
      data-testid="territory-history-sheet"
    >
      <header className="ths-header">
        <GameButton
          variant="neutral"
          size="sm"
          iconOnly
          aria-label="Back"
          data-testid="ths-back"
          onClick={onClose}
        >
          <IconChevronLeft />
        </GameButton>
        <h2 className="ths-title">Territories</h2>
      </header>
      <div
        className="ths-list"
        ref={listRef}
        data-testid="ths-list"
        onScroll={maybeLoadMore}
      >
        <ul className="th-list">
          {h.rows.map((row) => (
            <Row
              key={row.id}
              row={row}
              isOwn={isOwn}
              onOpenRun={onOpenRun}
              onShowOnMap={onShowOnMap}
              mapBlocked={mapBlocked}
            />
          ))}
          {loadingMore &&
            [0, 1].map((i) => (
              <li key={`sk${i}`} className="th-row" aria-hidden="true">
                <span
                  className="g-skeleton th-skel"
                  data-testid="th-more-skeleton"
                />
              </li>
            ))}
        </ul>
        {moreError && (
          <div className="th-error">
            <p>{h.offline ? 'Needs internet.' : "Couldn't load more."}</p>
            <GameButton variant="neutral" size="sm" onClick={h.retry}>
              Retry
            </GameButton>
          </div>
        )}
      </div>
    </div>,
    // Inside the game root, NOT document.body: the theme variables
    // (--game-panel, --text-body-dark, ...) are defined on .game-page, so a
    // body-level portal resolved them to nothing and rendered transparent.
    document.querySelector('.game-page') ?? document.body
  )
}

// "Territory history": the first `previewCount` territory runs of a player
// (1 in the map popup, 2 on a profile) and a "View all" button that opens the
// full list in a sheet (TerritoryHistorySheet). `isOwn` -> own rows may open
// their run image; another player's rows never get Save / Share / image
// buttons.
export default function TerritoryHistory({
  userId,
  isOwn = false,
  onOpenRun,
  previewCount = 2,
  // (row) => void: tap a row to show that territory on the map.
  onShowOnMap,
  mapBlocked = false,
  // { ids, area, points } of the tapped territory (map popup only).
  tapped,
  // No white card frame (profile screens: rows sit on the page).
  flat = false,
}) {
  const raw = useTerritoryHistory({ userId, isOwn })
  const rowsAll = useMemo(
    () => rowsForTapped(raw.rows, tapped),
    [raw.rows, tapped]
  )
  const h = useMemo(() => ({ ...raw, rows: rowsAll }), [raw, rowsAll])
  const { status } = h
  const [sheetOpen, setSheetOpen] = useState(false)
  const cardRef = useRef(null)
  // While the sheet is open the popup / panel that hosts this card is hidden
  // and inert (not unmounted: scroll position and state survive Back).
  useEffect(() => {
    if (!sheetOpen) return undefined
    const host = cardRef.current?.closest(
      '.game-popup-layer, .athlete-profile-overlay, .game-confirm-overlay, .gm-overlay, .game-menu-sheet'
    )
    if (!host) return undefined
    host.classList.add('ths-covered')
    host.setAttribute('inert', '')
    return () => {
      host.classList.remove('ths-covered')
      host.removeAttribute('inert')
    }
  }, [sheetOpen])
  const rows = h.rows.slice(0, previewCount)
  const canViewAll = h.rows.length > previewCount || h.hasMore
  const countLabel = h.hasMore ? `${h.rows.length}+` : `${h.rows.length}`
  const showOnMap = onShowOnMap
    ? (row) => {
        setSheetOpen(false)
        onShowOnMap(row)
      }
    : undefined

  return (
    <section
      ref={cardRef}
      className={`th-card${flat ? ' is-flat' : ''}`}
      aria-label="Territories"
      data-testid="territory-history"
    >
      <h4 className="th-title">Territories</h4>

      {status === 'loading' && h.rows.length === 0 && (
        <div data-testid="th-skeleton" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span key={i} className="g-skeleton th-skel" />
          ))}
        </div>
      )}

      {status === 'error' && (
        <div className="th-error" role="alert">
          <p>{h.failure?.message || 'Something went wrong. Try again.'}</p>
          {(h.failure?.retryable ?? true) && (
            <GameButton variant="neutral" size="sm" onClick={h.retry}>
              Retry
            </GameButton>
          )}
        </div>
      )}

      {status === 'ready' && h.rows.length === 0 && (
        <p className="th-empty">No territory runs yet</p>
      )}

      {rows.length > 0 && (
        <ul className={`th-list${h.offline ? ' is-stale' : ''}`}>
          {rows.map((row) => (
            <Row
              key={row.id}
              row={row}
              isOwn={isOwn}
              onOpenRun={onOpenRun}
              onShowOnMap={showOnMap}
              mapBlocked={mapBlocked}
            />
          ))}
        </ul>
      )}

      {h.rows.length > 0 && status === 'error' && h.offline && (
        <p className="th-meta">Saved history, needs internet to refresh.</p>
      )}

      {status === 'ready' && canViewAll && (
        <GameButton
          variant="neutral"
          size="sm"
          fullWidth
          data-testid="th-view-all"
          onClick={() => setSheetOpen(true)}
        >
          {`View all (${countLabel})`}
        </GameButton>
      )}

      {sheetOpen && (
        <TerritoryHistorySheet
          h={h}
          isOwn={isOwn}
          onOpenRun={onOpenRun}
          onShowOnMap={showOnMap}
          mapBlocked={mapBlocked}
          onClose={() => setSheetOpen(false)}
        />
      )}
    </section>
  )
}
