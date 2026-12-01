import { describe, expect, it } from 'vitest'
import {
  deleteFailureMessage,
  isNotInClub,
  isRouteGone,
  routeDistanceLabel,
  routeVisibilityLabel,
  withoutRoute,
} from './savedRoutes'

describe('savedRoutes', () => {
  it('recognises backend error codes', () => {
    expect(isRouteGone({ errorCode: 'ROUTE_NON_EXISTENT' })).toBe(true)
    expect(isRouteGone({ errorCode: 'X' })).toBe(false)
    expect(isRouteGone(null)).toBe(false)
    expect(isNotInClub({ errorCode: 'NOT_IN_A_CLUB' })).toBe(true)
  })

  it('labels visibility', () => {
    expect(routeVisibilityLabel({ visibility: 'PRIVATE' })).toBe('Private')
    expect(routeVisibilityLabel({ visibility: 'CLUB', clubName: 'Fast' })).toBe(
      'Fast'
    )
    expect(routeVisibilityLabel({ visibility: 'CLUB' }, 'Mine')).toBe('Mine')
    expect(routeVisibilityLabel({ visibility: 'CLUB' })).toBe('Club')
  })

  it('formats distance with the shared helper', () => {
    expect(routeDistanceLabel({ distanceMeters: 2500 })).toBe('2.50 km')
  })

  it('removes a route by id without mutating', () => {
    const list = [{ id: 1 }, { id: 2 }]
    expect(withoutRoute(list, 1)).toEqual([{ id: 2 }])
    expect(list).toHaveLength(2)
    expect(withoutRoute(undefined, 1)).toEqual([])
  })

  it('gives a friendly delete error', () => {
    expect(deleteFailureMessage({ status: 0 })).toMatch(/connection/i)
    expect(deleteFailureMessage({ status: 500 })).toMatch(/try again/i)
  })
})
