# Territory history for another player - backend ask (for Manoj)

Checked on `feature/territory-game` (read only).

## What exists today

| Endpoint                                        | Returns                                                                                                                                                                                         | Notes                                                                                                                                                   |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/territory/profile/{userId}`            | `TerritoryProfileResponse`: userId, fullName, nickname, totalAreaSqMeters, parcelCount, level, xp, fahhcoinBalance, medals, equippedCosmetics, showcasedMedals, **parcels**, clubName, clubRole | `parcels` is only filled for another player's profile.                                                                                                  |
| `parcels[]` item (`TerritoryParcelResponse`)    | id, ownerId, ownerName, ownerNickname, ownerEquippedItems, areaSqMeters, currentScore, **geometry** (GeoJSON rings, `[lng,lat]`)                                                                | Active parcels only. **No** date, run id, distance, mode, captured-from. (`TerritoryParcel.claimedAt` exists on the entity but is not in the response.) |
| `GET /v1/territory/parcel/near`, `/parcel/{id}` | same `TerritoryParcelResponse`                                                                                                                                                                  | public map data                                                                                                                                         |
| `POST /v1/territory/parcel/find`                | caller's own parcels, paged                                                                                                                                                                     | own only                                                                                                                                                |
| `POST /v1/territory/event/find`                 | `TerritoryEventResponse`: id, parcelId, previous/new owner + nickname, eventType, areaDeltaSqMeters, scoreAtEvent, occurredAt                                                                   | **own only** (events where the caller is new or previous owner). No distance, mode or run id.                                                           |
| `GET /v1/run/{id}`                              | run detail incl. GPS points                                                                                                                                                                     | owner only (`findOwnedRunById`) - good, another player's route is not exposed.                                                                          |

Privacy filtering: none. `profile/{userId}` answers for any logged-in caller and any user id (no blocked / private-profile / rollout checks). That is fine for what it returns today (public map data), but any new history endpoint should follow the rules below.

**Conclusion:** there is no per-user territory run history. The app can only list another player's _current_ territories (area + outline) from `profile/{userId}.parcels`. Date, distance and mode need a new endpoint.

## Ask: `POST /v1/territory/history/find`

Request (same paging contract as the other `/find` endpoints):

```json
{
  "userId": "<owner id, or omitted = caller>",
  "pageNumber": 1,
  "noOfRecords": 5
}
```

Response: Spring `Page` (content, totalPages, totalElements, last), newest first (`occurredAt` desc, stable tiebreak on id):

```json
{
  "id": "<history row id>",
  "occurredAt": "2026-11-20T06:15:00",
  "mode": "TERRITORY_CAPTURE | PVP | CLUB_WAR | TRAINING",
  "distanceMeters": 5230.0,
  "areaGainedSqMeters": 18500.0,
  "areaHeldSqMeters": 42100.0,
  "capturedFromNickname": "runner42 | null",
  "currentlyHeld": true,
  "outline": [
    [85.324, 27.7172],
    [85.3251, 27.718]
  ],
  "runId": "<only when the row belongs to the caller, else null>"
}
```

`currentlyHeld` (boolean) tells the app whether the territory is still the player's: `true` = already drawn on the map (the app just flies there and pulses it), `false` = lost/old, so the app draws a temporary dashed "ghost" outline labelled "<name> - captured <date>". `outline` is what the **Show on map** tap flies to (bounds are computed in the app); a row without an `outline` (3+ `[lng,lat]` points) simply has no "Show on map" arrow.

### Privacy contract (required)

- Territory-level data only: date, area, distance, mode, captured-from nickname, and the **polygon outline of the territory, which is already public on the map** (simplify to <= ~60 vertices).
- **No raw GPS route points**, no run start/end coordinates, nothing that reveals a home or work address (an outline of a captured territory is fine; the run's own path is not).
- `runId` only for the caller's own rows (`null` for other players) - the app never offers an image for another player's run, and `GET /v1/run/{id}` already refuses them.
- Respect blocked users / private profiles (404 or empty page) and rollout visibility the same way the leaderboard does.
- Sort and page deterministically; return `totalElements` and `last`.

## Until it ships

The app calls the endpoint above and, when it answers 404/405, falls back to the player's current territories from `profile/{userId}.parcels` (area + outline only; date, distance and mode are simply not shown).
