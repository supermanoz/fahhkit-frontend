# Boss raid: backend changes needed

Written after reading the backend (`~/IdeaProjects/fahhkit`) against what the
frontend (Raid Manager + the in-game chip) actually sends and expects. No code
was changed to produce this file. There are **3 blockers** and 3 small gaps.

| #   | What                                       | Effect today                                      | Size                  |
| --- | ------------------------------------------ | ------------------------------------------------- | --------------------- |
| 1   | `Event.currentScore` is inserted as NULL   | **Creating a raid fails** (the SQL error you saw) | 1 line                |
| 2   | `GET /v1/raid/latest` does not exist       | **The chip never shows**, for any raid            | small endpoint        |
| 3   | No way to upload a boss portrait           | Only a plain URL field                            | 1 endpoint + 1 helper |
| 4   | `POST /v1/boss/find` hides inactive bosses | A deactivated boss vanishes from the manager      | tiny                  |
| 5   | `endsAt` has no time zone                  | Wrong end time if admin and player differ         | doc / tiny            |
| 6   | Event create already accepts `bossId`      | Nothing to change (frontend can use it)           | none                  |

---

## 1. Creating a raid fails: `Column 'current_score' cannot be null`

**Cause.** `V1_0__schema.sql:372` is `current_score double NOT NULL DEFAULT 0`,
but `entity/Event.java:45` is `private Double currentScore;` with no initial
value. `EventServiceImpl.createEvent` does `new Event()` + `BeanUtils.copyProperties`
and never sets it, so Hibernate writes an explicit `NULL`, which overrides the
column default. (Everything that _reads_ it is null-safe, which is why it went
unnoticed; only the INSERT breaks.) Only create is affected; existing rows are fine.

**Change.**

```java
// entity/Event.java
private Double currentScore = 0.0;
```

and, belt and braces, in `EventServiceImpl.createEvent` right after `new Event()`:

```java
event.setCurrentScore(0.0);
```

`EventCreateRequest` has no `currentScore`, so a client cannot set it.
No migration needed (column and default are already correct).

**Test.** Create a RAID event with `targetScore` and no `currentScore`: it saves
with `currentScore == 0.0`. Create a non-RAID event: also saves (it hits the
same NOT NULL column - this bug hits **every** new event, not only raids).

---

## 2. `GET /v1/raid/latest` is missing (this is why the chip does not show)

**Cause.** The frontend calls `GET /v1/raid/latest` (`src/api/raid.js`). The
backend only has `GET /v1/raid/current` (`RaidController`). So the call returns
an error, the app treats "no raid" as the answer, and the chip stays hidden
even for a correctly published raid. The two also differ in meaning:

|            | `/v1/raid/current` (exists)                                                                  | `/v1/raid/latest` (needed)                                           |
| ---------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Which raid | live only (`findLiveRaids`: PUBLISHED, not defeated, date not past)                          | live one; else the last one that ended or was defeated within 7 days |
| Fields     | eventId, name, boss, targetScore, currentScore, endsAt, defeated, iAmRegistered, iHaveFought | **same + `myDamage`, `hasPendingRewardChoice`**                      |

The frontend needs the second shape: after a boss falls or time runs out, a
player who fought must still see "Fought ✓", their damage, the defeat popup and
the reward picker for 7 days.

**Change.** New `GET /v1/raid/latest` in `RaidController` (keep `/current`
untouched). Same auth as `/current` (any signed-in player). Choose the event:

1. the newest live raid (existing `findLiveRaids`), else
2. the newest PUBLISHED RAID whose `raidDefeatedAt` or `date` is within the last
   7 days. (Show an ended raid only if that is acceptable to every player; the
   frontend itself hides an ended raid the player never fought.)
3. else return `null` (HTTP 200, empty `data`).

Response = `RaidCurrentResponse` plus:

- `myDamage` (Double): the caller's damage in that raid (0 if none) - the same
  number `GET /v1/event/{id}/leaderboard/me` reports.
- `hasPendingRewardChoice` (Boolean): true when the caller has a choice group
  they can still pick from (what `GET /v1/event/{id}/raid-rewards/my-choices`
  would list as open) - false otherwise, false for a boss not yet defeated.
- Keep `@JsonProperty("iAmRegistered")` / `("iHaveFought")` on the booleans
  (already done in `RaidCurrentResponse`; copy the pattern for any new `i...` field).

`defeated` stays `raidDefeatedAt != null`. `endsAt` stays the event `date`.

**Test.** No raid -> null. Draft raid -> null. Live raid -> returned. Defeated
yesterday, caller fought -> returned with `defeated:true`, `myDamage`, and
`hasPendingRewardChoice` true if a group is open. Defeated 8 days ago -> null.

