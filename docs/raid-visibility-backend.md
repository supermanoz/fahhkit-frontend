# Boss raid visibility: two backend gaps

The app shows a raid while `GET /v1/raid/current` returns it, then for 24 h after it closes.
Checked against `feature/territory-game` (raid start/end window). The app works without these
changes, with the limits below.

1. **Add `defeatedAt` to `/v1/raid/latest`.**
   Today the app makes an extra `GET /v1/event/{id}` to read `raidDefeatedAt`.
   If that read fails, a beaten raid is not shown until it succeeds.

2. **Keep returning a timed-out raid from `/v1/raid/latest` for 24 h** (`raidEndsAt >= now - 24h`).
   Today it is dropped as soon as it ends, so only a phone that saw the raid while it was open can
   show its results. A fresh install or another phone shows nothing.

Optional: a `serverTime` field on both raid responses, so the 24 h does not depend on the phone clock.
