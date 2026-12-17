# Report / Block / 13+ — backend changes needed

The frontend (src/api/ugc.js, src/utils/blockedUsers.js, src/components/ReportBlock.jsx)
is built and working against these contracts. Nothing here exists server-side yet.
Until it does: a **block** still hides the player's chat on that phone (local list); a
**report** fails and the sheet offers "Email us" to the support address instead.

## 1. Report content

`POST /v1/report`

```json
{
  "targetType": "USER | PHOTO | CHAT_MESSAGE",
  "targetId": 123, // player id (USER/PHOTO) or chat message id
  "reportedUserId": 123,
  "reason": "HARASSMENT | HATE | SEXUAL | SPAM | IMPERSONATION | CHEATING | OTHER",
  "details": "optional, max 500 chars"
}
```

- 200/201 on success; 401 unauthenticated; 400 bad input; 429 rate limit.
- Store reporter, target, reason, snapshot of the message text / nickname / photo URL at report time.
- Moderator queue (can extend the existing FraudFlag review UI): review, remove content, reset nickname/photo, mute, lock account (`/v1/user/lock` exists).
- Apple 1.2 expects action on reports within 24h - set up an alert for new reports.
- The in-app "Report player" sends targetType `USER` and covers the nickname AND the profile photo (the reviewer sees both). `PHOTO` is reserved if a per-photo button is added later.

## 2. Block players

- `POST /v1/user/block/{userId}` - idempotent, 204.
- `DELETE /v1/user/block/{userId}` - idempotent, 204.
- `GET /v1/user/blocks` - `[{ userId, nickname, blockedAt }]` (the app calls it after login: `utils/syncBlocks.js` replaces confirmed local blocks with this list and re-sends blocks the server never confirmed; unblock is server-first).
- Server side, for a blocked pair: drop their messages from `GET /v1/club-chat/messages` and the STOMP club-chat topic for the blocker; hide them from the blocker's leaderboard / nearby / challenge lists; refuse invites and PvP challenges between them.
- Block must not be undone by logout; delete rows when either account is deleted.

## 3. Minimum age 13

The app now enforces 13+ at sign-up (`GAME_MIN_AGE`). The backend still has `@MinimumAge(10)` on
`AthleteSignupRequest` - raise it to 13, and apply the same check to Google/Apple first sign-in
if they collect a birth date. Decide what to do with existing accounts under 13.

## 4. Account deletion (verify, already called by the app)

`DELETE /v1/user/me` must delete/anonymise: profile, nickname, photo file, runs + GPS points,
territory, club membership + chat messages, device tokens, purchases (keep legal payment records),
and revoke Apple/Google links. Confirm it also removes the profile photo file from storage.

## 5. Privacy / ops

- Retention for GPS points and server logs should match the Privacy Policy ("while your account is active; deleted or anonymised on account deletion").
- Apple Sign in: for "Hide My Email" users the stored email is a relay address; make sure transactional email works through Apple's private relay.
