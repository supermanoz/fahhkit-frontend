# Profiles for new / legacy users: root causes, frontend fix, backend asks

Scope: (A) another player's profile shows only the avatar, the name and "Couldn't load this profile." for new
players with no XP; (B) accounts created on the original Fahh Kit site see neither the XP bar nor Fahhcoins in the
game HUD. I read the backend (`feature/territory-game`, read-only, nothing changed or run) and the whole frontend path.
No real user data or secrets were used or printed; the tests use mocked, made-up payloads.

Backend paths below are relative to `fahhkit/src/main/java/com/supermanoz/fahhkitsystem/`.

## 1. Root causes, ranked by likelihood

### 1. The profile endpoint throws a NullPointerException (HTTP 500) when a profile row exists with null area / parcel count. Explains A and B. Very likely.

- `service/serviceImpl/TerritoryServiceImpl.java:93-94`
  ```java
  response.setTotalAreaSqMeters(profile == null ? 0.0 : profile.getTotalAreaSqMeters());
  response.setParcelCount(profile == null ? 0 : profile.getParcelCount());
  ```
  `getTotalAreaSqMeters()` is a `Double` and `getParcelCount()` an `Integer`. In a ternary with a primitive
  (`0.0` / `0`) Java unboxes them, so a **null column value throws an NPE**. The `profile == null` guard only protects
  players with no row at all (those get defaults and work fine).
- Rows with null area/count are created by `service/serviceImpl/TerritoryXpServiceImpl.java:77-80`: `awardXp` builds
  `new TerritoryProfile()` and sets only `user`, `xp` and `level`. It runs on distance XP, flat XP (the daily claim) and
  PvP XP, so **any player whose first XP did not come from a territory claim gets a half-filled row**.
  (The other creator, `TerritoryConflictResolutionServiceImpl.java:223-232`, sets level 1 / xp 0 and area/count, so it is fine.)
- The columns are nullable with no default: `db/migration/V1_0__schema.sql:1026-1027`
  (`total_area_sq_meters double`, `parcel_count int`).
- The same `buildProfileResponse` serves **both** `GET /v1/territory/profile` (own, `TerritoryServiceImpl.java:67-72`)
  and `GET /v1/territory/profile/{userId}` (`:75-84`). So one bad row:
  - A: the other player's profile returns 500 and the app showed the bare "Couldn't load this profile."
  - B: the player's own profile returns 500, so level, XP and balance (they ride in that one response) never arrive:
    **no XP bar and no coin pill**.
- Why "legacy" players hit it first: they typically do something that awards XP (the daily claim, a training run) before
  they ever claim territory, which is exactly the path that writes the half-filled row. A brand-new player who has
  earned no XP has no row and works. I could not confirm this against a real database, so verify with the checklist in section 5.

### 2. Frontend: a failed profile read removed the XP bar, faked the balance and never retried. Turns cause 1 into the reported symptom. Certain (it is in the code).

Before this change (`git show HEAD:src/pages/GamePage.jsx`):

- `:5185` HUD XP bar and `:6958` Me-tab bar were wrapped in `profile?.level != null`. A failed read leaves `profile`
  null, so **both bars were not rendered at all**.
- `:5212` the coin pill showed `pvpHudCoins ?? fahhcoin ?? 0`, a made-up **0** when the balance was unknown (the
  balance only arrives through the same profile response).
- `refreshProfile()` swallowed the error, set `profileError`, and nothing retried (no backoff, no tap-to-retry on the HUD).
- `AthleteTerritoryProfilePanel.jsx:124` replaced the whole profile with one error line, so the player's avatar and name
  were all that remained.

### 3. The wallet row is created lazily; legacy users do not need a backfill to read 0. Not a cause by itself. Verified.

- `service/serviceImpl/FahhcoinWalletServiceImpl.java:28-34` (`getOrCreateWallet`) creates a 0 wallet on first credit/debit.
- The own-profile read already defaults a missing wallet: `TerritoryServiceImpl.java:70` (`.orElse(0L)`).
- `entity/User.java` has no old coins/wallet/xp/level column, so there is no second balance field the game could
  be reading as zero. Legacy Fahhcoins in another table: **not found in this branch**; ask Manoj to confirm nothing outside
  this schema holds old balances (section 4, ask 5).
- The signup bonus is paid only at creation (`AuthServiceImpl.java:143-149` for Google/Apple,
  `AthleteServiceImpl.java:87-88` for password signup), so legacy accounts created before it never got it.
  They show 0, which is correct, not a missing record.

### 4. Account linking: Google works, Apple private-relay does not. Real but separate.

- Google, same email: `AuthServiceImpl.java:111-127` first looks up by provider id, then by
  `findByEmailIgnoreCase(identity.email())`, and **links the existing account** (keeps the old user id and all its data)
  when the provider says the email is verified (`:120`, otherwise `EMAIL_NOT_VERIFIED`). Case is normalized; spaces are not trimmed.
