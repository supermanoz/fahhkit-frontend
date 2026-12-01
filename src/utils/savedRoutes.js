// Pure helpers for saved (drawn) routes - see src/api/routes.js. Kept out of
// GamePage so the delete / share rules can be unit-tested.
import { formatDistance } from './run'

export const ROUTE_NON_EXISTENT = 'ROUTE_NON_EXISTENT'
export const NOT_IN_A_CLUB = 'NOT_IN_A_CLUB'

// The route is already gone server-side (deleted elsewhere, or not ours):
// a delete that fails this way is treated as done.
export function isRouteGone(err) {
  return err?.errorCode === ROUTE_NON_EXISTENT
}

export function isNotInClub(err) {
  return err?.errorCode === NOT_IN_A_CLUB
}

export function isRouteShared(route) {
  return route?.visibility === 'CLUB'
}

// "Private" or the club's name ("Club" when the name isn't known).
export function routeVisibilityLabel(route, fallbackClubName = null) {
  if (!isRouteShared(route)) return 'Private'
  return route.clubName || fallbackClubName || 'Club'
}

export function routeDistanceLabel(route) {
  return formatDistance(route?.distanceMeters)
}

export function withoutRoute(list, id) {
  return Array.isArray(list) ? list.filter((r) => r.id !== id) : []
}

export function deleteFailureMessage(err) {
  if (err?.status === 0)
    return 'No connection. Check your internet and try again.'
  return 'Could not delete that route. Please try again.'
}
