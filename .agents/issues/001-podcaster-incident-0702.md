---
key: podcaster-morning-failure-2026-07-02
key: podcaster-recurring-failure-2026-07-04
type: bug
created: 2026-07-02
modified: 2026-07-04
status: fix-applied
---

# Podcaster cron failure — multi-root-cause incident

## Summary
Morning podcast (`tldl-local-podcaster`) stopped producing playable audio. Multiple root causes stacked across multiple fixes.

---

## Root Causes Found

### 1. `podcastConfig.time` type mismatch (FIXED 2026-07-02)
- **Symptom**: Cron log showed `Found 0 user(s) scheduled for this hour` every hour
- **Root**: Firestore stored `"07:00"` **string** but `podcaster.ts` queries with `== currentHourUTC` **number** (0-23)
- **Fix**: Updated Firestore `users/{uid}` → `podcastConfig.time: 23` (number, UTC), `timezone: "Asia/Tokyo"`

### 2. Firestore user doc ID is UUID (FIXED 2026-07-02)
- **Symptom**: `--user agektmr` returned `User not found`
- **Root**: Firestore doc ID is `7e8d7b3c-f681-402e-80f7-d50e357e28de`, not `agektmr`
- **Fix**: Use `--user 7e8d7b3c-f681-402e-80f7-d50e357e28de` for manual testing

### 3. Node v22 GCP API failure (FIXED 2026-07-02)
- **Symptom**: `Premature close` on Firestore / GCS calls; episodes had empty `audioUrl`
- **Root**: System default node was `~/.local/bin/node` → `~/.hermes/node/bin/node` (v22.23.0)
- **Fix**: Re-symlinked `~/.local/bin/node` → mise v24 (`~/.local/share/mise/installs/node/24.18.0/bin/node`)

### 4. Cross-project GCS bucket denial (FIXED 2026-07-02)
- **Symptom**: GCS upload returned `403 storage.objects.create denied`; `audioUrl` stored as `""`
- **Root**: `tldl-podcasts` bucket lives in `tldl-app` project, but SA `tldl-server@tldl-brain` had no cross-project write
- **Fix**: Created `gs://tldl-brain-podcasts` in `tldl-brain` project, updated code constant

### 5. `GOOGLE_APPLICATION_CREDENTIALS` in cron script interfered with ADC impersonation (FIXED 2026-07-04)
- **Symptom**: Cron log showed `Script timed out after 120s`; or `Premature close` on Firestore/GCS calls
- **Root**: `~/.hermes/scripts/tldl-local-podcaster.sh` had `export GOOGLE_APPLICATION_CREDENTIALS="/Users/pinoko/Development/tldl-brain/tldl-server-sa.json"` — but the file was deleted during Issue #4 fix. The env var pointed to a non-existent file, which broke GCP auth entirely. This OVERRODE the `.env` comment that says "ADC impersonation handles auth — no GOOGLE_APPLICATION_CREDENTIALS needed".
- **Fix**: Removed the `export GOOGLE_APPLICATION_CREDENTIALS=...` line from `tldl-local-podcaster.sh`, restoring ADC impersonation via the pre-existing `gcloud auth application-default login --impersonate-service-account tldl-server@tldl-brain.iam.gserviceaccount.com`.
- **Lesson**: Local SA key files and ADC impersonation are mutually exclusive. When switching to ADC, verify ALL callers (`.env`, scripts, cron env) stop pointing at the deleted key.

---

## Files Changed

| File | Change | Date |
|------|--------|------|
| `packages/shared/src/constants.ts` | `GCS_BUCKET = 'tldl-brain-podcasts'` | 2026-07-02 |
| `packages/shared/src/constants.test.ts` | Updated test assertion for new bucket name | 2026-07-02 |
| `.env` | Removed `GOOGLE_APPLICATION_CREDENTIALS`; now uses ADC + impersonation | 2026-07-02 |
| `~/.local/bin/node` | Symlinked to mise Node v24 | 2026-07-02 |
| `~/.hermes/scripts/tldl-local-podcaster.sh` | Hardcoded mise Node v24 path | 2026-07-02 |
| `~/.hermes/scripts/tldl-local-rss-fetcher.sh` | Hardcoded mise Node v24 path | 2026-07-02 |
| `~/.hermes/scripts/tldl-local-summarizer.sh` | Created with mise Node v24 path | 2026-06-30 |
| `~/.hermes/scripts/tldl-local-podcaster.sh` | **Removed `GOOGLE_APPLICATION_CREDENTIALS`** so ADC impersonation works | 2026-07-04 |

---

## Environment Changes

### Bucket created
```
gs://tldl-brain-podcasts/  (tldl-brain project, us-central1)
- allUsers: Storage Object Viewer (public read for podcast distribution)
- tldl-server@tldl-brain.iam.gserviceaccount.com: Storage Object Admin
```

### ADC impersonation setup (local dev)
- `gcloud auth application-default login --impersonate-service-account tldl-server@tldl-brain.iam.gserviceaccount.com`
- No more local SA key file needed (the `tldl-server-sa.json` referenced by the script was already deleted prior to this incident)

---

## Verification

- [x] Podcast generated on 2026-07-02 morning (Sensei confirmed)
- [x] Cron script `GOOGLE_APPLICATION_CREDENTIALS` removed (2026-07-04)
- [ ] Next auto-run produces non-empty `audioUrl` (pending — cron runs hourly)

---

## Follow-up Work

1. ~~Add Firestore index~~ for `dailyDigests` `userId+date+createdAt` composite query — DONE 2026-06-29
2. **Align `audioGcsPath` generation** — `uploadAudio()` uses timestamp suffix but `podcaster.ts` saves `audioGcsPath` without timestamp; these diverge
3. Consider migrating legacy `dailyDigests` records from `tldl-podcasts` to `tldl-brain-podcasts` if needed
