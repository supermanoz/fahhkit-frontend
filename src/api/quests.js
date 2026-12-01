import { getJson } from './client'

// Daily quest board (GET /v1/quests). Read-only: the server counts runs and
// pays the coins itself a moment after a run is scored, there is no claim
// call. `fresh` skips request sharing - the post-run refetches need the board
// as it is NOW, not an answer already in flight.
export function getQuests({ fresh = false } = {}) {
  return getJson('/v1/quests', { fresh })
}
