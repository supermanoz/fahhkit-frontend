# Boss raid audit

Backend: `supermanoz/fahhkit`, `feature/territory-game` @ `9010c48` (read-only, throwaway copy).
A local checkout at `d88578b` is behind this and does not have the current rules.
Date: 2026-12-29. Seed `20261229`.

## How it was tested

- `src/test/raidSim/`: seeded scenario (270 accounts: 260 paid, 10 not paid), an independent
  model of the rules, mock API responses and frontend tests.
- A throwaway JUnit harness drove the **real** services (`RunServiceImpl.createRun`,
  `processCompletedRun`, `recomputeProgress`, leaderboard, rewards, claims, XP, wallet) with real
  JPA queries on **H2**, not MySQL. Push, mail, socket, club war, PvP and territory services were mocks.
- Result: all 285 main runs matched the model (accept/reject code, outcome, damage). Coins (74,850),
  XP and reward options matched for every player. The one disagreement was tied ranks (row L3).
- Existing backend raid tests: 148/148 passed.

**Not verified:** MySQL behaviour (isolation, tie order, double sums), real STOMP socket, HTTP layer,
scroll performance on a device or browser.

## Rules found

Paths are under `src/main/java/com/supermanoz/fahhkitsystem/`.

| Rule                             | Formula / behaviour                                                                                                   | Where                                                             |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Damage                           | `pace + effort + elevation`                                                                                           | `TerritoryScoringServiceImpl.java:82-89`                          |
| Pace                             | `20 * max(0, (12 - min/km) / 8) * heroPace` (no upper cap)                                                            | same `:104-115`                                                   |
| Effort                           | `2 * km * heroBaseEffort` (**no km cap** for bosses)                                                                  | same `:83-86`                                                     |
| Elevation                        | `24.5 * min(1, gainMetres / 500)`                                                                                     | same `:93-100`, `ElevationCalculator`                             |
| Heroes                           | Blaze pace x1.05, Bolt effort x1.15, Phantom none                                                                     | `V1_1__seed_data.sql`, `V1_30`                                    |
| Pace band 4-12, min/max distance | The band only sets the slope. No minimum or maximum distance for raids                                                | `application.properties`                                          |
| Stored outcome                   | `NON_TERRITORY_SCORED`; only this outcome counts                                                                      | `TerritoryProcessingServiceImpl.java:149-171`                     |
| Speed anti-cheat                 | average or sustained > 12 m/s: `CHEAT_DETECTED`, no damage, day still used                                            | same `:131-143`                                                   |
| GPS jumps                        | points implying > 20 m/s are dropped, the run still scores                                                            | `TerritoryAntiCheatValidator.java:17-31`                          |
| One fight per day                | per calendar day of the client's `startedAt`, Nepal time                                                              | `RunServiceImpl.java:468-474`, `FahhkitSystemApplication.java:44` |
| Run age                          | ended at most 14 days ago, at most 10 min in the future                                                               | `RunServiceImpl.java:328-343`                                     |
| Paid check                       | run needs `PAID`; leaderboard and claims need `PAID` (staff exempt)                                                   | `RunServiceImpl.java:465`, `RaidEntryGuard.java:25-40`            |
| Defeat                           | `sum >= target`, claimed atomically, paid out in the same transaction                                                 | `RaidProgressServiceImpl.java:41-61`                              |
| Sweep                            | every 5 minutes, `PUBLISHED` raids only                                                                               | `RaidProgressScheduler.java:23`                                   |
| Completion                       | event becomes `COMPLETED` at `date + 1 day`                                                                           | `EventLifecycleScheduler.java:96-107`                             |
| Leaderboard                      | sum per player, descending, **no tie-breaker**; page max 100                                                          | `RunScoreBreakdownRepository.java:29-33`                          |
| Share                            | `damage / target`, not capped                                                                                         | `RaidLeaderboardServiceImpl.java:107`                             |
| Rewards                          | everyone who scored gets each automatic reward whose `minContributionScore` they reach. **There are no top-N groups** | `RaidRewardServiceImpl.java:118-158`                              |
| Owned item                       | pays `price / 2` coins (rounded down)                                                                                 | same `:199-210`                                                   |
| Choices                          | one claim per player per group; deadline = defeat + window; then defaults                                             | `RaidRewardClaimServiceImpl.java:54-95,127-137`                   |

## Scenarios

PASS/FAIL is against the expectation written for this audit, not against the model.
Severity is for FAIL rows.

### Damage and runs

