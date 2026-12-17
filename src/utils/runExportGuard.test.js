// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  RunExportForbiddenError,
  assertCanExportRun,
  canExportRun,
} from './runExportGuard'
import {
  focusFromRow,
  mapFocusBlockedReason,
  normalizeHistoryRow,
  outlineBounds,
  outlinePath,
  rowTitleLabel,
  rowsFromParcels,
} from './territoryHistory'

describe('run export guard', () => {
  it('own run (explicit owner or no owner field) may be exported', () => {
    expect(canExportRun({ id: 'r', userId: 'me' }, 'me')).toBe(true)
    expect(canExportRun({ id: 'r' }, 'me')).toBe(true)
  })
  it("another player's run is refused", () => {
    expect(canExportRun({ id: 'r', userId: 'other' }, 'me')).toBe(false)
    expect(canExportRun({ id: 'r', ownerId: 'other' }, 'me')).toBe(false)
    expect(() => assertCanExportRun({ userId: 'other' }, 'me')).toThrow(
      RunExportForbiddenError
    )
  })
  it('exportable:false and signed-out are refused', () => {
    expect(canExportRun({ id: 'r', exportable: false }, 'me')).toBe(false)
    expect(canExportRun({ id: 'r', userId: 'me' }, undefined)).toBe(false)
  })
})

describe('territory history helpers', () => {
  it('normalizes a row; missing fields stay null', () => {
    const r = normalizeHistoryRow({
      id: 'a',
      areaHeldSqMeters: 5000,
      outline: [[1, 2]],
    })
    expect(r).toMatchObject({
      id: 'a',
      areaSqMeters: 5000,
      distanceMeters: null,
      runId: null,
    })
  })
  it('fallback rows come from parcel geometry (area + outline only)', () => {
    const rows = rowsFromParcels([
      {
        id: 'p',
        areaSqMeters: 100,
        geometry: [
          [
            [85, 27],
            [85.1, 27],
            [85.1, 27.1],
          ],
        ],
      },
    ])
    expect(rows[0].outline).toHaveLength(3)
    expect(rows[0].occurredAt).toBeNull()
  })
  it('outline path needs 3+ points and stays inside the box', () => {
    expect(
      outlinePath([
        [1, 1],
        [2, 2],
      ])
    ).toBe('')
    const d = outlinePath([
      [85, 27],
      [85.01, 27],
      [85.01, 27.01],
      [85, 27.01],
    ])
    const nums = d.match(/-?\d+(\.\d+)?/g).map(Number)
    expect(Math.min(...nums)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...nums)).toBeLessThanOrEqual(56)
  })

  it('focus: bounds fit the outline; old territory is a labelled ghost; no outline -> null', () => {
    const outline = [
      [85, 27],
      [85.02, 27],
      [85.02, 27.01],
      [85, 27.01],
    ]
    expect(outlineBounds(outline)).toMatchObject({
      south: 27,
      north: 27.01,
      west: 85,
      east: 85.02,
    })
    const row = normalizeHistoryRow({
      id: 'x',
      outline,
      currentlyHeld: false,
      occurredAt: '2026-11-20T06:15:00',
    })
    const f = focusFromRow(row, { name: 'Nick', color: '#f00' })
    expect(f.ghost).toBe(true)
    expect(f.label).toMatch(/^Nick - captured /)
    expect(f.points[0]).toEqual({ lat: 27, lng: 85 })
    expect(
      focusFromRow(normalizeHistoryRow({ id: 'y', outline: [] }))
    ).toBeNull()
    expect(rowTitleLabel(row)).toMatch(/^Previous territory · /)
  })
  it('map focus is blocked during a run and offline', () => {
    expect(mapFocusBlockedReason({ runBusy: true, offline: false })).toBe(
      'Finish your run first.'
    )
    expect(mapFocusBlockedReason({ runBusy: false, offline: true })).toBe(
      'Needs internet'
    )
    expect(mapFocusBlockedReason({ runBusy: false, offline: false })).toBeNull()
  })
})

describe('focusFromRow holes', () => {
  it('carries inner rings as {lat,lng} so the overlay can leave them unfilled', () => {
    const f = focusFromRow(
      {
        id: 'r',
        outline: [
          [0, 0],
          [0, 1],
          [1, 1],
          [0, 0],
        ],
        holes: [
          [
            [0.2, 0.2],
            [0.2, 0.4],
            [0.4, 0.4],
          ],
        ],
      },
      {}
    )
    expect(f.holes).toEqual([
      [
        { lat: 0.2, lng: 0.2 },
        { lat: 0.4, lng: 0.2 },
        { lat: 0.4, lng: 0.4 },
      ],
    ])
  })
})
