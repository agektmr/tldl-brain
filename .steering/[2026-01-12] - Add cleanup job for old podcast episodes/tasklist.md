# Tasklist: Add cleanup job for old podcast episodes

- [x] Research existing jobs and data storage
- [x] Create implementation plan
- [x] Implement cleanup job
    - [x] Create `src/cleanup.ts`
    - [x] Create `src/lib/env.ts` for consistent env loading
    - [x] Update `src/podcaster.ts` and `src/summarizer.ts` to use `lib/env.ts`
- [x] Verify cleanup job
    - [x] Create `src/cleanup.test.ts`
    - [x] Fix emulator connection issue (host format)
    - [x] Manually verify with `pnpm run cleanup`
- [x] Schedule the job
    - [x] Update `cloudbuild.yaml`
    - [x] Update `scripts/deploy.sh`
    - [x] Update `scripts/setup-scheduler.sh`