- Apple with no email in the token goes straight to a **new empty account** (`:117-118`, placeholder
  `apple-<sub>@users.fahhkit.invalid`, `:133`). Apple "Hide My Email" (private relay) addresses never match the
  email the legacy account was created with either. Result: an old user signs in with Apple, gets a new empty
  account, and looks like they lost everything (no XP, 0 coins, and the signup bonus again).

### 5. Auth / roles: not a cause. Verified.

- `config/SecurityConfig.java:40-45`: only `ADMIN_AUTH_REQUIRED_URLS` needs a role; `/v1/territory/**` is
  `anyRequest().authenticated()`, so every user type (ATHLETE, VENDOR, CREATOR...) can call it. `UserTypeConstant`
  has no value a legacy account could be missing, and the game never reads JWT claims (`grep` for claims/roles/jwtDecode
  in `src/api`, `src/state`, `src/hooks`: none; the user type comes from `/user/find/logged-in`).
- Refresh / password login: `AuthServiceImpl.java:62-107` look users up by mobile number or email and the status
  `ACTIVE`; a legacy user in another status would get a normal login error, not a missing-HUD symptom.
- Frontend checks: no feature flag, rollout gate or profile-vs-logged-in-user-id comparison hides the bar or
  pill. `rolloutStatus` (`GamePage.jsx:781-802`) only gates run tracking and shows its own banner/modal; it does not
  touch these two widgets. The on-device profile cache
  (`src/utils/profileCache.js`) could hold an empty/odd profile; it is now normalized on read.

## 2. What changed in the frontend

- **`src/utils/normalizeProfile.js` (new): the one shared `normalizeProfile()`**, plus `normalizeProgress()`,
  `equippedHeroName()`, `profileDisplayName()`, `toNumber()`.
  - Level >= 1 (default 1), XP >= 0 (default 0), area 0, parcels 0, medals / cosmetics / showcased `[]`, no club,
    hero = the equipped real HERO item, else **Comet** (placeholder "Default Hero" counts as none).
  - Tolerates legacy shapes: string numbers (`"1,250"`), other casing (`Level`, `XP`), snake_case, a nested `wallet`.
  - **Wallet is the one exception**: an unknown balance stays `null` and is never turned into 0 (a generic `balance`
    field is ignored on purpose, since club responses use it for the treasury).
  - `0` is treated as a value, not as "missing".
- **All profile reads go through it**: `src/api/territory.js` (own and other-player profile), the on-device cache
  (`src/utils/profileCache.js`). Level display in the PvP rival cards (`PvpPanel.jsx`), club member / invite meta
  (`ClubPanel.jsx`) and the territory popup (`TerritoryPopup.jsx`) now default to level 1 instead of hiding the level.
- **Profile screen (`AthleteTerritoryProfilePanel.jsx`)**: on a failed read it renders the **full defaulted
  profile** (hero stage with Comet, XP bar at level 1 / 0 XP, stats at 0, no club) plus a small notice
  "Couldn't load all of this profile." with **Retry** (or "Needs internet..." offline). The reason is logged in dev.
- **HUD (`GamePage.jsx`)**:
  - The XP bar (HUD and Me tab) is always shown for a signed-in player, using level 1 / 0 XP when there is no data.
  - The coin pill shows a dash `—` when the balance is unknown (HUD and PvP header chip), never a made-up number.
  - A failed own-profile read shows a tap target "Couldn't load your progress, tap to retry" and **retries itself**
    after 2 s, 6 s, 15 s and 40 s, then refreshes the coin store from the profile as before. The failure reason is logged in dev.
- **Tests**:
  - `src/utils/normalizeProfile.test.js` (10): null/junk, null fields, 0 values, legacy shapes, no generic `balance`,
    clamping, hero default, helpers.
  - `e2e/legacy-hud.spec.js`: legacy-shaped profile (null level/xp, string balance `"250"`) -> bar at level 1, coins 250;
    failing profile (500) -> bar still shown, coins a dash, retry note, one tap recovers to the real numbers.

## 3. What I could not verify

- Whether a real legacy account has a half-filled `territory_profile` row: needs the database (query in section 4, ask 1).
- Whether Apple "Hide My Email" is what your affected users used. Ask which sign-in method they use.
- A password login for a legacy account was not exercised end to end; I read the code path only.

## 4. Backend asks for Manoj (not done; nothing in the backend was changed)