| #   | Scenario                                                 | Expected                      | Actual                                                                                 | Result | Where                                   | Severity                                  |
| --- | -------------------------------------------------------- | ----------------------------- | -------------------------------------------------------------------------------------- | ------ | --------------------------------------- | ----------------------------------------- |
| D1  | 180 x 5 km, 4:00-12:00, mixed heroes                     | formula damage                | 3909.076 total, all 180 equal to model                                                 | PASS   | `TerritoryScoringServiceImpl.java:82`   |                                           |
| D2  | edge paces 3:59 / 4:00 / 12:00 / 12:01 / 20:00           | follows rule                  | 30.042 / 30 / 10 / 10 / 10                                                             | PASS   | `:104`                                  |                                           |
| D3  | 15 short (3 km, 4.9 km)                                  | counted by distance           | 289.398, equal to model                                                                | PASS   | `:85`                                   |                                           |
| D4  | 15 long (7, 10, 21.1 km)                                 | counted by distance           | 610.795, equal to model                                                                | PASS   | `:85`                                   |                                           |
| D5  | 5 marathon/ultra: effort capped?                         | capped                        | **not capped**: 42.2 km = 95.6 and 108.0, 50 km = 113.9, 80 km = 173.2, 100 km = 210.5 | FAIL   | `:83-86`                                | Question (commit `acb03e5` says intended) |
| D6  | 10 second runs the same day                              | rejected                      | 10 x `RAID_ALREADY_FOUGHT_TODAY`                                                       | PASS   | `RunServiceImpl.java:473`               |                                           |
| D7  | 10 players on 3 separate days (one pair 23:30 / 00:10)   | accepted                      | 30/30 accepted                                                                         | PASS   | `:470`                                  |                                           |
| D8  | resubmit with the same `clientRunId`                     | original returned             | original returned                                                                      | PASS   | `:151-160`                              |                                           |
| D9  | 10 unpaid / pending / failed / refunded / cancelled runs | rejected                      | 10 x `PAID_REGISTRATION_REQUIRED`                                                      | PASS   | `:465`                                  |                                           |
| D10 | same players read leaderboard / choices / claim          | 403                           | `RAID_ENTRY_REQUIRED`                                                                  | PASS   | `RaidEntryGuard.java:37`                |                                           |
| D11 | 15 registered, never ran                                 | no damage, no rank, no reward | `rank null`, 0 damage, no coins/XP/choice                                              | PASS   | `RaidLeaderboardServiceImpl.java:49-68` |                                           |

### Invalid runs (10)

| #   | Input                                              | Expected  | Actual                              | Result | Severity                                   |
| --- | -------------------------------------------------- | --------- | ----------------------------------- | ------ | ------------------------------------------ |
| F1  | 2 x trace at 15 m/s                                | no damage | `CHEAT_DETECTED`, 0                 | PASS   |                                            |
| F2  | treadmill: no points                               | no damage | `EMPTY_POINTS`                      | PASS   |                                            |
| F3  | `mode=TRAINING` with the raid id                   | no damage | `INVALID_RUN_MODE`                  | PASS   |                                            |
| F4  | 2 x 5 km with three 2 km GPS jumps                 | no damage | jumps dropped, scored 29.0 and 27.5 | FAIL   | Low (forgiving GPS noise looks deliberate) |
| F5  | 2 x perfectly even 4:00/km                         | no damage | 30 and 30; no such check exists     | FAIL   | Medium                                     |
| F6  | 2 x claim 42.2 km in 70 min over a **200 m** trace | no damage | 110.2 and 122.9                     | FAIL   | **Critical**                               |

### Time window

| #   | Input                                             | Expected                    | Actual                                                 | Result | Where                                | Severity |
| --- | ------------------------------------------------- | --------------------------- | ------------------------------------------------------ | ------ | ------------------------------------ | -------- |
| T1  | run dated before the raid starts                  | not counted                 | accepted; 25 damage defeated a raid dated 7 days ahead | FAIL   | `RunServiceImpl.java:456-479`        | High     |
| T2  | run after `event.date` (3 days past)              | not counted                 | accepted, then the sweep **defeated the ended raid**   | FAIL   | same                                 | High     |
| T3  | run on a `DRAFT` / `CANCELLED` / `COMPLETED` raid | rejected                    | accepted (not tallied while unpublished)               | FAIL   | same                                 | Medium   |
| T4  | 7 runs after the defeat                           | no effect on `currentScore` | accepted; 6823.5 → 7086.9                              | FAIL   | `RaidProgressServiceImpl.java:54`    | Low      |
| T5  | two no-shows among T4                             | no rank, no reward          | ranks 29 and 32, no reward                             | FAIL   | `RaidLeaderboardServiceImpl.java:81` | Low      |

