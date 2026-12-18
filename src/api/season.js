import { getJson, postJson } from './client'

// Wired to the real GET /v1/season/current (SeasonController ->
// SeasonServiceImpl#getCurrentSeason). Returns
// { seasonNumber, status, startDate, endDate, lengthDays, daysRemaining }.
//
// Two known gaps against the ideal ISO-8601-UTC shape, both handled on the
// read side in utils/seasonCountdown.js rather than here:
//  - startDate/endDate are naive LocalDateTime strings (no "Z"/offset) that
//    are actually Asia/Kathmandu wall-clock time (application.properties:
//    spring.jackson.time-zone=Asia/Kathmandu doesn't add a zone to a
//    LocalDateTime's own JSON, it just picks which wall clock the naive
//    value is on) - parseSeasonDateTime() assumes the fixed +5:45 offset
//    for any value that doesn't already carry a zone.
//  - there's no serverTime field and CorsConfig doesn't expose the `Date`
//    response header, so the client can't correct for its own clock being
//    wrong. computeClockOffsetMs() returns 0 (no correction) until the
//    backend adds a serverTime (ISO-8601 UTC) field to SeasonResponse -
//    the moment it appears in this payload, the countdown picks it up
//    automatically.
export function getCurrentSeason() {
  return getJson('/v1/season/current')
}

// ---- Season winners (all signed-in) -------------------------------------
// GET /v1/season/history          ended seasons, newest first
// GET /v1/season/{n}/winners      top players + clubs of an ENDED season. The
//                                 backend answers SEASON_NOT_ENDED for the
//                                 current one: callers go through
//                                 state/seasonWinnersStore.js, which never asks.
// GET /v1/season/last-result      null, or my result in the season that just ended
// POST /v1/season/{n}/leaderboard/{individual|club}/find   paged like the live board
export function getSeasonHistory() {
  return getJson('/v1/season/history')
}

export function getSeasonWinners(seasonNumber) {
  return getJson(`/v1/season/${encodeURIComponent(seasonNumber)}/winners`)
}

export function getLastSeasonResult() {
  return getJson('/v1/season/last-result', { fresh: true })
}

export function findSeasonIndividualLeaderboard(
  seasonNumber,
  pageNumber = 1,
  noOfRecords = 20
) {
  return postJson(
    `/v1/season/${encodeURIComponent(seasonNumber)}/leaderboard/individual/find`,
    { pageNumber, noOfRecords }
  )
}

export function findSeasonClubLeaderboard(
  seasonNumber,
  pageNumber = 1,
  noOfRecords = 20
) {
  return postJson(
    `/v1/season/${encodeURIComponent(seasonNumber)}/leaderboard/club/find`,
    { pageNumber, noOfRecords }
  )
}
