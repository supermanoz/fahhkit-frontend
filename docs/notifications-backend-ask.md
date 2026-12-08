# Backend asks (for Manoj): run-result notifications and rejection reasons

Found while adding the pre-submit "Loop too small / Loop not closed" warning on the client.
Four gaps, most important first. Code references are to the `fahhkit` backend as of 2026-12-08.

## 1. Push the run result to the runner (FCM)

**Today:** `TerritoryNotificationServiceImpl#notifyRunProcessed` (called from
`TerritoryProcessingServiceImpl:269`) sends the score breakdown to `/specific/{userId}` over
WebSocket only. If the app is closed or backgrounded when processing finishes, the runner learns
nothing until they reopen it.

**Ask:** also send an FCM push to the run's owner when processing finishes, for every outcome
(`SUCCESS`, `SUCCESS_NO_CAPTURE`, `CHEAT_DETECTED`, `LOOP_NOT_CLOSED`, `LATE_NO_TERRITORY`, ...).

- Category: `TERRITORY`, or a new `RUN_RESULT` category (see #4) so it can be switched off.
- Data payload: `{ "type": "RUN_RESULT", "runId": "...", "outcome": "<RunProcessingOutcomeConstant>" }`
  so the app opens the result popup. The client keys wording off `outcome`, so the title/body can
  be short and generic (e.g. "Your run was scored" / "Territory captured").
- Suggested: skip the push if the user's socket is connected and the app is in the foreground.

## 2. Distinct rejection reasons in the run result

**Today:** a closing sub-loop that is too small is reported as plain `LOOP_NOT_CLOSED`
(`TerritoryLoopBuilderServiceImpl#findClosingSubRange` swallows the area failure). The client
re-derives the real reason locally, which is duplicated logic that can drift.

**Ask:** on the run-result / `RunScoreBreakdownResponse`, add:

| field                  | meaning                                                                            |
| ---------------------- | ---------------------------------------------------------------------------------- |
| `rejectionReason`      | `LOOP_NOT_CLOSED` \| `AREA_TOO_SMALL` \| `NOT_ENOUGH_POINTS` \| `INVALID_GEOMETRY` |
| `closureGapMeters`     | end-to-start (or best sub-range) gap, when not closed                              |
| `enclosedAreaSqMeters` | largest closing loop's area, when too small                                        |

`LoopRejection` on the client already has these four names. Keep `outcome` unchanged for
backward compatibility. The existing `GET /v1/territory/rules` stays the source of thresholds.

## 3. PvP events have no push

**Today:** `PvpNotificationServiceImpl` sends match found, queue expired, challenge received,
challenge reviewed and challenge resolved over WebSocket only. A runner with the app closed misses
a match or a result.

**Ask:** FCM push for at least `match-found`, `challenge-received` and `challenge-resolved`, with
data `{ "type": "PVP", "event": "<same event name>", "challengeId": "..." }`. Needs its own category
and switch (a `PVP` entry in `PushCategoryConstant` and a `pvpEnabled` field on `NotificationSetting`
and its request/response; the app adds the toggle and the Android channel id `pvp`).

## 4. Streak reminder shares the "Territory alerts" switch

**Today:** `StreakReminderServiceImpl` sends under `PushCategoryConstant.TERRITORY`. A user who
turns off "Territory alerts" (because of the "under attack" pushes) also silently loses the streak
reminder, and the toggle does not say so.

**Ask:** give it its own category and switch (`STREAK`, `streakEnabled`, channel `streak`), or confirm
it should stay under Territory and we will rename the toggle.

## Client side, once these ship

Handle `data.type` in the push-tap handler (open result popup / PvP panel), add the new toggles to
`NotificationsSection`, create the new Android channels, and drop the local re-derivation of the
rejection reason in `describeRunOutcome` in favour of `rejectionReason`.