1. **Fix the NPE and backfill the half-filled rows.** In `TerritoryServiceImpl.buildProfileResponse` use null-safe
   getters (`profile.getTotalAreaSqMeters() == null ? 0.0 : ...`, same for `getParcelCount()`), and make
   `TerritoryXpServiceImpl.awardXp` set `totalAreaSqMeters = 0.0`, `parcelCount = 0`, `level = 1`, `xp = 0` when it creates
   a row. Backfill (idempotent, proposed only, **not run**):
   ```sql
   -- 1) fill the gaps in existing rows
   UPDATE territory_profile
      SET total_area_sq_meters = COALESCE(total_area_sq_meters, 0),
          parcel_count         = COALESCE(parcel_count, 0),
          level                = COALESCE(level, 1),
          xp                   = COALESCE(xp, 0)
    WHERE total_area_sq_meters IS NULL OR parcel_count IS NULL OR level IS NULL OR xp IS NULL;

   -- 2) a profile row for every real (non-bot) user that has none
   INSERT INTO territory_profile (id, user_id, total_area_sq_meters, parcel_count, level, xp, created_date, last_modified_date)
   SELECT UUID(), u.id, 0, 0, 1, 0, NOW(6), NOW(6)
     FROM `user` u
     LEFT JOIN territory_profile p ON p.user_id = u.id
    WHERE p.id IS NULL AND u.user_type <> 'BOT';

   -- 3) a 0 wallet for every real user that has none (the code creates it lazily; this just makes it explicit)
   INSERT INTO fahhcoin_wallet (id, user_id, balance, version, created_date, last_modified_date)
   SELECT UUID(), u.id, 0, 0, NOW(6), NOW(6)
     FROM `user` u
     LEFT JOIN fahhcoin_wallet w ON w.user_id = u.id
    WHERE w.id IS NULL AND u.user_type <> 'BOT';
   ```
   Then make the columns safe: `ALTER TABLE territory_profile MODIFY total_area_sq_meters double NOT NULL DEFAULT 0, MODIFY parcel_count int NOT NULL DEFAULT 0, MODIFY level int NOT NULL DEFAULT 1, MODIFY xp bigint NOT NULL DEFAULT 0;`
   (check the exact audit-column names in the real schema before running). Verification, before and after:
   ```sql
   SELECT COUNT(*) AS broken_profiles FROM territory_profile
    WHERE total_area_sq_meters IS NULL OR parcel_count IS NULL OR level IS NULL OR xp IS NULL;   -- expect 0
   SELECT COUNT(*) AS users_without_profile FROM `user` u LEFT JOIN territory_profile p ON p.user_id = u.id
    WHERE p.id IS NULL AND u.user_type <> 'BOT';                                                   -- expect 0
   SELECT COUNT(*) AS users_without_wallet FROM `user` u LEFT JOIN fahhcoin_wallet w ON w.user_id = u.id
    WHERE w.id IS NULL AND u.user_type <> 'BOT';                                                   -- expect 0
   ```
2. **Return defaults, never an error, for a user without progress** (already true for "no row", broken for "null
   columns", see ask 1), and for another player's profile return the same defaults. Reserve 4xx/5xx for real failures.
3. **One consistent profile payload shape**: always send `level`, `xp`, `totalAreaSqMeters`, `parcelCount` as numbers (never
   null), lists as `[]` (never null), `clubName` / `clubRole` as null when absent, and `fahhcoinBalance` as a number on
   the own profile and `null` on other players'. Keep the field names exactly as in `TerritoryProfileResponse`.
4. **Account linking with Google / Apple for an existing email**:
   - Google already links by email (case-insensitive) when the email is verified. Also `trim()` the email.
   - Apple: for a token with no email or a private-relay address, do not silently create a new account if the device has a
     way to link. Offer "link to an existing account" (sign in with the password once, then store the Apple `sub` on that
     user), or let Support merge by user id. Today an Apple user whose relay email does not match gets a fresh empty
     account and a second signup bonus.
   - Add a unique constraint on `(auth_provider, provider_user_id)` if not already present.
5. **Confirm that no old coins/wallet table or column exists outside this schema** (the original Fahh Kit site's
   database) that legacy users' Fahhcoins might live in. If one does, migrate those balances into `fahhcoin_wallet`
   with one `FahhcoinTransaction` per user (type e.g. `MIGRATION`) so the audit trail stays balanced.
6. **A cheap balance endpoint** (`GET /v1/wallet` -> `{ balance }`) so a wallet read does not depend on the heavy
   profile response (it would have kept the coin pill alive even while the profile 500'd).

## 5. Checklist: verify with one legacy test account

1. In the database, for that user's id: does a `territory_profile` row exist, and are `total_area_sq_meters` /
   `parcel_count` null? Is there a `fahhcoin_wallet` row?
2. Call `GET /v1/territory/profile` with that account's token. Expected before the backend fix: 500 if a null column
   exists; after: 200 with level 1, xp 0, `fahhcoinBalance` as a number.
3. Call `GET /v1/territory/profile/<that user id>` as another player: same expectation.
4. Open the game as that user: the XP bar is visible at level 1 (or the real level) and the coin pill shows a number or `—`
   (never a fake 0). If the request fails you should see "Couldn't load your progress, tap to retry" and it should
   recover by itself when the server comes back.
5. Open that user's profile from the Leaderboard on another account: the full profile renders (Comet, level, stats);
   if the server fails you get the full defaulted profile plus a "Couldn't load all of this profile." notice with Retry.
6. Sign in with Google using the same email: the id and data must be the same account. Sign in with Apple: check which
   email the token carries (real, relay or none) and whether a new account appears.
7. Run the verification queries from ask 1 and confirm all three counts are 0.