_(Cheaper stop-gap if you want the chip today: add `/latest` as an alias that
returns the `/current` data with `myDamage: 0`, `hasPendingRewardChoice: false`.
The chip, raid screen and fight work; defeat popup and reward picker do not
until the real fields exist.)_

---

## 3. Boss portrait upload

The portrait is a URL string today: `Boss.portraitUrl` (`BossCreateRequest`,
`BossUpdateRequest`). There is no file endpoint, so the admin must host the
picture elsewhere. Events already have the pattern to copy
(`POST /v1/event/{id}/upload-image`, `FileStorageUtils.uploadEventImage`).

**Change (backend).**

1. `FileStorageUtils`:
   ```java
   public String uploadBossImage(MultipartFile image, String fileName) throws IOException, BusinessException {
       return this.storeImageFile(image, fileName, PROFILE_FILE_PATH);
   }
   ```
   (`storeImageFile` already validates type, writes local or S3, and returns the
   relative path like `upload/...` that `resolveFileUrl` on the frontend expands.)
2. `controller/request/BossImageUploadRequest.java`: `@NotNull MultipartFile image`.
3. `BossController`:
   ```java
   @PostMapping(value = "/admin/{bossId}/upload-portrait",
           produces = MediaType.APPLICATION_JSON_VALUE,
           consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
   public GeneralResponse<BossResponse> uploadPortrait(@PathVariable String bossId,
           @Valid @ModelAttribute BossImageUploadRequest request) throws BusinessException, IOException {
       return new GeneralResponse<>(HttpStatus.OK.value(), bossService.uploadPortrait(bossId, request));
   }
   ```
4. `BossServiceImpl.uploadPortrait`: `findBossById`; if the boss already has a
   locally stored portrait, reuse its file name (as `uploadEventImage` does with
   `extractFileNameFromPreSignedURL`) so a replace overwrites instead of
   leaking files; if the old value is an external `http(s)` URL, upload as new;
   set `portraitUrl`; save; return `toResponse`.

No security change: `/v1/boss/admin/**` is already in
`fks.moderator.auth.required`, so the new path is admin/moderator only.
Upload limit is already 25 MB per file (`application.properties`). Suggest also
rejecting files over about 2 MB for a portrait, with a clear error.
`portraitUrl` stays as is, so existing bosses and URL-only use keep working.

**Test.** Moderator uploads a PNG -> `portraitUrl` is set and the file is
served. Non-image -> the existing invalid-image-type error. Unknown boss ->
`BOSS_NON_EXISTENT`. A regular player -> 403.

**Frontend, once this exists (small, I will do it on your go).** In the Boss
section: a file input with preview, uploaded after create/save (create the boss,
then call the new endpoint with the new id), the URL field kept as an optional
alternative. Needs: `uploadBossPortrait(bossId, file)` in `api/raidAdmin.js`,
the input and preview in `RaidManagerPage.jsx`, and tests.

---

## 4. `POST /v1/boss/find` hides inactive bosses

`BossServiceImpl.findBosses` filters `active = true`. The Raid Manager lists
bosses with that call, so after "Active" is unticked the boss disappears from
the list and can never be re-activated or edited there.

**Change.** Either add `includeInactive` to the find request (admin/moderator
only), or add `POST /v1/boss/admin/find` (already moderator-protected by
`/v1/boss/admin/**`) that returns all. The player-facing paths must keep
returning active only. Frontend then switches the manager to the new call.

---

## 5. Time zone of `endsAt` / event `date`

`RaidCurrentResponse.endsAt` and the event `date` are `LocalDateTime` (no
offset); Jackson uses `Asia/Kathmandu` (`spring.jackson.time-zone`). The
frontend parses `2026-12-20T10:00:00` in the _device's_ zone. For players and
admins in Nepal this is right; elsewhere the end time shifts. Either keep it as
a documented "Nepal time" rule, or serialize with an offset
(`2026-12-20T10:00:00+05:45`). Not a blocker today.

## 6. Already fine (no change)

- `POST /v1/event/save` already accepts `bossId` and `targetScore`
  (`EventCreateRequest`), so the Raid Manager can send the boss at create time
  instead of a second update call. Frontend-only tweak.
- Raid rewards, leaderboard (`/v1/event/{id}/leaderboard/top|me`) and
  `/v1/boss/admin/**` / `/v1/event/*/raid-rewards/set` security entries exist
  and match what the frontend calls.
- `GET /v1/event/{id}` is public and returns `boss`, `currentScore`,
  `targetScore`, `raidDefeatedAt`.

## Order to do it

1. **#1** (one line) - unblocks creating any event.
2. **#2** - the chip appears. Until then nothing on the player side works.
3. **#3** and **#4** - convenience; tell me when #3 is deployed and I add the
   upload button.
