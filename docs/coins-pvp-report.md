# PvP win -> Fahhcoin balance: trace, fix, backend asks

Frontend only. The backend was read (not changed) to find the server side of the timing.

## 1. Trace: why the balance did not update on the spot

How a PvP result reaches the app:

| Step                     | Channel                                                                                                                                                                | Carries the balance?                            |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Second runner submits    | `POST /v1/run` (REST)                                                                                                                                                  | No                                              |
| Server resolves the race | `RunChallengeResolutionListener` (`AFTER_COMMIT`, **not** `@Async`) -> `resolveChallenge` -> `applyPayout` (wallet `credit`, same transaction as `status = COMPLETED`) | -                                               |
| Push to both runners     | WebSocket `/specific/{id}/pvp-challenge-resolved` = `RunChallengeResponse`                                                                                             | **No** (challenge only)                         |
| PvP result mail          | WebSocket mail push + mailbox, `PVP_RESULT`                                                                                                                            | **Yes**: `newBalance`, `payoutAmount`, `result` |
| My own result            | `GET /v1/run/{id}/score-breakdown` (polled)                                                                                                                            | No                                              |
| Wallet                   | `GET /v1/territory/profile` -> `fahhcoinBalance`                                                                                                                       | Yes                                             |

So the coins are credited **synchronously inside `resolveChallenge`** (at the moment the _second_ runner's run is
submitted and committed), not in an async job. The first finisher just waits for that.

**Exact reason it showed the old number** (two things stacking):

1. `notifyBoth(...)` (the WebSocket push) is sent **inside** the `@Transactional` `resolveChallenge`, i.e. before the
   transaction commits, and it carries no balance. The app reacted to that push by reading the profile **once,
   immediately** (`GamePage.onPvp` -> `refreshProfile()`, and `usePvpPostRun` step 3 once more). A read that lands before
   the commit returns the pre-payout balance (and `getJson` shared any already in-flight profile request).
2. That stale read was then written to the shared store, and the store rejected the **correct** balance that arrived a
   moment later in the `PVP_RESULT` mail: `setCoinsIfNewer` ignored any mail created before the store's last write, and a
   plain profile read counted as a "write". The follow-up refresh was a single, throttled (5 s) read with no retry.
   Net effect: the HUD pill, Me and Shop kept the old number until something else (resume, reopening a screen) re-read it,
   and the popup's "earned" came from a separate one-shot read, so the two could disagree.

The store itself (`src/state/coins.js`) and the wiring of the HUD / Shop / Me / Navbar to it already existed and were
correct; the failure was in _when and how_ it was refreshed after a PvP result.

## 2. Coin sources and sinks (all now go through `afterCoinChange` / the one store)

| Place                                                                | Server answer has the balance?                                     | What the app does now                                                          |
| -------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| PvP win / loss / refund (`pvp-challenge-resolved`, `-reviewed` push) | no (challenge only)                                                | `settle()`: re-read at 0.5 / 1.5 / 3 s until the balance moves                 |
| PvP result mail (`PVP_RESULT`)                                       | yes, `newBalance`                                                  | set at once (also ends a running `settle`); not blocked by earlier plain reads |
| PvP stake (on accept)                                                | no                                                                 | same `settle()` on `pvp-challenge-reviewed`                                    |
| PvP popup "earned"                                                   | -                                                                  | = store balance after `settle` minus the balance before: always equals the HUD |
| Conquer / Training run rewards, level-up, XP                         | profile after the run                                              | `refreshProfileAfterRun` -> `refreshProfile` writes the store (unchanged)      |
| Daily reward claim                                                   | yes (`balance`)                                                    | `afterCoinChange(result, 'daily-claim', { keys: ['balance'] })`                |
| Welcome bonus                                                        | credited at signup                                                 | store read when the popup opens (unchanged)                                    |
| Shop purchase                                                        | unknown                                                            | `afterCoinChange(response)`: balance if present, else `settle`. No price math  |
| Equip / unequip                                                      | no coins                                                           | none                                                                           |
| Club create / donate                                                 | donate returns the treasury (its `balance` is the club's, ignored) | `afterCoinChange`; no more `applyDelta(-amount)` guesses                       |
| Mail REWARD claim / live REWARD mail                                 | no                                                                 | `afterCoinChange(null)` / `settle()`                                           |
| Khalti return (`payment-status`, app return)                         | no                                                                 | `afterCoinChange(null)`: retries until the balance moves (webhook can lag)     |
| Admin / broadcast reward                                             | unknown                                                            | one confirming read on every broadcast                                         |
| App resume, open Shop / Me / PvP / Club                              | -                                                                  | throttled refresh (unchanged)                                                  |

Rules kept: never optimistic for rewards or purchases; balances are absolute numbers from the server, so a duplicate
response + event + mail can never be counted twice; a failed read never changes the number.

## 3. What changed

- `src/state/coins.js`: `settle({ from, delays, expectChange })`, `afterCoinChange(resp, source)` (the one updater),
  `applyServerBalance` / `balanceFrom` (only wallet-named fields, never a generic `balance`), and plain re-reads
  (`profile`, `refresh`, `settle`, `offline-cache`) no longer count as "newer than a payout mail".
- `src/api/client.js` / `territory.js`: `getJson(path, { fresh })` skips in-flight sharing for balance reads;
  `requestCache.forgetMatching` drops cached/in-flight profile reads after every coin change.
- `usePvpPostRun`: settles the wallet through the store and reports the store's balance as `balanceAfter`.
- `GamePage`, `ClubPanel`, `PaymentStatusPage`: all use `afterCoinChange` / `settle`; the two `applyDelta` guesses
  (purchase, club donate / create) are gone.

## 4. Tests

`src/state/coins.test.js` (+8) and `src/hooks/usePvpPostRun.coins.test.jsx` (4): PvP win from the payload updates the
store and the popup at once; payload without a balance re-reads (stale, then paid); a duplicate mail/event does not
double count; every read failing keeps the correct balance; a stale read written after the push no longer blocks the
payout mail; a loss is one read; a treasury `balance` is never taken as the wallet. Full suite: 1540 pass, eslint 0 errors.

## 5. Backend asks (not done, for Manoj)

1. Put `newBalance` (and `coinsEarned` / `payoutAmount`) in the PvP resolution: the `pvp-challenge-resolved` WebSocket
   payload and the run-submit response for the runner whose submit resolves the race.
2. Send the push **after commit** (`TransactionSynchronization.afterCommit` / `@TransactionalEventListener`), not from
   inside `resolveChallenge`; today a client can read before the payout exists.
3. Add `newBalance` to the run submit, daily claim, club create/donate, store purchase and mail-claim responses.
4. One consistent balance event, e.g. `/specific/{id}/wallet` = `{ newBalance, delta, reason, at }`, for payouts, refunds,
   admin and broadcast rewards.
5. A cheap `GET /v1/wallet` (balance only) so a retry does not need the whole territory profile.
6. Confirm for the record: the PvP payout is credited **synchronously** when the second run is submitted and committed
   (not delayed or async); the first finisher only learns about it from the push / mail.
