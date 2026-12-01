import { postJson } from './client'

// POST /v1/territory/history/find - see docs/territory-history-backend.md.
// Territory-level rows only (date, area, distance, mode, outline); never GPS
// points. `userId` omitted = the caller's own history. Until the backend ships
// this, the call 404s and useTerritoryHistory falls back to current parcels.
export function findTerritoryHistory(userId, pageNumber = 1, noOfRecords = 5) {
  return postJson('/v1/territory/history/find', {
    userId: userId || undefined,
    pageNumber,
    noOfRecords,
  })
}
