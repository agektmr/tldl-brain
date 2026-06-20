# Design

## Root Cause Analysis
- Ran summarizer job against production → Found 0 pending articles
- Created and ran debug script to query Firestore → Found 0 users and 0 articles
- Identified root cause in `packages/jobs/src/lib/env.ts`:
  - Code unconditionally set `FIRESTORE_EMULATOR_HOST=localhost:8081` when not in environment
  - In production Cloud Run, this caused jobs to connect to non-existent emulator

## Solution
Added `NODE_ENV !== 'production'` check before defaulting to emulator host in `packages/jobs/src/lib/env.ts`.

## Files Modified
- `packages/jobs/src/lib/env.ts` - Added production environment check before defaulting to emulator

## Files Created (temporary, deleted)
- `packages/jobs/src/debug-articles.ts` - Debug script (removed after investigation)