### Defeat

| #   | Input                                         | Expected                    | Actual                                            | Result | Where                             | Severity |
| --- | --------------------------------------------- | --------------------------- | ------------------------------------------------- | ------ | --------------------------------- | -------- |
| K1  | target 5799, half the runs in                 | alive                       | 3636.0, alive                                     | PASS   | `RaidProgressServiceImpl.java:43` |          |
| K2  | all runs, two sweeps                          | one defeat, one payout      | defeated once, 241 claims, second sweep no change | PASS   | `:45-61`                          |          |
| K3  | sum exactly equal to target (60 raids)        | defeated                    | 59 defeated; 1 not: 53.24999999999999 < 53.25     | FAIL   | `:43`                             | Medium   |
| K4  | 101.9 damage, target 10                       | defeated once               | defeated, share 1019%                             | PASS   |                                   |          |
| K5  | 20 runs in the same second, 6 parallel sweeps | one defeat, one payout each | 20 accepted, 20 claims, 20 coin rows (H2)         | PASS   | `EventRepository.java:45-47`      |          |

### Leaderboard

| #   | Input                        | Expected                    | Actual                                                                          | Result           | Where                                 | Severity |
| --- | ---------------------------- | --------------------------- | ------------------------------------------------------------------------------- | ---------------- | ------------------------------------- | -------- |
| L1  | 241 fighters                 | all damage and shares right | all equal to model                                                              | PASS             |                                       |          |
| L2  | page size 250                | 250 rows                    | capped at 100; `/top` also 100                                                  | PASS (by design) | `RaidLeaderboardServiceImpl.java:28`  |          |
| L3  | equal damage (26 tie groups) | one stable rank per player  | `/leaderboard/me` disagrees with the paged list for 30 players (P002: 41 vs 42) | FAIL             | `RunScoreBreakdownRepository.java:31` | Medium   |
| L4  | shares sum to at most 100%   | <= 100%                     | 117.7% after overshoot                                                          | FAIL             | `RaidLeaderboardServiceImpl.java:107` | Low      |

### Rewards

| #   | Input                                             | Expected                         | Actual                                          | Result | Severity |
| --- | ------------------------------------------------- | -------------------------------- | ----------------------------------------------- | ------ | -------- |
| R1  | automatic XP, coins, thresholds, store item, hero | per threshold                    | all 241 match                                   | PASS   |          |
| R2  | item or hero already owned                        | half price, once                 | 4,300 coins of refunds, all match               | PASS   |          |
| R3  | claim coins / XP / item                           | granted once                     | granted                                         | PASS   |          |
| R4  | same choice twice, also two at the same instant   | once                             | second: `RAID_CHOICE_ALREADY_RESOLVED`          | PASS   |          |
| R5  | two picks of one / option not unlocked            | rejected                         | `RAID_CHOICE_INVALID_PICKS`                     | PASS   |          |
| R6  | never-ran claims / unpaid claims                  | rejected                         | `RAID_CHOICE_NOT_FOUND` / `RAID_ENTRY_REQUIRED` | PASS   |          |
| R7  | unclaimed after 24 h, sweep run twice             | default once; late claim refused | `RAID_CHOICE_WINDOW_CLOSED`, defaults once      | PASS   |          |
| R8  | coin ledger total                                 | 74,850                           | 74,850, wallet = ledger for everyone            | PASS   |          |
| R9  | refunded after fighting, before defeat            | not paid                         | paid 150 coins                                  | FAIL   | Medium   |

### Side effects of raid runs

| Item                                      | Actual                                                                                      | Result                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------- |
| territory capture, season score, club war | no calls, season score 0                                                                    | PASS                    |
| distance XP and lifetime distance         | recorded                                                                                    | PASS (confirm intended) |
| quests and activity streak                | raid runs count (`QuestServiceImpl.java:109-114`, `ActivityStreakListener`; code read only) | confirm intended        |
| double counting                           | one breakdown per run, one tally                                                            | PASS                    |

### Frontend (250-player mock responses)

