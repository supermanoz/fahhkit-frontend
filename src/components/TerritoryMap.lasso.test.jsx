/* eslint-disable react/prop-types -- test stub */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import TerritoryMap from './TerritoryMap'

// MapLibre GL needs WebGL; the basemap isn't what's under test.
vi.mock('maplibre-gl', () => ({
  Map: class {},
  addProtocol: () => {},
  setWorkerUrl: () => {},
}))
// Leaflet's SVG renderer doesn't run in jsdom: record what the map asks to be
// drawn (kind, weight, fill, vertex count) instead.
vi.mock('react-leaflet', async (importActual) => {
  const actual = await importActual()
  const rec = (kind) =>
    function Rec({ positions, pathOptions = {} }) {
      return (
        <i
          data-kind={kind}
          data-weight={pathOptions.weight}
          data-fill={pathOptions.fillColor || ''}
          data-n={positions.length}
        />
      )
    }
  return { ...actual, Polyline: rec('line'), Polygon: rec('polygon') }
})
vi.mock('@maplibre/maplibre-gl-leaflet', async () => {
  const L = (await import('leaflet')).default
  L.MaplibreGL = L.Layer.extend({
    onAdd() {},
    onRemove() {},
    getMaplibreMap: () => new Proxy({}, { get: () => () => undefined }),
  })
  return {}
})

const LAT0 = 27.7
const LNG0 = 85.3
const pt = (e, n) => ({ lat: LAT0 + n / 111320, lng: LNG0 + e / 98500 })
const lead = [pt(0, 0), pt(50, 0), pt(100, 0)]
const loop = [pt(100, 0), pt(100, 100), pt(200, 100), pt(200, 0), pt(100, 0)]

const base = {
  center: { lat: LAT0, lng: LNG0 },
  playerLocation: { lat: LAT0, lng: LNG0 },
  territories: [],
  livePath: [...lead, ...loop],
  currentUserId: 'u',
}

const recorded = (container) =>
  [...container.querySelectorAll('i[data-kind]')].map((e) => ({
    ...e.dataset,
  }))

describe('TerritoryMap pending lasso run', () => {
  afterEach(cleanup)

  it('shades only the claim ring, thin full-run line, and shows the note', () => {
    const { container, getByTestId } = render(
      <TerritoryMap {...base} reviewRun={{ claimRing: loop }} />
    )
    expect(getByTestId('claim-note').textContent).toBe(
      'Shaded = claimed territory'
    )
    const items = recorded(container)
    // the shaded polygon is the loop (5 pts), not lead-in + loop (8 pts)
    expect(items.filter((e) => e.kind === 'polygon')).toEqual([
      expect.objectContaining({ fill: '#FFC94D', n: '5' }),
    ])
    // the whole run (8 pts) stays as a thin (weight 2) line
    expect(items.filter((e) => e.kind === 'line')).toEqual([
      expect.objectContaining({ weight: '2', n: '8' }),
    ])
  })

  it('nothing claimable: thin line only, no shading, no note', () => {
    const { container, queryByTestId } = render(
      <TerritoryMap {...base} reviewRun={{ claimRing: null }} />
    )
    expect(queryByTestId('claim-note')).toBeNull()
    const items = recorded(container)
    expect(items.filter((e) => e.kind === 'polygon')).toHaveLength(0)
    expect(items.filter((e) => e.kind === 'line')).toEqual([
      expect.objectContaining({ weight: '2', n: '8' }),
    ])
  })

  it('live run (no reviewRun) is unchanged: normal line + dashed preview', () => {
    const { container, queryByTestId } = render(<TerritoryMap {...base} />)
    expect(queryByTestId('claim-note')).toBeNull()
    const items = recorded(container)
    expect(items.filter((e) => e.kind === 'line')[0].weight).toBe('4')
    expect(items.filter((e) => e.kind === 'polygon')).toHaveLength(1)
  })
})
