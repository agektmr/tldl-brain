---
key: podcaster-morning-failure-2026-07-02
type: bug
created: 2026-07-02
modified: 2026-07-02
status: active
---

# Podcaster morning failure — multi-root-cause incident

## Summary
Morning podcast (`tldl-local-podcaster`) stopped producing playable audio. Multiple root causes stacked: Firestore type mismatch, wrong user ID lookup, Node v22 GCP failure, and cross-project GCS bucket denial.

---

## Root Causes Found

### 1. `podcastConfig.time` type mismatch (PRIMARY)
- **Symptom**: Cron log showed `Found 0 user(s) scheduled for this hour` every hour
- **Root**: Firestore stored `"07:00"` **string** but `podcaster.ts` queries with `== currentHourUTC` **number** (0-23)
- **Fix**: Updated Firestore `users/{uid}` → `podcastConfig.time: 23` (number, UTC), `timezone: "Asia/Tokyo"`

### 2. Firestore user doc ID is UUID
- **Symptom**: `--user agektmr` returned `User not found`
- **Root**: Firestore doc ID is `7e8d7b3c-f681-402e-80f7-d50e357e28de`, not `agektmr`
- **Fix**: Use `--user 7e8d7b3c-f681-402e-80f7-d50e357e28de` for manual testing

### 3. Node v22 GCP API failure
- **Symptom**: `Premature close` on Firestore / GCS calls; episodes had empty `audioUrl`
- **Root**: System default node was `~/.local/bin/node` → `~/.hermes/node/bin/node` (v22.23.0)
- **Fix**: Re-symlinked `~/.local/bin/node` → mise v24 (`~/.local/share/mise/installs/node/24.18.0/bin/node`)

### 4. Cross-project GCS bucket denial
- **Symptom**: GCS upload returned `403 storage.objects.create denied`; `audioUrl` stored as `""`
- **Root**: `tldl-podcasts` bucket lives in `tldl-app` project, but SA `tldl-server@tldl-brain` had no cross-project write
- **Fix**: Created `gs://tldl-brain-podcasts` in `tldl-brain` project, updated code constant

---

## Files Changed

| File | Change |
|------|--------|
| `packages/shared/src/constants.ts` | `GCS_BUCKET = 'tldl-brain-podcasts'` |
| `packages/shared/src/constants.test.ts` | Updated test assertion for new bucket name |
| `.env` | Removed `GOOGLE_APPLICATION_CREDENTIALS`; now uses ADC + impersonation |
| `~/.local/bin/node` | Symlinked to mise Node v24 |
| `~/.hermes/scripts/tldl-local-podcaster.sh` | Hardcoded mise Node v24 path |
| `~/.hermes/scripts/tldl-local-rss-fetcher.sh` | Hardcoded mise Node v24 path |

---

## Environment Changes

### Bucket created
```
gs://tldl-brain-podcasts/  (tldl-brain project, us-central1)
- allUsers: Storage Object Viewer (public read for podcast distribution)
- tldl-server@tldl-brain.iam.gserviceaccount.com: Storage Object Admin
```

### Firestore data patched
- Daily digest `5c0c38ec-af8d-4c16-a9f7-0af4287bd9bb`
- Updated `audioUrl` → `https://storage.googleapis.com/tldl-brain-podcasts/...`
- Updated `audioGcsPath` → `podcasts/{uid}/2026-07-01-232207.mp3`

### ADC impersonation setup (local dev)
- `gcloud auth application-default login --impersonate-service-account tldl-server@tldl-brain.iam.gserviceaccount.com`
- No more local SA key file needed

---

## Verification Needed

- [x] Podcast generated on 2026-07-02 morning (Sensei confirmed)
- [ ] Next auto-run at JST 08:00 (UTC 23:00) uses new bucket successfully
- [ ] Confirm `audioUrl` is non-empty after next run

---

## Follow-up Work

1. **Add Firestore index** for `dailyDigests` `userId+date+createdAt` composite query
2. **Align `audioGcsPath` generation** — `uploadAudio()` uses timestamp suffix but `podcaster.ts` saves `audioGcsPath` without timestamp; these diverge
3. **Document impersonation setup** in local dev onboarding
4. **Consider** migrating legacy `dailyDigests` records from `tldl-podcasts` to `tldl-brain-podcasts` if needed