| Check                                                         | Result                                                                                    |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| HP bar at 0 / 50 / 99 / 100 / 150% dealt                      | PASS after fix 10                                                                         |
| 241-row list: server ranks, ties, own row, one-decimal damage | PASS. The screen only asks for the top 10 (`useRaidScreenData.js`), so "See all" means 10 |
| Scroll performance                                            | **not measured** (jsdom only)                                                             |
| Not entered                                                   | apps: nothing shown (`config/raidAccess.js`). Web: "You haven't registered", by design    |
| Entered / fought / defeated / ended / pending choice          | PASS                                                                                      |
| Socket defeat                                                 | PASS after fix 9                                                                          |
| Reward picker and popup                                       | PASS after fixes 4 and 6                                                                  |
| Damage numbers equal the backend's                            | PASS after fixes 1 and 2                                                                  |

## Frontend bugs fixed

| #   | Bug                                                                    | Severity | File                                       |
| --- | ---------------------------------------------------------------------- | -------- | ------------------------------------------ |
| 1   | Live damage used the old rules (flat 20 from 4:00 to 12:00, 10 km cap) | High     | `utils/raidState.js`, `raidFightEngine.js` |
| 2   | Result card left out elevation points (up to 24.5)                     | High     | `utils/raidState.js`                       |
| 3   | After fighting on an earlier day, this run did not move the boss HP    | High     | `RaidFightView.jsx`                        |
| 4   | Locked reward options never shown (`id` read as `groupId`)             | Medium   | `utils/raidRewards.js`                     |
| 5   | Leaderboard photos never shown (`profilePictureUrl`)                   | Medium   | `utils/raidState.js`                       |
| 6   | A player whose run scored 0 was shown rewards they never got           | Medium   | `RaidDefeatPopup.jsx`                      |
| 7   | Unregistered player got an endless "Tap to retry" list                 | Medium   | `RaidScreen.jsx`                           |
| 8   | Server times read in the phone's time zone                             | Medium   | `utils/raidState.js`                       |
| 9   | Defeat popup used stale damage and missed the reward choice            | Medium   | `state/raidStore.js`                       |
| 10  | "0%" while the boss was alive; bar not empty after defeat              | Low      | `RaidScreen.jsx`, `RaidChip.jsx`           |
| 11  | Fight confirm said 4:00-12:00 gives full pace damage                   | Low      | `RaidFightConfirm.jsx`                     |

Still open on the frontend:

- The live estimate has no hero multiplier (Blaze / Bolt read slightly low) and no elevation.
- Damage can now dip a point or two early in a run, because the server scores the average pace.
- "Attacked today" uses the phone's calendar day; the server uses Nepal's.

## Bugs and questions for Manoj

Each needs a backend change. Nothing was changed there.

1. **Distance is trusted from the client.** Input: `distance=42195, duration=4219`, 11 points
   covering 200 m. Result: 110 damage. `run.server-metrics.enabled` is off by default.
2. **`event.date` means two things.** The raid manager labels it "Ends" and `/raid/current` treats it
   as the end, but the pushes say the boss "arrives" then and "The boss raid has begun!" is sent at
   that moment (`RaidAnnouncementServiceImpl.java:34-60`). Input: publish a raid ending 18:00.
3. **The raid disappears one day after `date`.** It becomes `COMPLETED`, so `/raid/latest` drops it
   although it promises 7 days (`RaidServiceImpl.java:47`). Code read only.
4. **No start or end check on runs.** Input: 14 runs, each `startedAt` on a different past day,
   uploaded at once: each counts. A run after the end can still defeat the boss (T2).
5. **Delete and fight again.** Input: fight, `DELETE /v1/run/{id}`, submit a better run the same day.
   Result: accepted (25 replaced by 101.9). The harness removed the child rows the database
   cascade would.
6. **Exact target can miss** (K3). Input: target 53.25; runs 5 km/2610 s, 5 km/2670 s, 7 km/4494 s.
7. **Ties have no order** (L3). Add a second sort key, for example user id.
8. **Refunded players are still paid** (R9). Payout does not check registration.
9. **Moderator fraud flags and banned users do not remove damage** (no filter in
   `RunScoreBreakdownRepository.java:25-33`; code read only).
10. **`eventId` + `challengeId` on one run** becomes a PvP run: no raid damage, day used
    (`RunServiceImpl.java:369`). PvP attach was mocked.
11. Possible race, **unverified**: two different runs sent in parallel may both pass the one-per-day
    check under MySQL `REPEATABLE READ`; without `clientRunId` there is no lock at all.
12. The app cannot tell whether a player was paid: someone who fought only after the defeat is still
    shown the reward list. A "rewarded" flag on `/raid/latest` would fix it.
13. `GET /v1/event/{id}/raid-rewards` has no paid check. Intended?
14. Are uncapped effort, XP, quests and streak for raid runs intended? Did you expect top-N rewards?
