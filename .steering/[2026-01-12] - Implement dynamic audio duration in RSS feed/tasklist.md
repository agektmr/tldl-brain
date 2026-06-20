# Tasklist: Implement Dynamic Audio Duration in RSS Feed

## Completed Actions
- [x] Added `duration` field to `DailyDigest` in `packages/shared/src/types.ts`.
- [x] Built `@tldl/shared` to update workspace types.
- [x] Installed `music-metadata` in `packages/jobs`.
- [x] Updated `packages/jobs/src/podcaster.ts` to calculate and save audio duration.
- [x] Updated `packages/api/src/routes/feed.ts` to use actual duration in RSS feed.

## Current State
- The system now calculates and stores the actual duration of each podcast episode.
- The RSS feed dynamically serves the correct duration to podcast players.

## Pending Next Steps
- [x] Deploy the updated jobs and API to Cloud Run.
- [ ] Verify that new episodes show the correct duration in YouTube Music.
