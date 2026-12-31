# Large run uploads stuck on "Waiting for internet"

Status: frontend changes done (not committed). Backend changes below still needed.

## Symptom

A 32.73 km / 7 h 44 m run (~28k GPS points) never uploads. The Pending runs row says
"Waiting for internet" while the connection is fine. Shorter runs upload normally.

## Cause (frontend)

1. **Every failure without an HTTP answer was treated as "offline".** `api/client.js` turned
   any fetch failure into `ApiError(status 0)`: a real offline state, our own 45 s timeout,
   and a response the WebView hides (nginx's CORS-less 413 for a too-large body).
   `utils/runSync.js` treated `status 0` as offline: no attempt counted, no backoff,
   `nextAttemptAt = 0`. So the run was re-sent on every app foreground / connectivity change,
   forever.
2. **The label was fixed text.** `PendingRunsList.jsx` showed "Waiting for internet" for every
   `waiting` run, whatever the error (5xx, 429, 401/403, timeout).
3. **The request is big.** The 28k points were evenly thinned to 20,000, ~190 bytes each of JSON
   (full float precision + an unused `heading` field) → **~2.6–3.8 MB**. A 1 h run is ~650 KB.
4. **A timed-out upload was sent again** to the fallback API host before giving up.
5. "Sync now" did nothing when the app thought it was offline, and never skipped a backoff wait.

Most likely server-side trigger (to confirm with the new debug log): nginx
`client_max_body_size` (default 1 MB) → 413 without CORS headers → seen by the app as a network
error. Or the 45 s timeout on a slow mobile uplink.

## Frontend changes

| Area              | File                                                                       | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Smaller body      | `src/utils/runPayloadCompact.js` (new)                                     | At send time: keep only backend point fields (`lat`, `lng`, `timestamp`, `accuracy`, `speed`, `elevation`), drop nulls, round lat/lng to 6 decimals, accuracy/elevation to 0.1, speed to 0.01. Runs over 700 KB: Douglas–Peucker thinning of straight stretches (turns, first/last kept, max 15 s / 50 m between kept points), in 500-point windows so it never freezes the phone. **Distance guard:** a thinned track is used only if its length stays within 0.5 % of the full one; otherwise every point is sent (rounded only). Format unchanged; the stored outbox copy is never modified. |
| Timeout + logging | `src/api/runs.js`                                                          | Run uploads time out after 60 s + 1 s per 50 KB, max 120 s. No resend to the fallback host after a timeout. One debug-log line per attempt: `upload #n OK/FAIL status= kind= <KB> pts in->out [tol] [guard:kept-all] <ms>/<timeout>s`. A failure while online is checked with the connectivity probe → `offline` or `network`. Gzip body behind `VITE_RUN_GZIP=true` (off).                                                                                                                                                                                                                     |
| Error types       | `src/api/client.js`                                                        | `ApiError.kind`: `http`, `timeout`, `offline`, `network`. Per-request `timeoutMs`. New `postJsonBody()` for a pre-serialised body.                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Retry rules       | `src/utils/runSync.js`                                                     | Really offline → wait, no penalty (as before). 401/403 → unchanged. Timeout, failure while online, 5xx/408/425/429 → backoff 5 s, 10 s; **after 3 tries → `failed` + `stuck: true`**, kept on the phone, later runs continue. Last 5 attempts saved on the record (`attemptLog`). `flushOutbox({ force })` skips the backoff wait.                                                                                                                                                                                                                                                              |
| Labels            | `src/utils/runUploadStatus.js` (new), `src/components/PendingRunsList.jsx` | Chip: "Waiting for internet" only when really offline; else "Retrying", "Waiting for sign-in", "Upload stopped", "Couldn't upload". Reason line under the row, e.g. `Server error 503 · 3.6 MB · try 1/3`, `Timeout after 120 s`, `Connection failed · 2.0 MB`, `Rejected (400 RUN_TOO_OLD): …`.                                                                                                                                                                                                                                                                                                |
| Keep the run      | `src/utils/runDataExport.js` (new), `PendingRunsList.jsx`                  | Failed / stuck popup: Retry, **Copy run data**, **Send to support** (share sheet with a `.json` file on the phone; a download on the website), Delete. The file contains the full stored payload, summary, error and attempt log.                                                                                                                                                                                                                                                                                                                                                               |
| Sync now          | `src/hooks/useRunSync.js`, `src/pages/GamePage.jsx`                        | Re-probes the connection and skips the backoff wait.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Style             | `src/components/OfflineRuns.css`                                           | `.pending-run-reason` (12 px).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

Tests: `runPayloadCompact.test.js`, `runUploadStatus.test.js` (new); `runSync.test.js`,
`runs.test.js`, `PendingRunsList.test.jsx` (updated). The full suite has 11 failures outside
this change (`ColorShelf.test.jsx` ×10, the `RankBadge.css` 10 px font-size check).

### Effect on distance / pace / territory

The server recomputes distance and pace from the points (`docs/offline-runs-backend.md:51`).
Thinning a jittery GPS track would shorten it, so the distance guard keeps every point whenever
thinning would cost more than 0.5 % of the length. Rounding (~5 cm) and dropping `heading` have
no measurable effect. Loop / territory area is unchanged.

Simulated 28k-point run:

| Track                      | Before  | After                     | Distance         |
| -------------------------- | ------- | ------------------------- | ---------------- |
| Clean GPS                  | 2.61 MB | 0.21 MB (thinned)         | 32.82 → 32.80 km |
| Typical phone (slow drift) | 2.61 MB | 2.04 MB (all points kept) | unchanged        |
| Jittery GPS                | 2.61 MB | 2.04 MB (all points kept) | unchanged        |

Real runs will mostly be ~2 MB, so the backend changes below are what actually lets long runs
through.

### Behaviour changes

- 5xx / 429 used to retry forever with backoff; now they stop after 3 tries (Retry resets the count).
- A stuck run no longer blocks the runs queued after it.
- Runs that already exceed 20,000 points are still evenly thinned to 20,000 first
  (`thinPoints` in `runPayload.js`, unchanged).

## Update: 30 km uploads (supersedes the table and sizes above where they differ)

- Gzip is now on for bodies over 32 KB. A 400 / 415 / 413 answer, or a request that just
  fails (CORS preflight), is retried once as plain JSON; if that works, gzip stays off until
  restart. `VITE_RUN_GZIP` is gone.
- The outbox keeps every point. Thinning happens only when sending, and a track still over
  700 KB is thinned anyway, **even past the 0.5 % distance guard**, so the server's distance
  and pace can come out lower than the phone's. The log line says `forced loss<N>%`.
- A readable 413 is retried up to twice with about half the points.
- Timeout: 60 s + 1 s per 6 KB, max 180 s.

## Backend changes needed

1. **Required: raise the proxy body limit** for run uploads (nginx default is 1 MB):
   ```nginx
   location /v1/run { client_max_body_size 10m; }
   ```
2. **Required: CORS headers on error responses**, so the app sees the real 413 / 502 instead of
   "no connection":
   ```nginx
   add_header Access-Control-Allow-Origin $http_origin always;
   add_header Access-Control-Allow-Credentials true always;
   ```
3. **Recommended: proxy timeouts at least as long as the app's** (up to 180 s):
   ```nginx
   client_body_timeout 180s;
   proxy_read_timeout 180s;
   proxy_send_timeout 180s;
   ```
4. **Check Spring/Tomcat:** no JSON body limit today (per `docs/offline-backend.md`); only look at
   `server.tomcat.max-swallow-size` if 413s continue after step 1.
5. **Recommended: accept gzip request bodies** (a filter that inflates
   `Content-Encoding: gzip`) and add `Content-Encoding` to the CORS allowed headers. Until
   then every large upload costs one refused gzip request before the plain one.
6. **Optional: send the reject reason as player-readable text** in the score breakdown
   `message` (shown for `CHEAT_DETECTED`) and in `pvpResult.invalidMessage`.

## Not done

- No chunked upload: `POST /v1/run/batch` sends several runs, not pieces of one run, and
  splitting a run into several runs would break loop / territory scoring.

## How to confirm on a phone

Install a build with these changes, open Pending runs and tap **Sync now**. Then read the debug
log `upload` lines:

- `kind=network` at ~2 MB with the internet up → proxy body limit (backend steps 1–2).
- `kind=timeout` → slow uplink or proxy timeout (backend step 3).
- `status=413` (after backend step 2) → step 1 not applied yet.
- `OK 200` → fixed.
