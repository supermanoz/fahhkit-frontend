# Club member profile: "Couldn't load", history card, Invite + Kick together

Frontend only; the backend (`feature/territory-game`) was read, not changed.

## 1. Which call fails, and why

The profile screen makes **one** real request: `GET /v1/territory/profile/{userId}`. The id is right (the roster's
`ClubMembershipResponse.userId`) and the path exists (`TerritoryController`). The history card made two more:
`POST /v1/territory/history/find` (**does not exist** on the backend: the only events endpoint is
`POST /v1/territory/event/find`, the caller's own) and, after that failed, the same profile GET again as a fallback.

So both messages in the screenshot ("Couldn't load all of this profile", "Couldn't load territory history") come from
**the one profile request failing**. The most likely reason is the server-side NPE described in
`docs/profile-legacy-users-report.md` (`TerritoryServiceImpl.java:93-94` unboxes a null `totalAreaSqMeters` /
`parcelCount` on a half-filled `territory_profile` row, so the endpoint answers 500). I could not reach a live server to
confirm the status for your account. In dev builds the panel now logs
`[profile] GET /v1/territory/profile/<id> failed: status=… errorCode=… message` so the exact status shows in the console.

Why both buttons showed: the panel showed **Invite** whenever the loaded profile had no `clubName`. After the failed
read the fallback profile has no club, so a player who is _in my club_ looked like a non-member. Kick came from the
roster, independently. Nothing connected the two.

`GET /v1/user/{id}/details` was **not** used: it returns the full private user record (email, mobile number, emergency
contact, citizenship image URLs) to any authenticated caller, and the name / nickname / picture / level we need already
arrive with the roster entry. See backend ask 3.

## 2. What changed

- **Failure handling** (`AthleteTerritoryProfilePanel.jsx`): one shared `LoadFailed` card ("Couldn't load all of this
  profile." + Retry, or "Needs internet…" offline) only when the request actually failed. The rest of the screen still
  renders with what we know: name, **level** (roster) and **area** (leaderboard) are passed in as `knownLevel` /
  `knownAreaSqMeters`, everything else uses the safe defaults. Retry re-fetches only the profile.
- **History card** (`useTerritoryHistory.js`): for **another player** it is derived from the parcels in their profile
  response and makes **no** events/history call (so no second failing request, and the "Show on map" territory view still
  works). Hidden when the profile failed (the error card already says so). On your own profile it is unchanged.
- **Buttons** (`src/utils/clubPermissions.js`, used by `ClubPanel` and the panel):
  - Invite: leader/officer only, never yourself, never a clubmate (roster role) or anyone with a club, and never while
    their club is unknown (failed read).
  - Kick: only for my clubmates, leader kicks anyone but the leader, an officer kicks plain members only, never yourself.
  - The two can't both show (clubmates never get Invite).
- Shared styles only: `LoadFailed`, `GameButton`, `.th-card`; the card's text colours are fixed for the light profile surface.

## 3. Tests

- `src/utils/clubPermissions.test.js` (5), `src/components/AthleteTerritoryProfilePanel.test.jsx` (11), updated
  `TerritoryHistory.test.jsx` (other player = derived, no events call).
- `e2e/clubmate-profile.spec.js` (6, web, 390x844): leader, officer, plain member, 0 parcels, failed profile (partial data +
  Retry), offline. Screenshots: `screenshots/clubmate-profile/`.
- Not run: native iOS / Android builds (they use the same web layer; no native build was made).

## 4. Backend asks for Manoj

1. Fix the profile NPE and backfill half-filled rows (`docs/profile-legacy-users-report.md`, ask 1): this is the likely
   reason the request fails for some players.
2. **An endpoint for a player's territory events by userId** (e.g. `POST /v1/territory/event/find` with an optional
   `userId`, public fields only: date, area, mode, outline, `currentlyHeld`). Until then other players' history is derived
   from their current parcels.
3. **Privacy:** `GET /v1/user/{id}/details` returns email, mobile number, emergency contact and citizenship image URLs for any
   user to any logged-in caller. Restrict it (own record / admin) and add a small public one (name, nickname, picture, level).
4. Optionally include the viewed player's club id and role in `TerritoryProfileResponse` so Invite/Kick need no roster hint.
