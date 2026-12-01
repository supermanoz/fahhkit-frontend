# Territory capture: backend improvements

Context: a player can start a run at A and finish at B on the loop line. Both the backend
(`TerritoryLoopBuilderServiceImpl`) and the frontend (`src/game/territoryRules.js`) handle it the
same way. If start and end are more than 25 m apart, they search for a sub-loop inside the track
whose ends close within 25 m. Only the points in that sub-loop are captured. The lead-in and tail
are dropped.

## Verified state

| Item                           | Backend                               | Frontend                           |
| ------------------------------ | ------------------------------------- | ---------------------------------- |
| Closure threshold              | 25 m                                  | 25 m                               |
| Min area                       | 2000 m²                               | 2000 m²                            |
| Simplify tolerance             | 3 m                                   | 3 m                                |
| Min points                     | 10                                    | 10                                 |
| Sub-loop search (widest-first) | `findClosingSubRange`                 | `findClosingSubRange`              |
| Largest-lobe repair            | `largestPolygon`                      | `buildFromRange`                   |
| Tests                          | `TerritoryLoopBuilderServiceImplTest` | `territoryRules.test.js` (19 pass) |

## Suggested additions (most useful first)

### 1. Shared fixture test: `TerritoryRuleFixturesTest`

- Copy `territoryFixtures.json` into `src/test/resources`. Run every case through `build()`.
- `territoryRules.js` already says this test exists on the backend. It doesn't, so the two sides
  can drift without any test failing.

### 2. Rules endpoint: `GET /v1/territory/rules`

- The frontend's `initTerritoryRules()` already fetches this and falls back to hardcoded defaults.
- Return the values from `TerritoryLoopProperties` and `TerritoryAntiCheatProperties`, plus the
  20 m accuracy limit. Rule changes then need only a properties change, not an app release.
- Check first whether the endpoint already exists.

### 3. Ordering guard

- The backend sorts points by `sequence`. The frontend assumes they are already in order.
- Reject duplicate or missing sequence numbers on the backend, or sort on the frontend too.

### 4. Store the captured range

- Save `startIndex` and `endIndex` of the sub-loop on `RunScoreBreakdown`.
- The post-run screen can then highlight the captured loop and grey out the rest. It also helps
  with support questions about why a run captured less than expected.

### 5. More tests for `findClosingSubRange`

- Lead-in plus tail (start at A, end at B).
- The widest candidate fails on area and the next candidate succeeds.
- A sub-loop with exactly `minPoints` points, and one with `minPoints - 1`.
- A closure gap of exactly 25 m.
- A figure-eight that keeps only the largest lobe.

### 6. Performance guard

- The search is O(n²) and runs synchronously in processing.
- Options: search the simplified trace, or cap the point count.
- Add a test that times a 10k-point trace.

### 7. Scoring consistency

- Area and perimeter use the sub-loop. Pace and base effort use the whole run distance.
- Decide whether this is intended. A long lead-in could earn effort credit for a small capture.
  If it isn't intended, scale effort by the captured portion.

### 8. Metrics and logging

- Count and log when the sub-loop rescue fires, with the dropped point counts.
- This shows how often players hit the case, and whether 25 m is too strict.

## Recommended order

1 (stop silent drift), then 4 (make the feature visible), then 5 and 3. The rest are optional.
